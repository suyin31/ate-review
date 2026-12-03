import asyncio, os, subprocess, time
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


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        errors = []
        ctx = await browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errors.append('DESKTOP PAGEERROR: ' + str(e)))
        page.on('console', lambda m: errors.append('DESKTOP CONSOLE ' + m.type + ': ' + m.text) if m.type == 'error' else None)
        for name, route in (('11-lab-kelvin-inline', '#/c/1.4'), ('12-lab-pushpull-inline', '#/c/3.4'), ('13-lab-ldo-inline', '#/c/2.8')):
            await page.goto(BASE + route)
            await page.wait_for_timeout(1600)
            el = page.locator('.lab-embed').first
            await el.scroll_into_view_if_needed()
            await page.wait_for_timeout(1500)
            await el.screenshot(path=f'{OUT}/d-{name}.png')
            info = await page.evaluate("() => { const e=document.querySelector('.lab-embed'); const f=e&&e.querySelector('iframe'); return {html: e? e.innerHTML.length:0, iframe: !!f, iframeSrc: f?f.getAttribute('src'):null}; }")
            print(name, info)
        await ctx.close()

        ctx2 = await browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        p2 = await ctx2.new_page()
        p2.on('pageerror', lambda e: errors.append('MOBILE PAGEERROR: ' + str(e)))
        for name, route in (('14-lab-kelvin-inline', '#/c/1.4'), ('15-lab-pushpull-inline', '#/c/3.4')):
            await p2.goto(BASE + route)
            await p2.wait_for_timeout(1600)
            el = p2.locator('.lab-embed').first
            await el.scroll_into_view_if_needed()
            await p2.wait_for_timeout(1500)
            await el.screenshot(path=f'{OUT}/m-{name}.png')
        await ctx2.close()
        await browser.close()
        print('ERRORS:', errors[:10] if errors else 'none')


async def main():
    s = start_preview()
    try:
        await run()
    finally:
        s.terminate()

asyncio.run(main())
