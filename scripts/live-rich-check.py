"""线上 W1 抽验：GitHub Pages 与 Vercel 双线，逐章查报错 / 横向溢出 / 图卡几何。

用法：
  python3 scripts/live-rich-check.py

检查 https://suyin31.github.io/ate-review/ 与 https://ate-review.vercel.app/ 的
首页、1.2、4.2、5.4：console error、pageerror、横向溢出、图卡是否渲染、自测/闪卡是否可用，
并把实拍写到 shots/v4-rich-w1-live/<host>/。全部通过打印 LIVE-RICH-QA OK。
"""
import asyncio, os, re, sys
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
OUT = os.path.join(ROOT, 'shots/v4-rich-w1-live')
HOSTS = {
    'pages': 'https://suyin31.github.io/ate-review/',
    'vercel': 'https://ate-review.vercel.app/',
}
CHAPTERS = ['1.2', '4.2', '5.4']
THEME_KEYS = ['ate.theme', 'ate.v4.theme']
VIEWPORTS = {
    'd': dict(viewport={'width': 1440, 'height': 900}, device_scale_factor=2),
    'm': dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True),
}

os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu' + (
    ':' + os.environ['LD_LIBRARY_PATH'] if os.environ.get('LD_LIBRARY_PATH') else '')

# 复用 qa-rich-dom.py 里已经调好的几何检查脚本
_src = open(os.path.join(ROOT, 'scripts/qa-rich-dom.py'), encoding='utf-8').read()
GEOM_JS = re.search(r'GEOM_JS = r"""(.*?)"""', _src, re.S).group(1)
OVERFLOW_JS = "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"


class Run:
    def __init__(self):
        self.issues = []
        self.checked = 0
        self.shots = 0
        self.geom = {'lines': 0, 'texts': 0, 'boxes': 0}

    def add(self, tag, msg):
        self.issues.append(f'{tag} {msg}')


async def settle(page, ms=700):
    await page.wait_for_load_state('networkidle')
    await page.wait_for_timeout(ms)


async def check_overflow(page, run, tag):
    m = await page.evaluate(OVERFLOW_JS)
    if m['sw'] > m['cw'] + 1:
        run.add(tag, f"OVERFLOW scrollWidth {m['sw']} > clientWidth {m['cw']}")


async def shot(page, run, host, name):
    path = os.path.join(OUT, host, f'{name}.png')
    await page.screenshot(path=path)
    run.shots += 1


async def host_pass(browser, run, host, base):
    for vp, chapters in (('d', CHAPTERS), ('m', CHAPTERS)):
        for theme in ('light', 'dark' if vp == 'd' else 'light'):
            if theme == 'dark' and vp == 'm':
                continue
            ctx = await browser.new_context(color_scheme=theme, **VIEWPORTS[vp])
            sets = ''.join(f"localStorage.setItem('{k}','{theme}');" for k in THEME_KEYS)
            await ctx.add_init_script(f"try{{{sets}}}catch(e){{}}")
            page = await ctx.new_page()
            where = {'tag': f'[{host} {vp}-{theme}]'}
            page.on('console', lambda m: run.add(where['tag'], f'CONSOLE-ERROR {m.text}') if m.type == 'error' else None)
            page.on('pageerror', lambda e: run.add(where['tag'], f'PAGEERROR {e}'))

            async def visit(route, label):
                where['tag'] = f'[{host} {vp}-{theme} {label}]'
                await page.goto(base + route)
                await settle(page)
                run.checked += 1
                return where['tag']

            async def figure_check(cid, tag):
                fig = page.locator('figure.fig-card').first
                try:
                    await fig.wait_for(state='visible', timeout=12000)
                except Exception:
                    run.add(tag, 'NO-FIGURE 图卡未渲染')
                    await check_overflow(page, run, tag)
                    return
                await fig.scroll_into_view_if_needed()
                await page.wait_for_timeout(700)
                await check_overflow(page, run, tag)
                res = await fig.evaluate(GEOM_JS)
                for k in run.geom:
                    run.geom[k] += res['stats'][k]
                if res['stats']['lines'] == 0:
                    run.add(tag, 'NO-LINES 图卡里没找到可检查的线段')
                seen = set()
                for it in res['issues']:
                    key = (it['kind'], it['el'], it['target'])
                    if key in seen:
                        continue
                    seen.add(key)
                    run.add(tag, f"{it['kind']} {cid} {it['el']} × {it['target']}（{it['detail']}）")

            for cid in chapters:
                if theme == 'dark' and cid != '5.4':
                    continue
                tag = await visit(f'#/c/{cid}', cid)
                await figure_check(cid, tag)
                if theme == 'light':
                    await shot(page, run, host, f'{vp}-{theme}-{cid}')

            if theme == 'light':
                tag = await visit('#/', 'home')
                await check_overflow(page, run, tag)
                await shot(page, run, host, f'{vp}-home')

                if vp == 'd':
                    tag = await visit('#/c/1.2', 'quiz/deck 1.2')
                    toggle = page.locator('.quiz-toggle').first
                    try:
                        await toggle.wait_for(state='visible', timeout=10000)
                        await toggle.scroll_into_view_if_needed()
                        if await toggle.get_attribute('aria-expanded') != 'true':
                            await toggle.click()
                        await page.wait_for_timeout(600)
                        if await toggle.get_attribute('aria-expanded') != 'true':
                            run.add(tag, 'QUIZ 点击后未展开')
                        await page.locator('.quiz-card').first.scroll_into_view_if_needed()
                        await page.wait_for_timeout(300)
                        await check_overflow(page, run, tag)
                        await shot(page, run, host, 'd-quiz')
                    except Exception as e:
                        run.add(tag, f'QUIZ 自测卡不可用：{e.__class__.__name__}')
                    try:
                        deck = page.locator('section.deck').first
                        await deck.wait_for(state='visible', timeout=10000)
                        await deck.scroll_into_view_if_needed()
                        await page.wait_for_timeout(400)
                        await shot(page, run, host, 'd-deck')
                    except Exception as e:
                        run.add(tag, f'DECK 闪卡不可用：{e.__class__.__name__}')

            await ctx.close()


async def main():
    os.makedirs(OUT, exist_ok=True)
    run = Run()
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--no-proxy-server'])
        for host, base in HOSTS.items():
            await host_pass(browser, run, host, base)
        await browser.close()

    g = run.geom
    stats = (f'{run.checked} 次页面检查 · 线段 {g["lines"]} · 文字 {g["texts"]} · 节点框 {g["boxes"]}'
             f' · 截图 {run.shots} 张 → {os.path.relpath(OUT, ROOT)}/')
    if run.issues:
        print('\n'.join(run.issues))
        print(f'\nLIVE-RICH-QA FAIL：{len(run.issues)} 项 · {stats}')
        sys.exit(1)
    print(f'LIVE-RICH-QA OK · {stats}')


asyncio.run(main())
