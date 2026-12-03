import asyncio, os, subprocess, sys, time
from playwright.async_api import async_playwright

ROOT = '/workspace/projects/ate-review-v4'
PORT = 4200
BASE = f'http://127.0.0.1:{PORT}/ate-review/'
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
    ids = sys.argv[1:] or ['1.3', '1.4', '2.7', '2.8', '2.11', '3.2', '3.3', '3.4']
    server = start_preview()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            page = await b.new_page(viewport={'width': 1440, 'height': 900})
            for cid in ids:
                await page.goto(BASE + '#/c/' + cid)
                await page.wait_for_timeout(700)
                info = await page.evaluate("""() => {
                  const emb = document.querySelector('.lab-embed')
                  const trailing = document.querySelector('.ch-lab')
                  return {
                    embed: emb ? (emb.firstElementChild ? emb.firstElementChild.className : 'live') : null,
                    trailing: trailing ? trailing.querySelector('h2')?.textContent : null,
                    tables: document.querySelectorAll('.data-table').length,
                    strips: document.querySelectorAll('.table-code').length,
                    items: document.querySelectorAll('.table-code-item').length,
                    refs: document.querySelectorAll('.tc-ref').length,
                    wrapCode: document.querySelectorAll('td code.ic-wrap').length,
                  }
                }""")
                print(cid, info)
            await b.close()
    finally:
        server.terminate()

asyncio.run(main())
