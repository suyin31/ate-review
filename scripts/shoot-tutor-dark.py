import asyncio, os, subprocess, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4205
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
            ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
            page = await ctx.new_page()
            await page.goto(BASE + '#/c/2.6')
            await page.evaluate("""() => localStorage.setItem('ate.v4.tutor', JSON.stringify({endpoint:'http://127.0.0.1:9/v1', model:'gpt-4o-mini', key:'sk-test'}))""")
            await page.reload()
            await page.wait_for_timeout(600)
            await page.get_by_role('button', name='AI 助教').click()
            await page.wait_for_timeout(400)
            await page.fill('.tutor-compose textarea', '这一章的 Kelvin 连接为什么要四根线？')
            await page.get_by_role('button', name='发送').click()
            await page.wait_for_timeout(1800)
            await page.screenshot(path=OUT + '/20-tutor-chat-desktop.png')
            await page.keyboard.press('Escape')
            await page.wait_for_timeout(300)
            # dark mode home + lab + chapter
            await page.goto(BASE + '#/labs/i2c')
            await page.wait_for_timeout(500)
            await page.get_by_role('button', name='切换到暗色模式').click()
            await page.wait_for_timeout(600)
            await page.screenshot(path=OUT + '/21-dark-lab-i2c.png')
            await page.goto(BASE + '#/c/3.4')
            await page.wait_for_timeout(900)
            await page.screenshot(path=OUT + '/22-dark-chapter-3.4.png')
            await page.goto(BASE + '#/')
            await page.wait_for_timeout(600)
            await page.screenshot(path=OUT + '/23-dark-home.png')
            await b.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), 15)
        except Exception:
            server.terminate()

asyncio.run(main())
