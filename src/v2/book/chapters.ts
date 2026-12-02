import registry from '../../data/v2/registry.json'

export type ChapterCopy = { short: string; gist: [string, string]; tags: [string, string, string] }

// 导语与关键词按 blockId 写；章节名、顺序、节数从 registry 读
export const chapterCopy: Record<string, ChapterCopy> = {
  b1: { short: '基础知识与专业名词', gist: ['先把一台测试机拆成几段：施加什么、读回什么、谁在判对错。', '名词弄清了，读数不对时你才知道该先怀疑芯片还是怀疑机台。'], tags: ['测试链', '源测模式', '时序'] },
  b2: { short: '芯片 1 · LDO', gist: ['LDO 用一个反馈环把输出电压稳住。', '我们沿使能、压差和限流一路测下去，找到它稳不住的边界。'], tags: ['Dropout', '负载调整率', '限流'] },
  b3: { short: '芯片 2 · GX100 & GX1831', gist: ['两颗温度传感器，一颗走单总线，一颗走 I²C。', '把温度从转换到读出的整条路追一遍，读数就不再是黑盒。'], tags: ['单总线', 'I²C', '温度转换'] },
  b4: { short: '芯片 3 · 74LS138', gist: ['三位地址加上使能，选中八路输出里的一路拉低。', '把真值表一行行测完，就知道每个引脚该是什么电平。'], tags: ['3-8 译码', '低有效', '真值表'] },
  b5: { short: '量产数据分析实战', gist: ['芯片测完会留下成千上万条读数。', '用良率、Cpk 和 Bin 分布，看出产线到底稳不稳。'], tags: ['良率', 'Cpk', 'Bin 分布'] }
}

const MIN_PER_MODULE = 12
const count: Record<string, number> = {}
for (const m of registry.modules) count[m.blockId] = (count[m.blockId] ?? 0) + 1

export const chapters = [...registry.blocks]
  .sort((a, b) => a.order - b.order)
  .map((b, i) => {
    const copy = chapterCopy[b.id]
    const n = count[b.id] ?? 0
    return { id: b.id, no: String(i + 1).padStart(2, '0'), title: copy?.short ?? b.title, n, minutes: n * MIN_PER_MODULE, gist: copy?.gist ?? ['', ''], tags: copy?.tags ?? [] }
  })
export type Chapter = (typeof chapters)[number]
