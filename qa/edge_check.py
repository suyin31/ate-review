#!/usr/bin/env python3
"""边界验证：复习队列「跳过」换卡不计分；限时测倒计时归零自动交卷。"""
import json
import os
import signal
import subprocess
import time

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = "/workspace/work/ate-v5-proto"
BASE = "http://127.0.0.1:4199/"


def card(due, reps=2):
    return json.dumps({"due": due, "stability": 9, "difficulty": 5, "elapsed_days": 9, "scheduled_days": 10,
                       "reps": reps, "lapses": 0, "state": 2, "last_review": "2026-11-21T00:00:00.000Z",
                       "learning_steps": 0})


SEED = {"ate.v3.2.6": card("2026-12-01T00:00:00.000Z"), "ate.v3.1.1": card("2026-12-01T00:00:00.000Z")}

env = dict(os.environ)
env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env["PATH"]
env["VERCEL"] = "1"
proc = subprocess.Popen(["npx", "vite", "preview", "--port", "4199", "--strictPort", "--host", "127.0.0.1"],
                        cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
for _ in range(60):
    time.sleep(0.5)
    if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
        break

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_init_script("const s=" + json.dumps(SEED) +
                            "; for (const k in s) if (localStorage.getItem(k)===null) localStorage.setItem(k,s[k]);")
        page = ctx.new_page()
        page.clock.install()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        page.goto(BASE + "#/review", wait_until="networkidle")
        page.wait_for_selector("[data-review-queue]")
        page.click("button:has-text('开始今日队列')")
        page.wait_for_selector("[data-review-session]")
        first = page.get_attribute("[data-review-session] article", "data-chapter-id")
        page.click("button:has-text('跳过')")
        page.wait_for_timeout(700)
        second = page.get_attribute("[data-review-session] article", "data-chapter-id")
        progress = page.inner_text("[data-review-session] .rv-progress span")
        print(json.dumps({"skip": {"first": first, "second": second, "progress": progress}}, ensure_ascii=False))
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)

        page.goto(BASE + "#/review?tab=quiz", wait_until="networkidle")
        page.wait_for_selector("[data-quiz-setup]")
        page.click("[data-quiz-setup] .rv-modes label:has-text('限时测')")
        page.wait_for_timeout(300)
        page.click("button:has-text('开始小测')")
        page.wait_for_selector("[role=timer]")
        page.wait_for_timeout(600)
        shown = page.inner_text("[role=timer]")
        page.clock.fast_forward(320_000)
        page.wait_for_timeout(1500)
        auto = page.evaluate("() => !!document.querySelector('[data-quiz-result]')")
        text = page.inner_text("[data-quiz-result]")[:40] if auto else ""
        print(json.dumps({"timed": {"timer": shown, "autoSubmitted": auto, "text": text, "errors": errors}},
                         ensure_ascii=False))
        browser.close()
finally:
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        pass
