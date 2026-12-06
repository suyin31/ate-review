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

// 机台、芯片与常用指令：全站搜索必须能直接命中这些型号
const HARDWARE = ['T861', 'STS8200', 'S100', 'MS8000', '74LS138', 'GX100', 'GX1831', 'TLV70233', 'V50',
  'FPVI10', 'FOVI100', 'CBIT128', 'DIO', 'QTMU', 'PPMU', 'DPS', 'PGS', 'BGS', 'AWG', 'TMU', 'OVI', 'DVI', 'PVI', 'QVM', 'ACSM',
  'VK16D32', 'HK32F031F4P6', 'MS8000D', 'DPO16', 'DCBU64S', 'TSPP20'];

async function build() {
  const { pinyin } = await dictionary();
  const phonetic = (s, pattern = 'pinyin') => pinyin(s, { toneType: 'none', pattern, nonZh: 'consecutive' }).toLowerCase();
  const glossary = json('terms.json');
  const docs = json('blocks.json').flatMap(block => block.chapters.map(c => {
    const source = json('sources/' + c.id + '.json');
    const tags = new Set(c.keywords);
    for (const t of glossary.filter(t => t.chapter === c.id)) {
      for (const value of [t.term, t.zh, t.en, ...(t.aliases || [])].filter(Boolean)) tags.add(value);
    }
    const md = chapterMarkdown(c.id);
    // 正文里出现的机台型号、函数与 API 也进标签，顶栏按指令名即可跳章
    for (const hw of HARDWARE) if (md.includes(hw) || source.facts.some(f => f.text.includes(hw))) tags.add(hw);
    for (const m of md.matchAll(/`([A-Za-z_][A-Za-z0-9_.]{2,32})(?:\([^`]*\))?`/g)) tags.add(m[1]);
    for (const m of md.matchAll(/^##+\s+([^\n]{2,16})$/gm)) tags.add(m[1].trim());
    for (const m of source.code) for (const id of (m.text.match(/\b[A-Z][A-Z0-9_]{2,}\b|\b[A-Za-z_]+\w*\s*\(/g) || [])) tags.add(id.replace(/\s*\($/, ''));
    const fields = [c.title, c.question, ...tags].filter(Boolean);
    const text = plain(md) || [source.oneLine, ...source.facts.map(f => f.text)].join(' ');
    return { id: c.id, block: block.id, blockTitle: block.title, title: c.title, question: c.question,
      tags: [...tags].slice(0, 80), text: [...text].slice(0, 900).join(''), pinyin: fields.map(s => phonetic(s)).join(' '),
      initials: fields.map(s => phonetic(s, 'first').replace(/\s/g, '')).join(' ') };
  }));
  const terms = glossary.map(({ term, zh, chapter }) => ({ term, zh, chapter, pinyin: phonetic(term) }));
  const output = JSON.stringify({ docs, terms });
  if (Buffer.byteLength(output) > 420000) throw Error('Search index exceeds 420 KB: ' + Buffer.byteLength(output));
  writeFileSync(new URL('search-index.json', data), output);
  console.log(docs.length, 'documents,', terms.length, 'terms,', Buffer.byteLength(output), 'bytes');
}
if (import.meta.filename === process.argv[1]) await build();
