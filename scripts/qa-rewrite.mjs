#!/usr/bin/env node
// 全站重洗验收：44 章逐章查「课堂主线占比、篇幅、表码分离、标签清除、脱敏」。
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const data = join(root, 'src/data');
const blocks = JSON.parse(readFileSync(join(data, 'blocks.json'), 'utf8'));
const chapters = blocks.flatMap((b, i) => b.chapters.map(c => ({ ...c, block: i + 1 })));

// 主线：课堂蒸馏与课件讲义
const MAIN = [
  '10_资料蒸馏/教学/',
  '10_资料蒸馏/通信协议与测试基础/课件_',
  '10_资料蒸馏/通信协议与测试基础/测试基础_',
  '10_资料蒸馏/Drive补充_2026-10_总线与板卡/',
  'Drive补充_2026-10_总线与板卡/',
  '10_资料蒸馏/器件_GX100/课件_',
  '10_资料蒸馏/S100与74LS138/课件_',
  '10_资料蒸馏/S1_U',
  '10_资料蒸馏/宏泰MS8000/MS8000_C++',
  '10_资料蒸馏/宏泰MS8000/MS8000_TestLimit',
  '10_资料蒸馏/测试数据分析与MSA/数据分析_芯片测试',
  '10_资料蒸馏/T861工程/七项测试流程.md',
  '10_资料蒸馏/T861工程/从零写测试程序.md',
  '10_资料蒸馏/T861工程/实战LDO测试与方案.md',
  '10_资料蒸馏/T861工程/T02_CURRENT测试流程.md',
  '10_资料蒸馏/STS8200标准参考库/0',
];
const isMain = (p) => MAIN.some(m => p.includes(m));
const BANNED = /顶策|张凌峰|苏茵|学院|大学|培训班|班期|期2|同学|学员|老师|上课|讲师|宏邦|宏泰|长川|爱德万|泰瑞达|华峰|AccoTest|Teradyne|Advantest|德州仪器|Texas Instruments|10_资料蒸馏|90_原始资料|raw\/|work\/|【?待补|【?待确认|待核实|TODO|TBD|Notion|notion/;
const TEST_CHAPTERS = new Set(['2.5', '2.7', '2.8', '3.5', '4.3', '4.4', '5.6']);
const han = (s) => [...s.replace(/`[^`]*`/g, '')].filter(ch => /\p{Script=Han}/u.test(ch)).length;

let fails = 0; const rows = [];
for (const c of chapters) {
  const problems = []; const warns = [];
  const mdPath = join(data, 'chapters', c.id + '.md');
  const jsPath = join(data, 'sources', c.id + '.json');
  if (!existsSync(mdPath)) { console.log('MISSING ' + c.id); fails++; continue; }
  const raw = readFileSync(mdPath, 'utf8');
  const body = raw.replace(/^---[\s\S]*?---\r?\n/, '').trim();
  if (!existsSync(jsPath)) problems.push('no sources json');
  const src = existsSync(jsPath) ? JSON.parse(readFileSync(jsPath, 'utf8')) : { sources: [], pending: [] };

  // front-matter
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!fm) problems.push('front-matter');
  else {
    const f = (k) => (fm[1].match(new RegExp('^' + k + ':\\s*(.*)$', 'm')) || [])[1]?.trim();
    if (f('id') !== c.id) problems.push('fm id');
    if (f('title') !== c.title) problems.push('fm title');
    if (Number(f('minutes')) !== c.minutes) problems.push('fm minutes');
    const lab = f('lab');
    if (lab !== (c.lab === null ? 'null' : c.lab)) problems.push('fm lab');
  }
  // 篇幅
  const chars = han(body);
  const target = c.minutes * 240;
  if (chars < 600) problems.push('too thin ' + chars);
  if (chars < target * 0.7) problems.push('below target ' + chars + '/' + target);
  if (chars > target * 1.45) problems.push('above target ' + chars + '/' + target);
  // 结构
  const sections = body.split(/\r?\n/).filter(l => /^##\s/.test(l));
  if (sections.length < 7 || sections.length > 11) problems.push('sections ' + sections.length);
  if (!body.startsWith('> ')) problems.push('no lead');
  if (!/## 记住这三件事/.test(body)) problems.push('no summary');
  if (c.lab && !body.includes(':::lab ' + c.lab)) problems.push('no lab marker');
  if (c.lab && !/## 动手试试/.test(body)) problems.push('no lab section');
  // 脱敏与标签
  const hit = body.replace(/`[^`]*`/g, '').match(BANNED);
  if (hit) problems.push('banned: ' + hit[0]);
  const jsonNoPath = JSON.stringify(src, (k, v) => (k === 'source' || k === 'sources' ? undefined : v));
  const jhit = jsonNoPath.match(BANNED);
  if (jhit) problems.push('json banned: ' + jhit[0]);
  if ((src.pending || []).length) problems.push('pending not empty');
  // 表码分离
  for (const line of body.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line)) continue;
    for (const cell of line.split('|').slice(1, -1).map(s => s.trim())) {
      if (/^:?-+:?$/.test(cell)) continue;
      if (/[A-Za-z_]\w*\s*\([^()]*[,，][^()]*\)/.test(cell)) problems.push('API in cell: ' + cell.slice(0, 30));
      if (han(cell) > 45) problems.push('long cell: ' + cell.slice(0, 20));
    }
  }
  if (/\$[^$\n]*[_^]|\\\(|\\frac/.test(body)) problems.push('latex');
  // 四列表
  if (TEST_CHAPTERS.has(c.id) && !/\|\s*施加什么\s*\|\s*读什么\s*\|\s*判什么\s*\|\s*不合格的后果\s*\|/.test(body))
    problems.push('missing 4-column test table');
  // 代码块
  const codeBlocks = (body.match(/```/g) || []).length / 2;
  if (['2.6', '2.7', '2.8', '2.10', '2.11', '2.12', '2.13', '3.2', '3.3', '3.6', '3.7', '4.6', '4.8'].includes(c.id) && codeBlocks < 1)
    problems.push('missing code block');
  // 主线占比
  const mainCount = (c.sources || []).filter(isMain).length;
  if (mainCount < 2) warns.push('main-line sources ' + mainCount);
  // JSON 白名单一致
  if (JSON.stringify(src.sources) !== JSON.stringify(c.sources)) problems.push('sources list drift');
  rows.push({ id: c.id, chars, target, mainCount, code: codeBlocks, problems, warns });
  if (problems.length) fails++;
}
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('章', 5) + pad('汉字', 7) + pad('目标', 7) + pad('主线', 5) + pad('码块', 5) + '问题');
for (const r of rows) console.log(pad(r.id, 5) + pad(r.chars, 7) + pad(r.target, 7) + pad(r.mainCount, 5) + pad(r.code, 5) + r.problems.join('; ') + (r.warns.length ? ' [warn] ' + r.warns.join('; ') : ''));
const total = rows.reduce((n, r) => n + r.chars, 0);
console.log(`\n共 ${rows.length} 章 · ${total} 汉字 · 通过 ${rows.length - fails} · 有问题 ${fails}`);
process.exit(fails ? 1 : 0);
