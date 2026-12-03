import asyncio, sys, os, subprocess, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4199
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
OUT = '/workspace/projects/ate-review-v4/shots/v4-polished'
os.makedirs(OUT, exist_ok=True)
os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu' + (':' + os.environ['LD_LIBRARY_PATH'] if os.environ.get('LD_LIBRARY_PATH') else '')


def start_preview():
    env = dict(os.environ)
    env['PATH'] = '/workspace/toolchain/node-v22.20.0-linux-x64/bin:' + env.get('PATH', '')
    p = subprocess.Popen(['npm', 'run', 'preview', '--', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
                         cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(['curl', '-sf', BASE], stdout=subprocess.DEVNULL).returncode == 0:
            return p
    raise RuntimeError('preview not up')

SHOTS = [
    ('01-home', '#/', None),
    ('02-chapters', '#/chapters', None),
    ('03-c-2.6', '#/c/2.6', None),
    ('04-c-5.6', '#/c/5.6', None),
    ('05-c-1.4-lab', '#/c/1.4', None),
    ('06-c-3.4-pushpull', '#/c/3.4', None),
]

async def shoot():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors = []
        overflow = []

        # --- desktop 1440x900 @2x
        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        page = await ctx.new_page()
        page.on('console', lambda m: errors.append('DESKTOP CONSOLE ' + m.type + ': ' + m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append('DESKTOP PAGEERROR: ' + str(e)))
        for name, route, _ in SHOTS:
            await page.goto(BASE + route)
            await page.wait_for_timeout(900)
            await page.screenshot(path=f'{OUT}/d-{name}.png')
            m = await page.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
            if m['sw'] > m['cw'] + 1:
                overflow.append(('desktop', name, m))
        # 长页整页图
        for name, route in (('02-chapters', '#/chapters'), ('05-c-1.4-lab', '#/c/1.4')):
            await page.goto(BASE + route)
            await page.wait_for_timeout(900)
            await page.screenshot(path=f'{OUT}/d-{name}-full.png', full_page=True)
        await ctx.close()

        # --- mobile 390x844 @3x
        ctx2 = await browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        p2 = await ctx2.new_page()
        p2.on('console', lambda m: errors.append('MOBILE CONSOLE ' + m.type + ': ' + m.text) if m.type == 'error' else None)
        p2.on('pageerror', lambda e: errors.append('MOBILE PAGEERROR: ' + str(e)))
        for name, route, _ in SHOTS:
            await p2.goto(BASE + route)
            await p2.wait_for_timeout(900)
            await p2.screenshot(path=f'{OUT}/m-{name}.png')
            m = await p2.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
            if m['sw'] > m['cw'] + 1:
                overflow.append(('mobile', name, m))
        # 手机学习页往下滚一屏：看正文分段与列表实际观感
        for name, route, y in (('07-c-2.6-scroll', '#/c/2.6', 900), ('08-c-5.6-scroll', '#/c/5.6', 900),
                               ('09-c-1.4-scroll', '#/c/1.4', 1200), ('10-c-3.4-scroll', '#/c/3.4', 1200)):
            await p2.goto(BASE + route)
            await p2.wait_for_timeout(900)
            await p2.evaluate(f"window.scrollTo(0,{y})")
            await p2.wait_for_timeout(400)
            await p2.screenshot(path=f'{OUT}/m-{name}.png')
        # 手机 /chapters 整页
        await p2.goto(BASE + '#/chapters')
        await p2.wait_for_timeout(900)
        await p2.screenshot(path=f'{OUT}/m-02-chapters-full.png', full_page=True)
        await ctx2.close()
        await browser.close()
        print('OVERFLOW:', overflow)
        print('ERRORS:', errors[:20] if errors else 'none')

async def main():
    server = start_preview()
    try:
        await shoot()
    finally:
        server.terminate()

asyncio.run(main())
