"""图卡 / 自测 / 闪卡的 DOM 级 QA 与截图。

用法：
  python3 scripts/qa-rich-dom.py            # QA + 截图到 shots/v4-rich-w1/
  python3 scripts/qa-rich-dom.py --qa-only  # 只跑 QA，不截图

桌面 1440×900 与手机 390×844，各跑浅色与深色两遍，逐章检查：
  a) console error / pageerror
  b) 文档横向溢出
  c) 图卡内线段（line/path/polyline）压文字（TEXT-CROSS）、穿节点框（BOX-CROSS）
预览服务按 scripts/shoot-v4-polished.py 的方式起：npm run preview -- --port 4199 --strictPort。
它读的是 dist/，源码比 dist 新时会先打印提醒（不自动构建）。
全部通过打印 RICH-QA OK，否则列出明细并 exit 1。
"""
import asyncio, os, signal, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4199
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
OUT = os.path.join(ROOT, 'shots/v4-rich-w1')
# --all：全站铺开后的实拍统一落到 shots/v4-rich-w2/，不盖掉 W1 的六章实拍。
if '--all' in sys.argv[1:]:
    OUT = os.path.join(ROOT, 'shots/v4-rich-w2')
CHAPTERS = ['1.2', '1.5', '1.7', '2.2', '4.2', '5.4']
# --all：把 src/data/figures/ 下每一章都跑一遍（W2 铺开全站后用）。
if '--all' in sys.argv[1:]:
    _fig_dir = os.path.join(ROOT, 'src/data/figures')
    CHAPTERS = sorted(
        (f[:-5] for f in os.listdir(_fig_dir) if f.endswith('.json')),
        key=lambda s: tuple(int(x) for x in s.split('.')),
    )
QUIZ_DECK_CHAPTER = '1.2'
# 站点实际读的主题键是 ate.v4.theme；ate.theme 一并写上。
THEME_KEYS = ['ate.theme', 'ate.v4.theme']
VIEWPORTS = {
    'd': dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2),
    'm': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True),
}
THEMES = ['light', 'dark']

QA_ONLY = '--qa-only' in sys.argv[1:]

os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu' + (
    ':' + os.environ['LD_LIBRARY_PATH'] if os.environ.get('LD_LIBRARY_PATH') else '')


