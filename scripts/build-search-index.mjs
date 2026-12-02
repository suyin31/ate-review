import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const data = new URL('../src/data/', import.meta.url);
export const read = name => readFileSync(new URL(name, data), 'utf8');
export const json = name => JSON.parse(read(name));
export function chapterMarkdown(id) {
  const path = 'chapters/' + id + '.md';
  return existsSync(new URL(path, data)) ? read(path).replace(/^---[\s\S]*?---\s*/, '') : '';
}
export function plain(line) {
  return line.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*])\s+/gm, '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
}
async function dictionary() {
  try { return await import('pinyin-pro'); }
  catch (error) { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; }
  // Keep builds reproducible when the workspace has read-only package manifests.
  const tgz = execFileSync('curl', ['-fsSL', '--retry', '2', 'https://registry.npmjs.org/pinyin-pro/-/pinyin-pro-3.29.5.tgz']);
  const module = execFileSync('tar', ['-xzO', 'package/dist/esm/index.mjs'], { input: tgz });
  if (createHash('sha256').update(module).digest('hex') !== '255b22f9e28cb2e882b0f7fef0424ac7f115c85ce6f0c348457c86a5b24fbd8e') throw Error('Dictionary checksum mismatch');
  return import('data:text/javascript;base64,' + module.toString('base64'));
}
async function build() {
  const { pinyin } = await dictionary();
  const phonetic = (s, pattern = 'pinyin') => pinyin(s, { toneType: 'none', pattern, nonZh: 'consecutive' }).toLowerCase();
  const glossary = json('terms.json');
  const docs = json('blocks.json').flatMap(block => block.chapters.map(c => {
    const source = json('sources/' + c.id + '.json');
    const tags = new Set(c.keywords);
    for (const t of glossary.filter(t => t.chapter === c.id)) {
      for (const value of [t.term, t.zh, t.en, ...t.aliases].filter(Boolean)) tags.add(value);
    }
    if (c.sources.some(path => path.includes('调试案例'))) tags.add('调试');
    const fields = [c.title, ...tags];
    const text = plain(chapterMarkdown(c.id) || [source.oneLine, ...source.facts.map(f => f.text)].join(' '));
    return { id: c.id, block: block.id, blockTitle: block.title, title: c.title, question: c.question,
      tags: [...tags], text: [...text].slice(0, 500).join(''), pinyin: fields.map(s => phonetic(s)).join(' '),
      initials: fields.map(s => phonetic(s, 'first').replace(/\s/g, '')).join(' ') };
  }));
  const terms = glossary.map(({ term, zh, chapter }) => ({ term, zh, chapter, pinyin: phonetic(term) }));
  const output = JSON.stringify({ docs, terms });
  if (Buffer.byteLength(output) > 300000) throw Error('Search index exceeds 300 KB');
  writeFileSync(new URL('search-index.json', data), output);
  console.log(docs.length, 'documents,', terms.length, 'terms,', Buffer.byteLength(output), 'bytes');
}
if (import.meta.filename === process.argv[1]) await build();
