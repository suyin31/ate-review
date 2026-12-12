// 全站数据校验：章节结构、正文完整度、脱敏、sources 引用、搜索索引与 RAG 分片、模糊搜索召回。
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join, relative, extname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const data = join(root, 'src/data');
const KB = process.env.ATE_KB_DIR || '/workspace/work/ate-kb-full/ate知识库';
const KB_NEW = process.env.ATE_KB_NEW_DIR || '/workspace/work/ate-kb-new-2026-12-04';
const RAW = process.env.ATE_RAW_DIR || '/workspace/projects/ate-review-web';
const parsed = new Map();
// 正文与结构化素材里不允许出现的机构、班期、个人与来源路径
const banned = /顶策|张凌峰|苏茵|苏\s*茵|学院|大学|培训班|班期|期2|同学|学员|老师|上课|讲师|宏邦|宏泰|长川|爱德万|泰瑞达|华峰|AccoTest|Teradyne|Advantest|德州仪器|Texas Instruments|raw\/|work\/ate-kb-full\/|(?<!\d)1[3-9]\d{9}(?!\d)/u;
const han = (s) => [...s.replace(/`[^`]*`/g, '')].filter(ch => /\p{Script=Han}/u.test(ch)).length;
let chapterChars = 0, facts = 0, codeBlocks = 0;

function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) { scan(file); continue; }
    const bytes = readFileSync(file);
    const text = bytes.toString('utf8');
    assert(!banned.test(relative(root, file)), file + ' path contains prohibited name');
    try {
      if (extname(file) === '.json') parsed.set(file, JSON.parse(text));
      if (extname(file) === '.jsonl') {
        for (const line of text.split(/\r?\n/).filter(s => s.trim())) JSON.parse(line);
      }
    } catch (error) {
      throw new Error(file + ' — ' + error.message);
    }
  }
}
scan(data);
if (existsSync(join(root, 'public'))) scan(join(root, 'public'));

const blocks = parsed.get(join(data, 'blocks.json'));
const terms = parsed.get(join(data, 'terms.json'));
// 3.x 保持 8 章，新增的 4.9–4.13 归入第 4 块。
const sizes = [9, 13, 8, 13, 6, 5, 5];
const labs = new Set([null, 'n1', 'kelvin', 'vi', 'ldo', 'cbit', 'i2c', 'onewire', 'pushpull']);
const names = new Set(terms.map(t => t.term.toLowerCase()));
const ids = new Set(), slugs = new Set(), sourcePaths = new Set();
assert.equal(blocks.length, sizes.length, 'block count');
assert.equal(names.size, terms.length, 'duplicate glossary entry');
assert(terms.length >= 100, 'glossary should cover all chapters');

for (const [b, block] of blocks.entries()) {
  assert.equal(block.id, 'b' + (b + 1));
  assert.equal(block.chapters.length, sizes[b]);
  for (const [n, c] of block.chapters.entries()) {
    const id = (b + 1) + '.' + (n + 1);
    assert.equal(c.id, id); assert.equal(c.num, id);
    ids.add(id);
    assert(!slugs.has(c.slug) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug), id + ' slug');
    slugs.add(c.slug);
    assert(c.question.length <= 28 && c.question.length > 0, id + ' question');
    assert(labs.has(c.lab), id + ' lab');
    assert.equal(c.ready, true, id + ' should be ready');
    assert.equal(c.keywords.length, 3, id + ' keywords');
    for (const k of c.keywords) assert(names.has(k.toLowerCase()), id + ' unknown keyword ' + k);
    const source = parsed.get(join(data, 'sources', id + '.json'));
    assert.equal(source?.id, id, id + ' sources json');
    assert.equal(source.title, c.title);
    assert.deepEqual(source.sources, c.sources, id + ' sources list drift');
    assert(c.sources.length >= 3 && c.sources.length <= 8, id + ' source count');
    for (const p of c.sources) {
      assert([KB, KB_NEW, RAW].some(sourceRoot => existsSync(join(sourceRoot, p))), id + ' broken source ' + p);
      sourcePaths.add(p);
    }
    // 正文
    const mdPath = join(data, 'chapters', id + '.md');
    assert(existsSync(mdPath), id + ' missing chapter markdown');
    const raw = readFileSync(mdPath, 'utf8');
    const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    assert(fm, id + ' front-matter');
    const body = raw.replace(/^---[\s\S]*?---\r?\n/, '').trim();
    assert(body.startsWith('> '), id + ' must open with a conclusion');
    const sections = body.split(/\r?\n/).filter(l => /^##\s/.test(l));
    assert(sections.length >= 6 && sections.length <= 14, id + ' section count ' + sections.length);
    assert(body.includes('记住这三件事'), id + ' missing summary');
    const registeredLabs = new Set(['kelvin', 'pushpull']);
    if (c.lab && registeredLabs.has(c.lab)) assert(body.includes(':::lab ' + c.lab), id + ' missing lab marker');
    if (c.lab) assert(body.includes('## 动手试试'), id + ' missing lab section');
    const chars = han(body);
    chapterChars += chars;
    assert(chars >= 600, id + ' body too thin: ' + chars);
    const hit = body.match(banned);
    assert(!hit, id + ' contains prohibited text: ' + (hit && hit[0]));
    assert(!/【待补】|TODO|TBD/.test(body), id + ' placeholder left');
    // 结构化素材
    const srcNoPaths = JSON.stringify(source, (k, v) => (k === 'source' || k === 'sources' ? undefined : v));
    const sj = srcNoPaths.match(banned);
    assert(!sj, id + ' sources json prohibited text: ' + (sj && sj[0]));
    assert(han(source.oneLine) > 0 && han(source.oneLine) <= 46, id + ' oneLine');
    assert(source.facts.length >= 8 && source.facts.length <= 14, id + ' facts ' + source.facts.length);
    for (const f of source.facts) {
      assert(f.text && c.sources.includes(f.source), id + ' fact source');
      const fh = f.text.match(banned);
      assert(!fh, id + ' fact prohibited: ' + fh);
    }
    assert(source.tables.length >= 1 && source.tables.length <= 3, id + ' tables');
    assert(source.tables.reduce((n, t) => n + t.rows.length, 0) >= 3, id + ' table rows too few');
    for (const t of source.tables) {
      assert(t.columns.length <= 5 && t.rows.length >= 1, id + ' table shape');
      for (const r of t.rows) assert.equal(r.length, t.columns.length, id + ' table width');
    }
    assert(source.pitfalls.length >= 3 && source.pitfalls.length <= 6, id + ' pitfalls');
    for (const k of source.code) {
      assert(k.text && c.sources.includes(k.source), id + ' code source');
      codeBlocks++;
    }
    facts += source.facts.length;
  }
}
assert.deepEqual(new Set(terms.map(t => t.chapter)), ids, 'every chapter needs glossary terms');
for (const t of terms) {
  assert(ids.has(t.chapter), t.term + ' unknown chapter');
  assert(t.def.length > 0 && t.def.length <= 48, t.term + ' definition length');
}
console.log('Structure OK: ' + blocks.length + ' blocks, ' + ids.size + ' chapters, ' + terms.length + ' terms');
console.log('Content: ' + chapterChars + ' 汉字, ' + facts + ' facts, ' + codeBlocks + ' code blocks, ' + sourcePaths.size + ' distinct sources');

// 搜索索引
const index = parsed.get(join(data, 'search-index.json'));
assert.equal(index.docs.length, ids.size);
assert.deepEqual(new Set(index.docs.map(doc => doc.id)), ids);
assert.equal(index.terms.length, terms.length);
for (const d of index.docs) {
  assert(d.title && d.tags.length >= 3 && d.text.length >= 120, d.id + ' index doc too thin');
  assert(d.pinyin.trim() && d.initials.trim(), d.id + ' pinyin missing');
  const h = (d.title + d.text + d.tags.join(' ')).match(banned);
  assert(!h, d.id + ' index prohibited: ' + (h && h[0]));
}
for (const t of index.terms) assert(t.pinyin.trim() && ids.has(t.chapter));
assert(readFileSync(join(data, 'search-index.json')).length <= 420000, 'search index too large');

// 模糊搜索召回：按前端同一套打分逻辑跑一批真实查询
const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const docs = index.docs.map(doc => ({ doc, title: norm(doc.title), tags: doc.tags.map(norm), body: norm(doc.text),
  phonetic: [norm(doc.pinyin), norm(doc.initials)], words: [...new Set([norm(doc.title), ...doc.tags.map(norm)])].filter(Boolean) }));
function near(a, b) {
  if (Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(a[i] !== b[j])));
    if (Math.min(...next) > 2) return false;
    row = next;
  }
  return row[b.length] <= 2;
}
function score(d, q) {
  if (d.title.startsWith(q)) return 100;
  if (d.title.includes(q)) return 80;
  if (d.tags.includes(q)) return 70;
  if (d.tags.some(t => t.includes(q))) return 55;
  if (d.phonetic.some(t => t.includes(q))) return 50;
  if (d.body.includes(q)) return 30;
  if (q.length >= 4 && d.words.some(t => near(q, t))) return 20;
  return d.words.some(t => { let i = 0; for (const ch of t) if (ch === q[i] && ++i === q.length) return true; return false; }) ? 10 : 0;
}
const queries = [
  ...blocks.flatMap(b => b.chapters.map(c => ({ q: c.title.replace(/[，、：（）]/g, ' ').split(' ')[0].slice(0, 6), id: c.id }))),
  { q: '开漏', id: '3.4' }, { q: 'I2C ACK', id: '3.2' }, { q: '74LS138 真值表', id: '4.2' },
  { q: 'Cpk 1.33', id: '5.4' }, { q: 'RUN_PATTERN', id: '4.6' }, { q: 'RlyType', id: '4.7' },
  { q: 'LDO 压差', id: '2.1' }, { q: '3σ 清洗', id: '5.3' }, { q: 'UVLO 迟滞', id: '2.8' },
  { q: 'CBIT 继电器', id: '2.11' }, { q: 'GRR', id: '5.5' }, { q: '单总线 时隙', id: '3.3' },
  { q: 'TestLimit', id: '4.8' }, { q: 'Bin 分类', id: '5.2' }, { q: '短路 电流', id: '2.7' },
  { q: 'VK16D32 SDRAM', id: '6.1' }, { q: 'HK32F031F4P6', id: '7.1' },
  { q: 'MS8000D', id: '4.9' }, { q: 'DPO16', id: '4.12' }, { q: 'DCBU64S GUARD', id: '4.13' },
];
let ok = 0;
const misses = [];
for (const { q, id } of queries) {
  const tokens = q.normalize('NFKC').trim().split(/\s+/).map(norm).filter(Boolean);
  const top = docs.map(d => ({ id: d.doc.id, s: tokens.reduce((n, t) => n + score(d, t), 0) }))
    .filter(r => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map(r => r.id);
  if (top.includes(id)) ok++; else misses.push(q + '→' + id + ' (got ' + top.join(',') + ')');
}
const recall = ok / queries.length;
console.log('Fuzzy recall: ' + ok + '/' + queries.length + ' = ' + (recall * 100).toFixed(1) + '%');
if (misses.length) console.log('  misses: ' + misses.slice(0, 8).join(' | '));
assert(recall >= 0.85, 'fuzzy search recall too low: ' + (recall * 100).toFixed(1) + '%');

// RAG 分片
const ragDir = join(root, 'public/rag');
const manifest = parsed.get(join(ragDir, 'manifest.json'));
const sha = text => createHash('sha256').update(text).digest('hex');
assert.deepEqual(manifest.chapterToBlock, Object.fromEntries(blocks.flatMap(b => b.chapters.map(c => [c.id, b.id]))));
manifest.routeHashes.forEach((hash, i) => {
  assert.equal(sha(readFileSync(join(ragDir, 'routes', i + '.json'))), hash, 'RAG route ' + i);
});
const snapshot = Object.entries(manifest.blocks).map(([id, info]) => {
  assert.equal(info.file, id + '.jsonl');
  const text = readFileSync(join(ragDir, info.file), 'utf8');
  const rows = text.trim().split('\n').filter(Boolean);
  assert.equal(rows.length, info.count, id + ' count');
  assert.equal(Buffer.byteLength(text), info.bytes, id + ' bytes');
  assert.equal(sha(text), info.sha256, id + ' checksum');
  for (const row of rows) assert.equal(manifest.chapterToBlock[JSON.parse(row).chapter] ?? 'other', id);
  return text;
}).join('');
assert.equal(sha(snapshot), manifest.sha256);
assert.ok(snapshot === readFileSync(join(ragDir, 'chunks.jsonl'), 'utf8'), 'RAG snapshot mismatch');
const chunks = snapshot.trim().split('\n').map(line => JSON.parse(line));
assert.equal(chunks.length, manifest.total);
console.log('RAG blocks: ' + Object.entries(manifest.blocks).map(([id, b]) => id + '=' + b.count).join(', '));
assert.equal(new Set(chunks.map(c => c.id)).size, chunks.length, 'duplicate chunk id');
assert.deepEqual(new Set(chunks.map(c => c.chapter)), ids, 'chunks should cover all chapters');
for (const id of ids) {
  const group = chunks.filter(c => c.chapter === id);
  assert(group.length >= 8 && group.length <= 14, id + ' chunk count ' + group.length);
}
for (const c of chunks) {
  assert(ids.has(c.chapter) && c.section, c.id + ' chunk meta');
  assert(Array.isArray(c.terms));
  const len = [...c.text].length;
  assert(len >= 180 && len <= 320, c.id + ' chunk length ' + len);
  const h = c.text.match(banned);
  assert(!h, c.id + ' chunk prohibited: ' + (h && h[0]));
}
console.log('Search index and retrieval OK: ' + chunks.length + ' chunks, ' + chunks.length / ids.size + ' per chapter');
