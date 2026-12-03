import asyncio, sys, os, subprocess, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4199
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
OUT = '/workspace/projects/ate-review-v4/shots/v4-complete'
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
    # (name, hash route, action)
    ('01-home-desktop', '#/', None),
    ('02-chapters-desktop', '#/chapters', None),
    ('03-labs-desktop', '#/labs', None),
    ('04-lab-n1', '#/labs/n1', None),
    ('05-lab-vi', '#/labs/vi', None),
    ('06-lab-ldo', '#/labs/ldo', None),
    ('07-lab-cbit', '#/labs/cbit', None),
    ('08-lab-i2c', '#/labs/i2c', None),
    ('09-lab-onewire', '#/labs/onewire', None),
    ('10-lab-kelvin', '#/labs/kelvin', None),
    ('11-lab-pushpull', '#/labs/pushpull', None),
    ('12-chapter-2.6', '#/c/2.6', None),
    ('13-chapter-2.11-lab', '#/c/2.11', None),
    ('14-chapter-3.2-lab', '#/c/3.2', None),
    ('15-chapter-1.3-lab', '#/c/1.3', None),
]

async def main():
    server = start_preview()
    try:
        await shoot()
    finally:
        server.terminate()


async def shoot():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors = []
        # desktop
        ctx = await browser.new_context(viewport={'width':1440,'height':900}, device_scale_factor=2)
        page = await ctx.new_page()
        page.on('console', lambda m: errors.append('CONSOLE '+m.type+': '+m.text) if m.type=='error' else None)
        page.on('pageerror', lambda e: errors.append('PAGEERROR: '+str(e)))
        for name, route, _ in SHOTS:
            await page.goto(BASE+route)
            await page.wait_for_timeout(700)
            await page.screenshot(path=f'{OUT}/{name}.png')
            # full page for the long ones
            if name in ('02-chapters-desktop','04-lab-n1'):
                await page.screenshot(path=f'{OUT}/{name}-full.png', full_page=True)
        # tutor panel
        await page.goto(BASE+'#/c/2.6')
        await page.wait_for_timeout(500)
        await page.get_by_role('button', name='AI 助教').click()
        await page.wait_for_timeout(500)
        await page.screenshot(path=f'{OUT}/16-tutor-desktop.png')
        await page.keyboard.press('Escape')

        # overflow check: document scrollWidth vs clientWidth
        report = []
        for name, route, _ in SHOTS:
            await page.goto(BASE+route)
            await page.wait_for_timeout(500)
            m = await page.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, body: document.body.scrollWidth})")
            if m['sw'] > m['cw']+1:
                report.append((name, m))
        await ctx.close()

        # mobile
        ctx2 = await browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        p2 = await ctx2.new_page()
        p2.on('pageerror', lambda e: errors.append('MOBILE PAGEERROR: '+str(e)))
        for name, route, _ in SHOTS:
            mname = 'm-' + name
            await p2.goto(BASE+route)
            await p2.wait_for_timeout(700)
            await p2.screenshot(path=f'{OUT}/{mname}.png')
        await p2.goto(BASE+'#/c/2.6')
        await p2.wait_for_timeout(500)
        await p2.get_by_role('button', name='助教').click()
        await p2.wait_for_timeout(500)
        await p2.screenshot(path=f'{OUT}/17-tutor-mobile.png')
        await p2.keyboard.press('Escape')
        mreport = []
        for name, route, _ in SHOTS:
            await p2.goto(BASE+route)
            await p2.wait_for_timeout(500)
            m = await p2.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
            if m['sw'] > m['cw']+1:
                mreport.append((name, m))
        await ctx2.close()
        await browser.close()
        print('DESKTOP OVERFLOW:', report)
        print('MOBILE OVERFLOW:', mreport)
        print('ERRORS:', errors[:20])

asyncio.run(main())
