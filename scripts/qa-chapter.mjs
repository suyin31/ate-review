#!/usr/bin/env node
// 单章交付自检：front-matter 一致、结构合格、无文字墙、sources JSON 完整、数字不丢。
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const id = process.argv[2];
if (!id) { console.error('usage: qa-chapter.mjs <id>'); process.exit(2); }

const problems = [];
const warns = [];
const blocks = JSON.parse(readFileSync(join(root, 'src/data/blocks.json'), 'utf8'));
const meta = blocks.flatMap(b => b.chapters).find(c => c.id === id);
if (!meta) { console.error('unknown chapter id ' + id); process.exit(2); }

const mdPath = join(root, 'src/data/chapters/' + id + '.md');
const jsonPath = join(root, 'src/data/sources/' + id + '.json');
if (!existsSync(mdPath)) problems.push('missing ' + mdPath);
if (!existsSync(jsonPath)) problems.push('missing ' + jsonPath);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const raw = readFileSync(mdPath, 'utf8');
const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
if (!fm) problems.push('missing front-matter');
const field = (name) => (fm ? (fm[1].match(new RegExp('^' + name + ':\\s*(.*)$', 'm')) || [])[1]?.trim() : undefined);
const body = raw.replace(/^---[\s\S]*?---\r?\n/, '').trim();

if (fm) {
  if (field('id') !== id) problems.push('front-matter id is ' + field('id'));
  if (field('title') !== meta.title) problems.push('title mismatch: ' + field('title'));
  if (field('question') !== meta.question) problems.push('question mismatch');
  if (Number(field('minutes')) !== meta.minutes) problems.push('minutes mismatch');
  const kw = (field('keywords') || '').replace(/^\[|\]$/g, '').split(',').map(s => s.trim()).filter(Boolean);
  if (kw.join('|') !== meta.keywords.join('|')) problems.push('keywords mismatch: ' + kw.join(','));
  const lab = field('lab');
  const wantLab = meta.lab === null ? 'null' : meta.lab;
  if (lab !== wantLab) problems.push('lab should be ' + wantLab + ', got ' + lab);
}

// 结构与文字墙
const lines = body.split(/\r?\n/);
if (!/^> /.test(lines[0] || '')) problems.push('first line must be "> conclusion"');
const sections = lines.filter(l => /^##\s/.test(l));
if (sections.length < 6 || sections.length > 13) problems.push('section count ' + sections.length + ' (need 6-13)');
if (!sections.some(l => l.includes('记住这三件事'))) problems.push('missing 记住这三件事');
const registered = new Set(['kelvin', 'pushpull']);
if (meta.lab && registered.has(meta.lab) && !body.includes(':::lab ' + meta.lab)) problems.push('missing :::lab ' + meta.lab);
if (meta.lab && !body.includes('## 动手试试')) problems.push('missing 动手试试 section');

const minutes = () => Number(field('minutes')) || 0;
const han = (s) => [...s.replace(/`[^`]*`/g, '')].filter(ch => /\p{Script=Han}/u.test(ch)).length;
let para = [];
const flushPara = () => {
  const text = para.join('');
  if (han(text) > 130) problems.push('text wall (' + han(text) + ' 汉字): ' + text.slice(0, 24) + '…');
  para = [];
};
for (const line of lines) {
  const t = line.trim();
  if (!t || /^#/.test(t) || /^\||^[-*] |^\d+\. |^>|^```|^:::/.test(t)) { flushPara(); continue; }
  para.push(t);
  if (para.join('').length > 60) flushPara();
}
flushPara();
for (const line of lines) {
  const m = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
  if (m && han(m[1]) > 60) warns.push('long list item (' + han(m[1]) + ' 汉字): ' + m[1].slice(0, 20) + '…');
}

const banned = /顶策|张凌峰|苏茵|苏\s*茵|学院|大学|培训班|期中|期末|同学|学员|老师|上课|讲师|宏邦|宏泰|长川|爱德万|泰瑞达|华峰|AccoTest|Teradyne|Advantest|德州仪器|Texas Instruments|10_资料蒸馏|90_原始资料|raw\/|work\/|【?待补|【?待确认|待核实|TODO|TBD/;
const hit = body.match(banned);
if (hit) problems.push('banned text in body: ' + hit[0]);

