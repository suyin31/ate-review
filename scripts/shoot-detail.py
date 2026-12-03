import asyncio, os, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4206
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
OUT = '/workspace/projects/ate-review-v4/shots/v4-complete'
os.environ['LD_LIBRARY_PATH'] = '/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu'


def start_preview():
    env = dict(os.environ)
    env['PATH'] = '/workspace/toolchain/node-v22.20.0-linux-x64/bin:' + env.get('PATH', '')
    p = subprocess.Popen(['npm', 'run', 'preview', '--', '--port', str(PORT), '--strictPort', '--host', '127.0.0.1'],
                         cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(['curl', '-sf', BASE], stdout=subprocess.DEVNULL).returncode == 0:
            return p
    raise RuntimeError('preview not up')


async def main():
    server = start_preview()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            page = await b.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
            # 2.6: scroll to the table with data_log
            await page.goto(BASE + '#/c/2.6')
            await page.wait_for_timeout(700)
            el = await page.query_selector('.table-code')
            if el:
                await el.scroll_into_view_if_needed()
                await page.wait_for_timeout(300)
                await page.screenshot(path=OUT + '/18-table-code-desktop.png')
            # 2.11 lab at end
            await page.goto(BASE + '#/c/2.11')
            await page.wait_for_timeout(700)
            lab = await page.query_selector('.ch-lab')
            if lab:
                await lab.scroll_into_view_if_needed()
                await page.wait_for_timeout(600)
                await page.screenshot(path=OUT + '/19-chapter-lab-embedded.png')
            # mobile
            m = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
            await m.goto(BASE + '#/c/2.6')
            await m.wait_for_timeout(700)
            el = await m.query_selector('.table-code')
            if el:
                await el.scroll_into_view_if_needed()
                await m.wait_for_timeout(300)
                await m.screenshot(path=OUT + '/18-table-code-mobile.png')
            await m.goto(BASE + '#/c/2.11')
            await m.wait_for_timeout(700)
            lab = await m.query_selector('.ch-lab')
            if lab:
                await lab.scroll_into_view_if_needed()
                await m.wait_for_timeout(500)
                await m.screenshot(path=OUT + '/19-chapter-lab-embedded-mobile.png')
            await b.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), 15)
        except Exception:
            server.terminate()

asyncio.run(main())
