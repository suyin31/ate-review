import { parse } from 'yaml';

const listItem = /^([-*+]|\d+[.)])\s+(.+)$/u;

function tableCells(line) {
  // Split only on delimiters outside inline code.
  const tokens = line.replace(/^\||\|$/g, '').match(/`+[^`]*?`+|\\.|[^|`\\]+|./gu) ?? [];
  const cells = [''];
  for (const token of tokens) {
    if (token === '|') cells.push('');
    else cells[cells.length - 1] += token === '\\|' ? '|' : token;
  }
  return cells.map(cell => cell.trim());
}

function sectionBlock(caption, lines) {
  const content = lines.filter(Boolean);
  if (!content.length) return;
  if (!caption) throw new Error('正文缺少 ## 小节标题');
  if (content.some(line => line.startsWith('|'))) {
    if (!content.every(line => line.startsWith('|'))) throw new Error(caption + ' 混排了表格与其他正文');
    const [labels, separator, ...values] = content.map(tableCells);
    if (separator?.length !== labels.length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) {
      throw new Error(caption + ' 表格分隔行无效');
    }
    const columns = labels.map((label, i) => ({ key: 'c' + (i + 1), label }));
    const rows = values.map(row => {
      if (row.length !== columns.length) throw new Error(caption + ' 表格行列数不符');
      return { cells: Object.fromEntries(columns.map(({ key }, i) => [key, row[i]])) };
    });
    return { type: 'table', caption, columns, rows };
  }
  const matches = content.map(line => line.match(listItem));
  if (matches.some(Boolean)) {
    const ordered = /^\d/.test(matches[0]?.[1]);
    if (!matches.every(match => match && /^\d/.test(match[1]) === ordered)) {
      throw new Error(caption + ' 混排了不同列表或正文');
    }
    return { type: 'list', caption, ordered, items: matches.map(match => match[2]) };
  }
  return { type: 'text', caption, text: lines.join('\n').trim() };
}

export function md2blocks(markdown) {
  const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!header) throw new Error('缺少 front-matter');
  const { sources = [], testRefs = [], codeRefs = [], ...fields } = parse(header[1]);
  const lines = source.slice(header[0].length).trim().split('\n').map(line => line.trim());
  const quote = [];
  let i = 0;
  while (lines[i]?.startsWith('> ')) quote.push(lines[i++].slice(2));
  if (!quote.length) throw new Error('首块必须是 takeaway');
  const blocks = [{ type: 'takeaway', tone: 'core', text: quote.join('\n') }];
  let caption = '';
  let section = [];
  function flush() {
    const block = sectionBlock(caption, section);
    if (block) blocks.push(block);
    section = [];
  }
  for (const line of lines.slice(i)) {
    if (line.startsWith('## ')) {
      flush();
      caption = line.slice(3).trim();
    } else if (line.startsWith(':::lab')) {
      flush();
      const directive = line.match(/^:::lab\s+(\S+)$/);
      if (!directive) throw new Error(':::lab 需要一个 labId');
      blocks.push({ type: 'lab', labId: directive[1], preset: {}, caption: '' });
      caption = '';
    } else {
      section.push(line);
    }
  }
  flush();
  return { ...fields, blocks, testRefs, codeRefs, sourceRefs: sources.map(path => ({ path })) };
}
