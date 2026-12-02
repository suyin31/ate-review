import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join, relative, extname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const data = join(root, 'src/data');
const parsed = new Map();
const banned = /顶策|张凌峰|苏茵|raw\/|work\/ate-kb-full\/|(?<!\d)1[3-9]\d{9}(?!\d)/u;

function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(file);
      continue;
    }
    const bytes = readFileSync(file);
    const text = bytes.toString('utf8');
    assert(!banned.test(relative(root, file)) && !banned.test(text), file + ' contains prohibited content');
    try {
      if (extname(file) === '.json') parsed.set(file, JSON.parse(text));
      if (extname(file) === '.jsonl') {
        for (const line of text.split(/\r?\n/).filter(s => s.trim())) {
          assert(!banned.test(JSON.stringify(JSON.parse(line))), 'prohibited content');
        }
      }
      if (parsed.has(file)) assert(!banned.test(JSON.stringify(parsed.get(file))), 'prohibited content');
    } catch (error) {
      throw new Error(file + ' — ' + error.message);
    }
  }
}

scan(data);
if (existsSync(join(root, 'public'))) scan(join(root, 'public'));
const blocks = parsed.get(join(data, 'blocks.json'));
const terms = parsed.get(join(data, 'terms.json'));
const sizes = [9, 13, 8, 8, 6];
const labs = new Set([null, 'n1', 'kelvin', 'vi', 'ldo', 'cbit', 'i2c', 'onewire', 'pushpull']);
const names = new Set(terms.map(t => t.term.toLowerCase()));
const ids = new Set();
const slugs = new Set();
assert.equal(blocks.length, sizes.length);
assert.equal(names.size, terms.length, 'duplicate glossary entry');
assert(terms.length >= 80 && terms.filter(t => t.chapter.startsWith('1.')).length >= 25);
for (const [b, block] of blocks.entries()) {
  assert.equal(block.id, 'b' + (b + 1));
  assert.equal(block.chapters.length, sizes[b]);
  for (const [n, c] of block.chapters.entries()) {
    const id = (b + 1) + '.' + (n + 1);
    assert.equal(c.id, id);
    assert.equal(c.num, id);
    ids.add(id);
    assert(!slugs.has(c.slug) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug), id + ' slug');
    slugs.add(c.slug);
    assert(c.question.length <= 28 && c.question.length > 0, id + ' question');
    assert(labs.has(c.lab), id + ' lab');
    assert.equal(c.ready, b === 0 && n < 4);
    assert.equal(c.keywords.length, 3);
    for (const k of c.keywords) assert(names.has(k.toLowerCase()), id + ' unknown keyword ' + k);
    const source = parsed.get(join(data, 'sources', id + '.json'));
    assert.equal(source?.id, id);
    assert.equal(source.title, c.title);
    assert.deepEqual(source.sources, c.sources);
    assert(c.sources.length > 0);
    if (c.ready && !existsSync(join(data, 'chapters', id + '.md'))) {
      console.warn('Warning: missing chapters/' + id + '.md');
    }
  }
}
for (const t of terms) {
  assert(ids.has(t.chapter), t.term + ' unknown chapter');
  assert(t.def.length > 0 && t.def.length <= 48, t.term + ' definition length');
}
console.log('Validated ' + blocks.length + ' blocks, ' + ids.size + ' chapters, ' + terms.length + ' terms.');

const index = parsed.get(join(data, 'search-index.json'));
assert.equal(index.docs.length, 44);
assert.deepEqual(new Set(index.docs.map(doc => doc.id)), ids);
assert.equal(index.terms.length, terms.length);
for (const t of index.terms) assert(t.pinyin.trim() && ids.has(t.chapter));
assert(readFileSync(join(data, 'search-index.json')).length <= 300000);
const chunks = readFileSync(join(root, 'public/rag/chunks.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
assert(chunks.length >= 250 && chunks.filter(c => c.chapter.startsWith('1.')).length >= 60);
assert.equal(new Set(chunks.map(c => c.id)).size, chunks.length);
for (const id of ids) {
  const group = chunks.filter(c => c.chapter === id);
  assert(group.length >= 4 && group.length <= 12, id + ' chunk count ' + group.length);
}
for (const c of chunks) assert(ids.has(c.chapter) && c.section && Array.isArray(c.terms) && [...c.text].length >= 180 && [...c.text].length <= 320);
console.log('Validated search index and retrieval chunks.');
