"""v4 全量双线线上抽验：Vercel 与 GitHub Pages。

用法：
  python3 scripts/live-full-check.py

每个 host 跑两遍视口：
  桌面 1440×900：首页、2.9(Stack)、2.13(Tree)、2.11(Wave)，外加自测与闪卡
  手机 390×844：首页、2.9、2.13、2.11、5.6(Tree)
逐页检查 console error / pageerror / 横向溢出，并确认图卡按预期图元渲染、自测可展开、闪卡出现。
全部通过打印 LIVE-FULL-QA OK，否则列出明细并 exit 1。
两张大图写到 downloads/，其余实拍落 shots/live-v4-full/。
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
DL = '/workspace/downloads'
OUT = os.path.join(ROOT, 'shots/live-v4-full')
HOSTS = {
    'vercel': 'https://ate-review.vercel.app/',
    'pages': 'https://suyin31.github.io/ate-review/',
}
EXPECT = {'2.9': 'stack', '2.13': 'tree', '2.11': 'wave', '5.6': 'tree'}
DESK = ['2.9', '2.13', '2.11']
MOB = ['2.9', '2.13', '2.11', '5.6']
VIEWPORTS = {
    'd': dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2),
    'm': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True),
}
THEME_KEYS = ['ate.theme', 'ate.v4.theme']
OVERFLOW_JS = "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
SVG_JS = """() => {
  const f = document.querySelector('figure.fig-card')
  if (!f) return null
  const marks = f.querySelectorAll('line,path,polyline,polygon,rect,circle,text')
  return {
    type: f.getAttribute('data-fig-type'),
    id: f.getAttribute('data-fig'),
    marks: marks.length,
    svg: f.querySelectorAll('svg').length,
    texts: f.querySelectorAll('svg text').length,
    h: Math.round(f.getBoundingClientRect().height),
  }
}"""


class Run:
    def __init__(self):
        self.issues, self.checked, self.shots = [], 0, 0
        self.rows = []

    def add(self, tag, msg):
        self.issues.append(f'{tag} {msg}')


async def settle(page, ms=900):
    await page.wait_for_load_state('networkidle')
    await page.wait_for_timeout(ms)


async def overflow(page, run, tag):
    m = await page.evaluate(OVERFLOW_JS)
    if m['sw'] > m['cw'] + 1:
        run.add(tag, f"OVERFLOW scrollWidth {m['sw']} > clientWidth {m['cw']}")
    return m


async def shot(page, run, path, full=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    await page.screenshot(path=path, full_page=full)
    run.shots += 1


async def chapter_pass(page, run, host, vp, cid):
    tag = f'[{host} {vp} {cid}]'
    await page.goto(f'{HOSTS[host]}#/c/{cid}')
    await settle(page)
    run.checked += 1
    await overflow(page, run, tag)
    fig = page.locator('figure.fig-card').first
    try:
        await fig.wait_for(state='visible', timeout=15000)
    except Exception:
        run.add(tag, 'NO-FIGURE 图卡未渲染')
        return None
    await fig.scroll_into_view_if_needed()
    await page.wait_for_timeout(700)
    await overflow(page, run, tag)
    info = await page.evaluate(SVG_JS)
    run.rows.append(f"{tag} fig={info['id']} type={info['type']} marks={info['marks']} text={info['texts']} h={info['h']}")
    exp = EXPECT.get(cid)
    if exp and info['type'] != exp:
        run.add(tag, f"FIG-TYPE 期望 {exp} 实际 {info['type']}")
    if not info['svg'] or info['marks'] < 6:
        run.add(tag, f"FIG-EMPTY svg={info['svg']} marks={info['marks']}")
    if info['h'] < 80:
        run.add(tag, f'FIG-TINY 高度 {info["h"]}px')
    return info


async def host_pass(browser, run, host):
    for vp, chapters in (('d', DESK), ('m', MOB)):
        ctx = await browser.new_context(color_scheme='light', **VIEWPORTS[vp])
        sets = ''.join(f"localStorage.setItem('{k}','light');" for k in THEME_KEYS)
        await ctx.add_init_script(f"try{{{sets}}}catch(e){{}}")
        page = await ctx.new_page()
        where = {'tag': f'[{host} {vp}]'}
        page.on('console', lambda m: run.add(where['tag'], f'CONSOLE-ERROR {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: run.add(where['tag'], f'PAGEERROR {e}'))

        where['tag'] = f'[{host} {vp} home]'
        await page.goto(HOSTS[host])
        await settle(page)
        run.checked += 1
        await overflow(page, run, where['tag'])
        body = await page.evaluate("() => document.body.innerText.slice(0, 4000)")
        if 'ATE' not in body:
            run.add(where['tag'], 'HOME-EMPTY 首页没有正文')
        await shot(page, run, os.path.join(OUT, host, f'{vp}-home.png'))

        for cid in chapters:
            where['tag'] = f'[{host} {vp} {cid}]'
            await chapter_pass(page, run, host, vp, cid)
            path = os.path.join(OUT, host, f'{vp}-{cid}.png')
            if host == 'vercel' and cid == '2.13' and vp == 'd':
                path = os.path.join(DL, 'ate-full-live-vercel-2.13.png')
            if vp == 'm' and cid == '5.6':
                path = os.path.join(DL, 'ate-full-live-mobile-5.6.png')
            await shot(page, run, path, full=(cid == '5.6'))

        if vp == 'd':
            tag = f'[{host} {vp} quiz 2.9]'
            where['tag'] = tag
            await page.goto(f'{HOSTS[host]}#/c/2.9')
            await settle(page)
            run.checked += 1
            try:
                toggle = page.locator('.quiz-toggle').first
                await toggle.scroll_into_view_if_needed()
                if await toggle.get_attribute('aria-expanded') != 'true':
                    await toggle.click()
                await page.wait_for_timeout(700)
                if await toggle.get_attribute('aria-expanded') != 'true':
                    run.add(tag, 'QUIZ 点击后未展开')
                cards = await page.locator('.quiz-card').count()
                if cards == 0:
                    run.add(tag, 'QUIZ 没有题目卡')
                await page.locator('.quiz-card').first.scroll_into_view_if_needed()
                await page.wait_for_timeout(300)
                await overflow(page, run, tag)
                await shot(page, run, os.path.join(OUT, host, 'd-quiz.png'))
            except Exception as e:
                run.add(tag, f'QUIZ 不可用：{e.__class__.__name__} {e}')
            tag = f'[{host} {vp} deck 2.13]'
            where['tag'] = tag
            try:
                await page.goto(f'{HOSTS[host]}#/c/2.13')
                await settle(page)
                deck = page.locator('section.deck').first
                await deck.scroll_into_view_if_needed()
                n = await page.locator('section.deck .deck-card, section.deck button').count()
                if n == 0:
                    run.add(tag, 'DECK 闪卡没有卡片')
                await page.wait_for_timeout(400)
                await overflow(page, run, tag)
                await shot(page, run, os.path.join(OUT, host, 'd-deck.png'))
                run.rows.append(f'{tag} cards={n}')
            except Exception as e:
                run.add(tag, f'DECK 不可用：{e.__class__.__name__} {e}')

        await ctx.close()


async def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(DL, exist_ok=True)
    run = Run()
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--no-proxy-server'])
        for host in HOSTS:
            await host_pass(browser, run, host)
        await browser.close()

    for r in run.rows:
        print(r)
    stats = f'{run.checked} 次页面检查 · 截图 {run.shots} 张'
    if run.issues:
        print('\n'.join(run.issues))
        print(f'\nLIVE-FULL-QA FAIL：{len(run.issues)} 项 · {stats}')
        sys.exit(1)
    print(f'LIVE-FULL-QA OK · {stats}')

asyncio.run(main())
