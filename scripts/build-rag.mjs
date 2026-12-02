import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chapterMarkdown, json, plain } from './build-search-index.mjs';

const library = process.env.ATE_KB_DIR || '/workspace/work/ate-kb-full/ate知识库';
const glossary = json('terms.json');
const exclude = /待确认|老师|学员|个人|博主|同学|公司|大学|学院|培训|厂商|原件|原文照录|笔记|源文件|资产|目录|待补|附件|版权|官方|宏邦|宏泰|华峰|长川|爱德万|泰瑞达|顶策|张凌峰|苏茵|AccoTest|Teradyne|Advantest|Antigravity|Codex|Google|github|https?:|@|\.pdf|\.md\b|\.xlsx|\.docx|资料蒸馏|原始资料|我[们在的]|讲师|德州仪器|Texas Instruments|Analog Devices|Maxim|National Instruments|Intel|Microsoft|Analog Devices|\b(?:TI|ADI|NXP|ST|Keysight|Keithley|JEDEC|IEEE|Dallas|Philips)\b/i;
function sections(markdown, title) {
  const parts = [];
  let section = title, lines = [];
  function flush() { if (lines.length) parts.push({ section, text: lines.join(' ') }); lines = []; }
  for (let line of markdown.replace(/^---[\s\S]*?---\s*/, '').replace(/```[\s\S]*?```/g, '').split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(line)) { flush(); section = plain(line); continue; }
    if (/结论与适用范围|版本|来源|索引|元数据|待确认|资料清单|原件|修订|审计/.test(section) || exclude.test(section)) continue;
    line = line.replace(/【资料原文】/g, '').trim();
    if (!line || exclude.test(line) || /\[\[|!\[|^:::|^[| :\-]+$/.test(line)) continue;
    line = plain(line).replace(/^\d+[.)、]\s*/, '');
    if (line.includes('|')) line = line.split('|').map(s => s.trim()).filter(Boolean).join(' · ');
    if (line && /\p{Script=Han}/u.test(line)) lines.push(line);
  }
  flush();
  return parts;
}
function splitText(text) {
  const chars = [...text], pieces = [];
  let start = 0;
  while (chars.length - start >= 180) {
    let end = Math.min(start + 320, chars.length);
    if (end < chars.length) {
      const preferred = Math.min(end, Math.max(start + 180, chars.length - 180));
      end = preferred;
      for (let i = preferred; i >= start + 180; i--) {
        if (/[。！？；;）)\s]/u.test(chars[i - 1])) { end = i; break; }
      }
    }
    pieces.push(chars.slice(start, end).join(''));
    if (end === chars.length) break;
    start = Math.min(end, chars.length - 180);
  }
  return pieces;
}
const cache = new Map();
const chunks = [];
const uses = new Map();
for (const block of json('blocks.json')) for (const c of block.chapters) {
  const source = json('sources/' + c.id + '.json');
  const candidates = new Map();
  const labels = [...new Set([...c.keywords, ...glossary.filter(t => t.chapter === c.id).map(t => t.zh)])];
  function add(section, text, priority) {
    for (const piece of splitText(text)) {
      if (candidates.has(piece)) continue;
      const match = labels.filter(t => (section + ' ' + piece).toLowerCase().includes(t.toLowerCase()));
      candidates.set(piece, { section, text: piece, terms: match, rank: priority + match.length * 4 - (uses.get(piece) || 0) * 12 });
    }
  }
  for (const part of sections(chapterMarkdown(c.id), c.title)) add(part.section, part.text, 100);
  const facts = [source.oneLine, ...source.facts.map(f => f.text), ...source.numbers.map(n => n.label + ' ' + n.value + '。' + n.note),
    ...source.tables.flatMap(t => [t.caption, ...t.rows.map(row => row.map((cell, i) => t.columns[i] + '：' + cell).join('，'))]),
    ...source.pitfalls].filter(Boolean);
  add(c.title, facts.join(' '), 80);
  for (const path of source.sources) {
    if (!cache.has(path)) cache.set(path, sections(readFileSync(resolve(library, path), 'utf8'), c.title));
    for (const s of cache.get(path)) add(s.section, s.text, 0);
  }
  const best = [...candidates.values()].sort((a, b) => b.rank - a.rank).slice(0, block.id === 'b1' ? 8 : 6);
  for (const [i, { section, text, terms }] of best.entries()) {
    chunks.push({ id: c.id + '-' + (i + 1), chapter: c.id, section, text, terms });
    uses.set(text, (uses.get(text) || 0) + 1);
  }
}
const out = new URL('../public/rag/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('chunks.jsonl', out), chunks.map(c => JSON.stringify(c)).join('\n') + '\n');
console.log(chunks.length, 'chunks');
