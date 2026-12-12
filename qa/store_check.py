#!/usr/bin/env python3
"""存储迁移与错题存储的快速自检：预置 ate.v3.* / ate.v4.* 旧键，验证复制到 ate.v5.* 且旧键保留。"""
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
PORT = int(os.environ.get("PREVIEW_PORT", "4193"))
BASE = f"http://127.0.0.1:{PORT}/"

DUE_PAST = "2026-12-01T00:00:00.000Z"
LAST = "2026-11-21T00:00:00.000Z"
FUTURE = "2027-06-01T00:00:00.000Z"


def card(due, reps=3, state=2):
    return {"due": due, "stability": 12.5, "difficulty": 5.1, "elapsed_days": 9, "scheduled_days": 10,
            "reps": reps, "lapses": 0, "state": state, "last_review": LAST, "learning_steps": 0}


SEED = {
    "ate.v3.2.6": json.dumps(card(DUE_PAST)),
    "ate.v3.1.1": json.dumps(card(DUE_PAST, reps=1, state=2)),
    "ate.v3.last": "2.6",
    "ate.v3.9.9": json.dumps(card(DUE_PAST)),  # 不存在的章：应跳过
    "ate.v4.quiz.2.6": json.dumps({"date": "2026-12-11", "correct": 4, "total": 5, "rating": "good"}),
    "ate.v4.f.2.6.2.6-c1": json.dumps(card(DUE_PAST, reps=2)),
    "ate.v4.f.2.6.2.6-c2": json.dumps(card(FUTURE, reps=2)),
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
    server = start_preview()
    out = {}
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            seed_js = "() => { const seed = " + json.dumps(SEED) + "; for (const k in seed) localStorage.setItem(k, seed[k]); }"
            ctx.add_init_script(seed_js.replace("() =>", "() =>") + ";")
            # add_init_script 需要直接执行的脚本体
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            ctx.add_init_script("const seed = " + json.dumps(SEED) + "; for (const k in seed) { if (localStorage.getItem(k) === null) localStorage.setItem(k, seed[k]); }")
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.goto(BASE + "#/", wait_until="networkidle")
            page.wait_for_timeout(1200)
            keys = page.evaluate("() => Object.keys(localStorage).sort()")
            out["keys"] = keys
            body = page.inner_text("body")
            out["home_snippet"] = body[:400]
            out["home_counts"] = page.evaluate("""() => ({
              due: document.querySelector('.home-today h2')?.textContent,
              sub: document.querySelector('.home-today p')?.textContent,
            })""")
            out["migration"] = page.evaluate("() => localStorage.getItem('ate.v5.meta.migration')")
            out["legacy_kept"] = {k: page.evaluate("k => localStorage.getItem(k)", k) is not None for k in SEED}
            # 章节页读章末自测结果（应来自迁移）
            page.goto(BASE + "#/c/2.6", wait_until="networkidle")
            page.wait_for_timeout(1500)
            out["quiz_today_text"] = page.evaluate("() => [...document.querySelectorAll('.quiz-today')].map(e => e.textContent)")
            out["errors"] = errors
            browser.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            pass
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
