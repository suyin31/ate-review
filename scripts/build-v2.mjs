import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { readModules } from './v2-validate.mjs';

const output = new URL('../public/data/v2/', import.meta.url);
const registry = JSON.parse(await readFile(new URL('../src/data/v2/registry.json', import.meta.url), 'utf8'));
const content = await readModules();
const byId = new Map(content.map(module => [module.id, module]));
const knownIds = new Set(registry.modules.map(entry => entry.id));
if (byId.size !== content.length) throw new Error('正文模块 ID 重复');
for (const id of byId.keys()) {
  if (!knownIds.has(id)) throw new Error('未注册的模块：' + id);
}

const index = [];
const details = [];
for (const { id, blockId, layer, platform, title, question } of registry.modules) {
  const body = byId.get(id);
  if (!body) continue;
  const metadata = { id, blockId, layer, platform, title: body.title ?? title, question: body.question || question || '' };
  if (!Number.isFinite(body.minutes) || !['pending', 'verified'].includes(body.status)) {
    throw new Error(id + ' 缺少有效的 minutes 或 status');
  }
  index.push({ ...metadata, minutes: body.minutes, status: body.status,
    blockTypes: [...new Set(body.blocks.map(block => block.type))] });
  details.push({ ...body, ...metadata });
}

async function write(name, data) {
  await writeFile(new URL(name, output), JSON.stringify(data, null, 2) + '\n');
}
const moduleDir = new URL('module/', output);
await mkdir(moduleDir, { recursive: true });
for (const detail of details) await write('module/' + detail.id + '.json', detail);
await write('blocks.json', registry.blocks);
await write('index.json', index);
for (const name of await readdir(moduleDir)) {
  if (name.endsWith('.json') && !byId.has(name.slice(0, -5))) await unlink(new URL(name, moduleDir));
}
