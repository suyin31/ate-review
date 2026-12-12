#!/usr/bin/env python3
"""首次使用（空存储）的空态验证：首页、复习中心、错题本、错题本筛选空态。"""
import json
import os
import signal
import subprocess
import time

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = "/workspace/work/ate-v5-proto"
OUT = ROOT + "/shots"
BASE = "http://127.0.0.1:4200/"

env = dict(os.environ)
env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env["PATH"]
env["VERCEL"] = "1"
proc = subprocess.Popen(["npx", "vite", "preview", "--port", "4200", "--strictPort", "--host", "127.0.0.1"],
                        cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
for _ in range(60):
    time.sleep(0.5)
    if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
        break

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for vp, (w, h) in {"desktop": (1440, 900), "mobile": (390, 844)}.items():
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                      is_mobile=(vp == "mobile"), has_touch=(vp == "mobile"))
            page = ctx.new_page()
            errors = []
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            out = {}
            page.goto(BASE + "#/", wait_until="networkidle"); page.wait_for_timeout(900)
            out["home"] = page.inner_text(".home-today").replace("\n", " | ")
            page.screenshot(path=f"{OUT}/v5-home-first-{vp}.png")
            page.goto(BASE + "#/review", wait_until="networkidle")
            page.wait_for_selector("[data-review-queue]"); page.wait_for_timeout(700)
            out["review"] = page.inner_text("[data-review-queue]").replace("\n", " | ")
            page.screenshot(path=f"{OUT}/v5-review-first-{vp}.png")
            page.goto(BASE + "#/mistakes", wait_until="networkidle")
            page.wait_for_selector("[data-mistake-empty]"); page.wait_for_timeout(600)
            out["mistakes"] = page.inner_text("[data-mistake-empty]").replace("\n", " | ")
            page.screenshot(path=f"{OUT}/v5-mistakes-first-{vp}.png")
            out["overflow"] = page.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            out["errors"] = errors
            print(json.dumps({vp: out}, ensure_ascii=False))
            ctx.close()
        browser.close()
finally:
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        pass