// 表格单元格：不许塞函数调用，不许写成长句
for (const line of lines) {
  if (!/^\s*\|/.test(line)) continue;
  const cells = line.split('|').slice(1, -1).map(s => s.trim());
  for (const cell of cells) {
    if (/^:?-+:?$/.test(cell)) continue;
    if (/[A-Za-z_]\w*\s*\([^()]*[,，][^()]*\)/.test(cell)) problems.push('API call inside table cell: ' + cell.slice(0, 40));
    if (han(cell) > 45) problems.push('table cell too long (' + han(cell) + ' 汉字): ' + cell.slice(0, 24));
  }
}

// 下标与 LaTeX
if (/\$[^$\n]*[_^]|\\\(|\\frac/.test(body)) problems.push('LaTeX/subscript notation in body');

// sources JSON
let src;
try { src = JSON.parse(readFileSync(jsonPath, 'utf8')); } catch (e) { problems.push('invalid JSON: ' + e.message); }
if (src) {
  for (const key of ['id', 'title', 'oneLine', 'facts', 'numbers', 'tables', 'code', 'pitfalls', 'pending', 'sources'])
    if (!(key in src)) problems.push('json missing key ' + key);
  if (src.id !== id) problems.push('json id ' + src.id);
  if (src.title !== meta.title) problems.push('json title mismatch');
  const one = (src.oneLine || '').replace(/\s/g, '');
  const head = (lines[0] || '').replace(/^>\s*/, '').replace(/\s/g, '');
  if (!one || (one !== head && !head.includes(one.slice(0, 12)))) warns.push('oneLine differs from lead sentence');
  if (han(src.oneLine || '') > 46) problems.push('oneLine too long');
  const arr = (k, min, max) => {
    const v = src[k];
    if (!Array.isArray(v)) { problems.push(k + ' not array'); return; }
    if (v.length < min || v.length > max) problems.push(k + ' count ' + v.length + ' (need ' + min + '-' + max + ')');
  };
  arr('facts', 8, 14); arr('numbers', 0, 8); arr('tables', 1, 3); arr('code', 0, 4);
  if ((src.pending || []).length) problems.push('pending must stay empty this round');
  const jsonPending = JSON.stringify(src).match(/待确认|待核实|待补/);
  if (jsonPending) problems.push('pending marker in sources json');
  arr('pitfalls', 3, 6); arr('pending', 0, 6); arr('sources', 3, 8);
  const allowed = new Set(meta.sources);
  for (const f of src.facts || []) {
    if (!f.text || !f.source) problems.push('fact missing text/source');
    else if (!allowed.has(f.source)) problems.push('fact source not in chapter sources: ' + f.source);
    if (han(f.text || '') > 70) warns.push('long fact: ' + (f.text || '').slice(0, 16));
  }
  for (const n of src.numbers || []) {
    if (!n.label || !n.value || !allowed.has(n.source)) problems.push('bad number entry ' + JSON.stringify(n).slice(0, 60));
  }
  for (const c of src.code || []) {
    if (!c.text || !c.source || !allowed.has(c.source)) problems.push('bad code entry');
    if (!/\/\/|\/\/ |#/.test(c.text) && (c.lang === 'c' || c.lang === 'cpp')) warns.push('code without Chinese comment');
  }
  for (const t of src.tables || []) {
    if (!t.columns || !t.rows || t.columns.length > 5) problems.push('bad table');
    else for (const r of t.rows) if (r.length !== t.columns.length) problems.push('table row width mismatch: ' + t.caption);
  }
  for (const s of src.sources || []) if (!allowed.has(s)) problems.push('source not allowed: ' + s);
  const srcNoPaths = JSON.stringify(src, (k, v) => (k === 'source' || k === 'sources' ? undefined : v));
  const srcHit = srcNoPaths.match(banned);
  if (srcHit) problems.push('banned text in sources json: ' + srcHit[0]);
}

// 数字/符号密度：本轮不再以旧母稿为基准（旧母稿含 Notion 杂质），只看本章自身是否够密实
{
  const own = raw + '\n' + readFileSync(jsonPath, 'utf8');
  const ownNums = new Set((own.match(/`[^`\n]{1,40}`/g) || []).filter(t => /\d/.test(t)));
  const tokenFloor = minutes() >= 8 ? 8 : 4;
  if (ownNums.size < tokenFloor) problems.push('too few numeric/technical tokens: ' + ownNums.size + ' (need ' + tokenFloor + ')');
  else if (ownNums.size < 20) warns.push('numeric token density low: ' + ownNums.size);
}

if (warns.length) console.log('warn: ' + warns.join('\n      '));
if (problems.length) { console.error('QA FAIL ' + id + '\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('QA OK ' + id + ' · ' + sections.length + ' 节 · ' + han(body) + ' 汉字 · facts ' + src.facts.length + ' · code ' + src.code.length);
