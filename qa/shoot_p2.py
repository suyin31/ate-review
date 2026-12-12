#!/usr/bin/env python3
"""Phase 2 过程实拍：复习中心队列与会话（桌面/手机）。用法：python3 qa/shoot_p2.py [tag]"""
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

os.environ["LD_LIBRARY_PATH"] = "/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu"
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shots"
PORT = int(os.environ.get("PREVIEW_PORT", "4194"))
BASE = f"http://127.0.0.1:{PORT}/"
VP = {"desktop": (1440, 900), "mobile": (390, 844)}
DUE = "2026-12-01T00:00:00.000Z"
LAST = "2026-11-21T00:00:00.000Z"


def card(due, reps=3, state=2):
    return {"due": due, "stability": 12.5, "difficulty": 5.1, "elapsed_days": 9, "scheduled_days": 10,
            "reps": reps, "lapses": 0, "state": state, "last_review": LAST, "learning_steps": 0}


SEED = {
    "ate.v3.2.6": json.dumps(card(DUE)),
    "ate.v3.1.1": json.dumps(card(DUE, reps=1)),
    "ate.v3.3.4": json.dumps(card(DUE, reps=2)),
    "ate.v3.4.8": json.dumps(card(DUE, reps=4)),
    "ate.v3.last": "2.6",
    "ate.v4.f.2.6.2.6-c1": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.2.6.2.6-c2": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.2.6.2.6-c3": json.dumps(card(DUE, reps=2)),
    "ate.v4.f.4.8.4.8-c1": json.dumps(card(DUE, reps=2)),
}


def start_preview():
    env = dict(os.environ)
    env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env.get("PATH", "")
    env["VERCEL"] = "1"
    proc = subprocess.Popen(["npx", "vite", "preview", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
                            cwd=str(ROOT), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
            return proc
    raise RuntimeError("preview 未起来")


def main() -> int:
    tag = sys.argv[1] if len(sys.argv) > 1 else "p2"
    OUT.mkdir(exist_ok=True)
    server = start_preview()
    audit = []
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for vp, (w, h) in VP.items():
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=(vp == "mobile"), has_touch=(vp == "mobile"))
                ctx.add_init_script("const seed = " + json.dumps(SEED) +
                                    "; for (const k in seed) { if (localStorage.getItem(k) === null) localStorage.setItem(k, seed[k]); }")
                page = ctx.new_page()
                page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
                page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

                def shot(name):
                    page.screenshot(path=str(OUT / f"{tag}-{name}-{vp}.png"))

                def check(name):
                    m = page.evaluate("() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})")
                    audit.append({"name": f"{name}-{vp}", "sw": m["sw"], "cw": m["cw"], "errors": list(errors)})
                    errors.clear()

                page.goto(BASE + "#/", wait_until="networkidle"); page.wait_for_timeout(1200)
                shot("home"); check("home")
                page.goto(BASE + "#/review", wait_until="networkidle"); page.wait_for_timeout(1500)
                shot("review"); check("review")
                # 进入队列
                page.click("button:has-text('开始今日队列')", timeout=5000)
                page.wait_for_timeout(600)
                shot("queue-front"); check("queue-front")
                # 章卡：显示答案
                if page.query_selector("button:has-text('显示答案')"):
                    page.click("button:has-text('显示答案')")
                else:
                    page.click(".rv-term")
                page.wait_for_timeout(900)
                shot("queue-back"); check("queue-back")
                page.close(); ctx.close()
            browser.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            pass
    print(json.dumps(audit, ensure_ascii=False, indent=1))
    bad = [a for a in audit if a["errors"] or a["sw"] > a["cw"]]
    print("PROBLEMS:", json.dumps(bad, ensure_ascii=False))
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