def is_up():
    return subprocess.run(['curl', '-sf', '--noproxy', '*', '--max-time', '3', BASE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def start_preview():
    """起 vite preview；端口上已有服务时直接复用，返回 None。"""
    if is_up():
        print(f'[preview] {BASE} 已在运行，直接复用')
        return None
    env = dict(os.environ)
    env['PATH'] = '/workspace/toolchain/node-v22.20.0-linux-x64/bin:' + env.get('PATH', '')
    p = subprocess.Popen(['npm', 'run', 'preview', '--', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
                         cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if is_up():
            return p
    stop_preview(p)
    raise RuntimeError('preview not up')


def stop_preview(p):
    # npm 再起 vite 子进程；按进程组整组结束，避免留下孤儿 preview 占着端口锁。
    try:
        os.killpg(p.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        p.wait(timeout=5)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)


def warn_if_stale():
    dist = os.path.join(ROOT, 'dist/index.html')
    if not os.path.exists(dist):
        raise RuntimeError('dist/ 不存在，先 npm run build')
    built = os.path.getmtime(dist)
    newer = []
    for d, _, files in os.walk(os.path.join(ROOT, 'src')):
        newer += [os.path.join(d, f) for f in files if os.path.getmtime(os.path.join(d, f)) > built]
    if newer:
        print(f'[warn] {len(newer)} 个源码文件比 dist 新（如 {os.path.relpath(newer[0], ROOT)}），预览测的是旧构建')


# 图卡几何检查。线段一律换算成屏幕坐标的小段：line 一段，polyline 按顶点分段，path 按 getPointAtLength 采样；
# 斜线再切成 ≤4px 的小片，使每片的外接矩形都是“厚度 ≤4px 的细矩形”。矩形按描边宽度外扩一半。
GEOM_JS = r"""
(fig) => {
  const R = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom })
  const inter = (a, b) => {
    const l = Math.max(a.l, b.l), t = Math.max(a.t, b.t), r = Math.min(a.r, b.r), bb = Math.min(a.b, b.b)
    return r > l && bb > t ? { l, t, r, b: bb } : null
  }
  const area = (x) => (x ? (x.r - x.l) * (x.b - x.t) : 0)
  const visible = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 || r.height > 0
  }
  const desc = (el) => {
    const cls = el.getAttribute('class')
    return el.tagName.toLowerCase() + (cls ? '.' + cls.trim().split(/\s+/).join('.') : '')
  }
  const txt = (el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)

  const texts = [...fig.querySelectorAll('svg text')].filter((t) => txt(t) && visible(t))
    .map((t) => ({ el: t, rect: R(t.getBoundingClientRect()), label: txt(t) }))

  const rectsAll = [...fig.querySelectorAll('svg rect')].filter((r) => /\bbx/.test(r.getAttribute('class') || '') && visible(r))
    .map((r) => ({ el: r, rect: R(r.getBoundingClientRect()) }))
  // 外框（包住别的节点框的 rect）不算节点。
  const contains = (a, b) => a.l <= b.l + 0.5 && a.t <= b.t + 0.5 && a.r >= b.r - 0.5 && a.b >= b.b - 0.5
  const boxes = rectsAll.filter((a) => !rectsAll.some((b) => b !== a && contains(a.rect, b.rect)))

  const lines = []
  for (const el of fig.querySelectorAll('svg line, svg path, svg polyline')) {
    if (!visible(el)) continue
    const cs = getComputedStyle(el)
    if (cs.stroke === 'none' || cs.stroke === '' || parseFloat(cs.strokeWidth) === 0 || parseFloat(cs.strokeOpacity) === 0) continue
    const m = el.getScreenCTM()
    if (!m) continue
    const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1
    const half = (parseFloat(cs.strokeWidth) || 1) * scale / 2
    const P = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y] }
    let pts = []
    const tag = el.tagName.toLowerCase()
    if (tag === 'line') {
      pts = [P(el.x1.baseVal.value, el.y1.baseVal.value), P(el.x2.baseVal.value, el.y2.baseVal.value)]
    } else if (tag === 'polyline') {
      pts = [...el.points].map((p) => P(p.x, p.y))
    } else {
      const L = el.getTotalLength()
      if (!(L > 0)) continue
      const n = Math.min(600, Math.max(2, Math.ceil(L / 2)))
      for (let i = 0; i <= n; i++) { const p = el.getPointAtLength((L * i) / n); pts.push(P(p.x, p.y)) }
    }
    if (pts.length < 2) continue
    const pieces = []
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1]
      const dx = x2 - x1, dy = y2 - y1
      const axis = Math.abs(dx) < 0.5 || Math.abs(dy) < 0.5
      const k = axis ? 1 : Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4))
      for (let j = 0; j < k; j++) {
        const ax = x1 + (dx * j) / k, ay = y1 + (dy * j) / k, bx = x1 + (dx * (j + 1)) / k, by = y1 + (dy * (j + 1)) / k
        const r = { l: Math.min(ax, bx) - half, t: Math.min(ay, by) - half, r: Math.max(ax, bx) + half, b: Math.max(ay, by) + half }
        if (Math.min(r.r - r.l, r.b - r.t) <= 4) pieces.push(r)
      }
    }
    lines.push({ el, label: desc(el), pieces, ends: [pts[0], pts[pts.length - 1]] })
  }

  const edgeDist = ([x, y], b) => {
    const inside = x >= b.l && x <= b.r && y >= b.t && y <= b.b
    if (inside) return Math.min(x - b.l, b.r - x, y - b.t, b.b - y)
    const dx = Math.max(b.l - x, 0, x - b.r), dy = Math.max(b.t - y, 0, y - b.b)
    return Math.hypot(dx, dy)
  }

  const out = []
  for (const ln of lines) {
    for (const t of texts) {
      let a = 0
      for (const p of ln.pieces) a += area(inter(p, t.rect))
      if (a > 0.01) out.push({ kind: 'TEXT-CROSS', el: ln.label, target: `text "${t.label}"`, detail: `${a.toFixed(1)}px²` })
    }
    for (const bx of boxes) {
      if (ln.ends.some((e) => edgeDist(e, bx.rect) <= 10)) continue
      let depth = 0
      for (const p of ln.pieces) {
        const x = inter(p, bx.rect)
        if (!x) continue
        const dX = Math.min(x.r - bx.rect.l, bx.rect.r - x.l)
        const dY = Math.min(x.b - bx.rect.t, bx.rect.b - x.t)
        depth = Math.max(depth, Math.min(dX, dY))
      }
      if (depth > 2) {
        const inner = [...fig.querySelectorAll('svg text')].find((t) => contains(bx.rect, R(t.getBoundingClientRect())))
        out.push({ kind: 'BOX-CROSS', el: ln.label, target: desc(bx.el) + (inner ? ` "${txt(inner)}"` : ''), detail: `深 ${depth.toFixed(1)}px` })
      }
    }
  }
  return { issues: out, stats: { lines: lines.length, texts: texts.length, boxes: boxes.length } }
}
"""

OVERFLOW_JS = """() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"""


class Run:
    def __init__(self):
        self.issues = []
        self.shots = 0
        self.checked = 0
        self.geom = {'lines': 0, 'texts': 0, 'boxes': 0}

    def add(self, tag, msg):
        self.issues.append(f'{tag} {msg}')


async def settle(page, ms=500):
    await page.wait_for_load_state('networkidle')
    await page.wait_for_timeout(ms)


async def check_overflow(page, run, tag):
    m = await page.evaluate(OVERFLOW_JS)
    if m['sw'] > m['cw'] + 1:
        run.add(tag, f"OVERFLOW scrollWidth {m['sw']} > clientWidth {m['cw']}")


async def shot(page, run, name):
    if QA_ONLY:
        return
    await page.screenshot(path=os.path.join(OUT, f'{name}.png'))
    run.shots += 1


async def pass_one(browser, run, vp, theme):
    ctx = await browser.new_context(color_scheme=theme, **VIEWPORTS[vp])
    sets = ''.join(f"localStorage.setItem('{k}','{theme}');" for k in THEME_KEYS)
    await ctx.add_init_script(f"try{{{sets}}}catch(e){{}}")
    page = await ctx.new_page()
    where = {'tag': f'[{vp}-{theme}]'}
    page.on('console', lambda m: run.add(where['tag'], f'CONSOLE-ERROR {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: run.add(where['tag'], f'PAGEERROR {e}'))

    async def visit(route, label):
        where['tag'] = f'[{vp}-{theme} {label}]'
        await page.goto(BASE + route)
        await settle(page)
        got = await page.evaluate("() => document.documentElement.dataset.theme || ''")
        if got != theme:
            run.add(where['tag'], f'THEME data-theme="{got}"，期望 {theme}')
        run.checked += 1
        return where['tag']

    for cid in CHAPTERS:
        tag = await visit(f'#/c/{cid}', cid)
        fig = page.locator('figure.fig-card').first
        try:
            await fig.wait_for(state='visible', timeout=8000)
        except Exception:
            run.add(tag, 'NO-FIGURE 图卡未渲染')
            await check_overflow(page, run, tag)
            continue
        await fig.scroll_into_view_if_needed()
        await page.wait_for_timeout(600)  # 等 fig-in 入场动画结束，几何才稳定
        await check_overflow(page, run, tag)
        res = await fig.evaluate(GEOM_JS)
        for k in run.geom:
            run.geom[k] += res['stats'][k]
        fig_type = await fig.get_attribute('data-fig-type')
        # matrix（HTML 表格）/ stack（只堆层）/ grid（只有格）本来就没有连线，不算错。
        if res['stats']['lines'] == 0 and fig_type not in ('matrix', 'stack', 'grid'):
            run.add(tag, 'NO-LINES 图卡里没找到可检查的线段')
        seen = set()
        for it in res['issues']:
            key = (it['kind'], it['el'], it['target'])
            if key in seen:
                continue
            seen.add(key)
            run.add(tag, f"{it['kind']} {cid} {it['el']} × {it['target']}（{it['detail']}）")
        await shot(page, run, f'{vp}-{theme}-{cid}')

    if theme == 'light':
        tag = await visit('#/', 'home')
        await check_overflow(page, run, tag)
        await shot(page, run, f'{vp}-home')

        tag = await visit(f'#/c/{QUIZ_DECK_CHAPTER}', f'quiz {QUIZ_DECK_CHAPTER}')
        toggle = page.locator('.quiz-toggle').first
        try:
            await toggle.wait_for(state='visible', timeout=8000)
            await toggle.scroll_into_view_if_needed()
            if await toggle.get_attribute('aria-expanded') != 'true':
                await toggle.click()
            await page.wait_for_timeout(600)
            if await toggle.get_attribute('aria-expanded') != 'true':
                run.add(tag, 'QUIZ 点击后未展开')
            await page.locator('.quiz-card').first.scroll_into_view_if_needed()
            await page.wait_for_timeout(300)
            await check_overflow(page, run, tag)
            await shot(page, run, f'{vp}-quiz')
        except Exception as e:
            run.add(tag, f'QUIZ 自测卡不可用：{e.__class__.__name__}')

        where['tag'] = f'[{vp}-{theme} deck {QUIZ_DECK_CHAPTER}]'
        deck = page.locator('section.deck').first
        try:
            await deck.wait_for(state='visible', timeout=8000)
            await deck.scroll_into_view_if_needed()
            await page.wait_for_timeout(400)
            await check_overflow(page, run, where['tag'])
            await shot(page, run, f'{vp}-deck')
        except Exception as e:
            run.add(where['tag'], f'DECK 闪卡不可用：{e.__class__.__name__}')

    await ctx.close()


async def main():
    warn_if_stale()
    if not QA_ONLY:
        os.makedirs(OUT, exist_ok=True)
    server = start_preview()
    run = Run()
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(args=['--no-proxy-server'])  # 环境里有 http_proxy，本机预览不走代理
            for vp in VIEWPORTS:
                for theme in THEMES:
                    await pass_one(browser, run, vp, theme)
            await browser.close()
    finally:
        if server:
            stop_preview(server)

    g = run.geom
    stats = (f'{run.checked} 次页面检查 · 线段 {g["lines"]} · 文字 {g["texts"]} · 节点框 {g["boxes"]}'
             + ('' if QA_ONLY else f' · 截图 {run.shots} 张 → {os.path.relpath(OUT, ROOT)}/'))
    if run.issues:
        print('\n'.join(run.issues))
        print(f'\nRICH-QA FAIL：{len(run.issues)} 项 · {stats}')
        sys.exit(1)
    print(f'RICH-QA OK · {stats}')


asyncio.run(main())
