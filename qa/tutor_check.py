#!/usr/bin/env python3
"""助教链路自检：起 preview → 打开 2.1 章助教 → 问一句 → 记录 /rag/ 请求与首屏答案。"""
import json
import os
import re
import signal
import subprocess
import time
from pathlib import Path

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PORT = 4197
BASE = f"http://127.0.0.1:{PORT}/"

env = dict(os.environ)
env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env.get("PATH", "")
env["VERCEL"] = "1"
srv = subprocess.Popen(["npx", "vite", "preview", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
                       cwd=str(ROOT), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
try:
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
            break
    reqs, out = [], {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg.on("request", lambda r: reqs.append(r.url.split("/")[-1]) if "/rag/" in r.url else None)
        pg.goto(BASE + "#/c/2.1", wait_until="networkidle")
        pg.wait_for_timeout(1500)
        print("DEBUG title:", pg.title())
        print("DEBUG body:", pg.evaluate("()=>document.body.innerText.slice(0,150).replace(/\\n/g,' | ')"))
        print("DEBUG html len:", len(pg.content()))
        pg.get_by_role("button", name=re.compile("AI 助教")).click(timeout=8000)
        pg.wait_for_timeout(900)
        box = pg.locator("textarea").first
        box.click(); box.fill("LDO 压差怎么测")
        box.press("Enter")
        pg.wait_for_timeout(3500)
        panel = pg.evaluate("() => { const d = document.querySelector('.drawer, aside[role=dialog], [role=dialog]'); return d ? d.innerText : document.body.innerText.slice(0, 1200) }")
        pg.screenshot(path=str(ROOT / "shots" / "tutor-answer-desktop.png"))
        out = {"rag": reqs, "answer": panel[:900]}
        b.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))
finally:
    try:
        os.killpg(os.getpgid(srv.pid), signal.SIGTERM)
    except Exception:
        pass
