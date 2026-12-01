import { readdir, readFile } from 'node:fs/promises';
import { md2blocks } from './v2-md2blocks.mjs';
import { basename, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('../content/v2/modules/', import.meta.url));
const types = new Set(['takeaway', 'text', 'table', 'list', 'badges', 'lab']);

export async function readModules(files) {
  if (!files) {
    const selected = new Map();
    for (const name of (await readdir(directory)).sort()) {
      const ext = extname(name);
      if (ext !== '.md' && ext !== '.json') continue;
      const id = basename(name, ext);
      if (ext === '.md' || !selected.has(id)) selected.set(id, resolve(directory, name));
    }
    files = [...selected.values()];
  }
  return Promise.all(files.map(async file => {
    let id = basename(file, extname(file));
    try {
      const source = await readFile(file, 'utf8');
      const module = file.endsWith('.md') ? md2blocks(source) : JSON.parse(source);
      if (file.endsWith('.md') && module.id !== id) throw new Error('front-matter id 与文件名不符');
      id = module.id ?? id;
      if (!Array.isArray(module.blocks) || module.blocks[0]?.type !== 'takeaway') {
        throw new Error('首块必须是 takeaway');
      }
      for (const [i, block] of module.blocks.entries()) {
        const invalid = message => { throw new Error('blocks[' + i + '] ' + message); };
        if (!types.has(block?.type)) invalid('未知积木类型');
        if (block.type === 'takeaway' && (typeof block.text !== 'string' ||
          [...block.text.replace(/`/g,'')].length > 48)) invalid('takeaway 必须是不超过 40 字的字符串');
        if (block.type === 'text' && (typeof block.text !== 'string' ||
          block.text.split(/\r\n|[\r\n\u2028\u2029]/u).length > 3)) invalid('text 必须是不超过 3 行的字符串');
        if (block.type === 'list' && (!Array.isArray(block.items) || block.items.length > 6)) {
          invalid('list 必须提供至多 6 项的 items 数组');
        }
        if (block.type === 'table' && (!Array.isArray(block.columns) || block.columns.length > 5)) {
          invalid('table 必须提供至多 5 列的 columns 数组');
        }
      }
      return module;
    } catch (error) {
      throw new Error(file + ' [' + id + ']: ' + error.message);
    }
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const files = process.argv.slice(2);
    const modules = await readModules(files.length ? files : undefined);
    console.log('通过校验的模块数：' + modules.length);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
