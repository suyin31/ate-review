import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const { stations } = await read('src/data/stations.json');
const registry = await read('src/data/v2/registry.json');
const byOrder = new Map(stations.map(station => [station.order, station]));
const directory = new URL('content/v2/modules/', root);
await mkdir(directory, { recursive: true });

// Editorial selection within the mapped sources: order and one-based key point (0 = core).
const focus = {
  'a-chain': [7, 2], 'a-parts': [1, 4], 'a-meter': [11, 1], 'a-timing': [11, 5],
  'a-c': [5, 3], 'a-msl': [6, 3], 'a-debug': [12, 3],
  'b2-principle': [8, 0], 'b2-tests': [9, 0], 'b2-t861-entry': [23, 4],
  'b2-t861-os': [23, 3], 'b2-t861-uvlo': [9, 5], 'b2-t861-startup': [9, 5],
  'b2-8200-pgs': [14, 2], 'b2-8200-channels': [13, 5], 'b2-8200-loop': [15, 2],
  'b2-8200-cbit': [13, 0], 'b2-8200-migrate': [15, 4], 'b2-8200-uvlo': [9, 4],
  'b2-8200-bringup': [10, 3], 'b3-chip-structure': [17, 0], 'b3-chip-i2c': [17, 5],
  'b3-chip-1wire': [21, 1], 'b3-chip-open-drain': [20, 2], 'b3-plan-bgs': [18, 1],
  'b3-plan-addr': [18, 3], 'b3-plan-temp': [18, 2], 'b3-8200-pattern': [20, 5],
  'b3-8200-bgs-code': [18, 3], 'b3-8200-board': [19, 1], 'b4-chip-truth': [22, 2],
  'b4-chip-dcac': [29, 2], 'b4-plan-vectors': [22, 2], 'b4-s100-intro': [22, 1],
  'b4-s100-projects': [22, 1], 'b4-ms8000-hw': [28, 2], 'b4-ms8000-limit': [27, 5],
  'b5-yield': [30, 2], 'b5-grr': [30, 3], 'b5-pat': [30, 2], 'b5-cpk': [30, 3],
};
// For long first sentences, select a complete source clause specific to the module.
const excerpts = {
  'a-parts': '输出高电平必须靠外部上拉电阻接电源',
  'b2-tests': '进门先查引脚通不通，再测电流、电压、阈值、限流和启动时间，最后出门再复查一遍',
  'b2-t861-uvlo': 'T05 抓稳压环交棒给限流环的拐点',
  'b2-t861-startup': 'T06 测从拉高使能到输出建立的时间差',
  'b2-8200-uvlo': '抓输出跨过 1.0 V 的开关临界点',
  'b3-chip-structure': 'GX100/GX101 是兼容 SMBus/I2C 的高精度低功耗数字温度传感器',
  'b3-plan-addr': '测试变地址切换引脚接法后必须复位或重新上电',
  'b3-plan-temp': '通过单总线协议读取旁边GX1831的环境温度Ta做温差比对',
  'b4-plan-vectors': '测 VOH 和 VOL 必须一边带载拉灌电流一边看电压',
  'b4-s100-projects': '用 @@BOOKING 确认实际跑哪些 @@PLAN',
};
const clean = text => text.replace(/\*\*|`/g, '').replace(/\\([_~<>])/g, '$1').trim();
const line = text => clean(text).replace(/\s+/gu, ' ');

function takeaway(entry, sources) {
  const [order, point] = focus[entry.id] ?? [];
  const selected = sources.find(s => s.order === order);
  const candidates = [point ? selected?.keyPoints[point - 1]?.plain : selected?.sections.core[0],
    ...sources.flatMap(s => [...s.sections.core, ...s.keyPoints.map(k => k.plain)])];
  for (const candidate of candidates.filter(Boolean)) {
    const first = line(candidate).split(/[。！？]/u)[0];
    const excerpt = excerpts[entry.id];
    if (excerpt && excerpt.length < 40 && first.includes(excerpt)) return excerpt + '。';
    if (first.length < 40) return first + '。';
    // Keep the longest prefix ending at an actual clause boundary outside parentheses.
    const boundaries = [...first.matchAll(/[，；：](?![^（(）)]*[）)])/gu)];
    const end = boundaries.filter(m => m.index > 0 && m.index < 40).at(-1);
    if (end) return first.slice(0, end.index) + '。';
  }
  throw new Error(entry.id + ' 缺少可摘录的一句话');
}

function lists(items) {
  const blocks = [];
  for (let i = 0; i < items.length; i += 6) {
    blocks.push({ type: 'list', ordered: false, items: items.slice(i, i + 6) });
  }
  return blocks;
}

function tableRow(part) {
  const match = part.match(/^([^，。；：:（）()]{1,24}?)([：:]|约|为)(.+)$/u);
  if (!match) return null;
  const [, item, join, tail] = match;
  const split = tail.search(/[，。](?![^（）()]*[）)])/u);
  const value = split < 0 ? tail : tail.slice(0, split);
  if (!value.trim() || !/\d|若|当|时|需|必须|条件|开启|关闭|电平|导通|断开|模式|高阻|[=<>≥≤]/u.test(value)) return null;
  return { cells: { item: item.trim(), value: ((join === '约' ? join : '') + value).trim(),
    note: split < 0 ? '' : tail.slice(split + 1).trim() } };
}

function detailBlocks(point) {
  const detail = line(point.detail);
  const parts = detail.split(/[；;]/u).map(s => s.trim()).filter(Boolean);
  const rows = parts.map(tableRow);
  if (rows.length >= 2 && rows.every(Boolean)) {
    return [{ type: 'table', caption: point.title, columns: [
      { key: 'item', label: '项' }, { key: 'value', label: '条件或值' }, { key: 'note', label: '说明' },
    ], rows }];
  }
  return lists(detail.split(/[。；;]/u).map(s => s.trim()).filter(Boolean));
}

function badges(text) {
  const patterns = [
    ['val', '数值', /[−-]?(?:\d+(?:\.\d+)?|\.\d+) ?(?:kΩ|mA|[µμu]A|ms|[µμu]s|°C|Ω|V|A)(?![A-Za-z])/gu],
    ['pin', '引脚', /\b(?:VIN|VOUT|EN|GND|DQ|SDA|SCL)\b/gu],
    ['api', 'API', /\bSts[A-Za-z]+\b/gu],
    ['flag', '标志', /\b[A-Z]+_[A-Z_]+\b/gu],
  ];
  const items = [];
  for (const [kind, label, regex] of patterns) {
    for (const value of new Set(text.match(regex))) items.push({ label, value, kind });
  }
  return items.length ? [{ type: 'badges', items }] : [];
}

for (const entry of registry.modules) {
  const { id, blockId, layer, platform, title, question } = entry;
  const sources = entry.legacyStationOrders.map(n => byOrder.get(n)).filter(s =>
    s && (s.keyPoints.length || s.sections.core.some(Boolean) || s.sections.concepts.some(Boolean)));
  const pending = '待从本机知识库补写';
  const blocks = [{ type: 'takeaway', tone: sources.length ? 'core' : 'pending',
    text: sources.length ? takeaway(entry, sources) : pending }];
  if (!sources.length) blocks.push(...lists([pending]));
  for (const source of sources) {
    for (const point of source.keyPoints) {
      const lines = clean(point.plain).split(/\r\n|[\r\n\u2028\u2029]/u);
      let plain = lines.slice(0, 3).join('\n').trim();
      if (lines.length > 3) {
        const boundary = [...plain.matchAll(/[。！？]/gu)].at(-1);
        plain = boundary ? plain.slice(0, boundary.index + 1) : line(point.plain).split(/(?<=[。！？])/u)[0];
      }
      blocks.push({ type: 'text', text: plain }, ...detailBlocks(point),
        ...badges(line(point.plain + ' ' + point.detail)));
    }
    const concepts = source.sections.concepts.flatMap(chunk => clean(chunk).split(/\r?\n/u))
      .map(s => line(s).replace(/^[-*]\s+/u, '')).filter(Boolean);
    blocks.push(...lists(concepts), ...badges(concepts.join(' ')));
  }
  const minutes = Math.max(1, Math.ceil(blocks.reduce((sum, block) =>
    sum + (block.text?.length ?? 0) + (block.type === 'list' ? block.items.join('').length : 0), 0) / 400));
  const module = { id, blockId, layer, platform, title, question, minutes, status: 'pending', blocks,
    testRefs: [], codeRefs: [], sourceRefs: sources.map(s => ({
      path: 'src/data/stations.json', locator: s.id,
    })) };
  await writeFile(new URL(id + '.json', directory), JSON.stringify(module, null, 2) + '\n');
}
