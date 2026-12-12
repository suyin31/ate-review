#!/usr/bin/env python3
"""ATE v5 原型实拍与自检：起本地 preview → 逐页截图 → 记录 console 报错与横向溢出 → 关掉 preview。
用法：python3 qa/shoot.py <tag> [route ...]      route 形如 '#/' 或 '#/c/3.4'
"""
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
SHOTS = ROOT / "shots"
PORT = int(os.environ.get("PREVIEW_PORT", "4180"))
BASE = f"http://127.0.0.1:{PORT}/"
VIEWPORTS = {"desktop": (1440, 900), "mobile": (390, 844)}


def start_preview():
    env = dict(os.environ)
    env["PATH"] = "/workspace/toolchain/node-v22.20.0-linux-x64/bin:" + env.get("PATH", "")
    env["VERCEL"] = "1"  # 与 VERCEL=1 构建出的 base="/" 对齐
    proc = subprocess.Popen(
        ["npx", "vite", "preview", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
        cwd=str(ROOT), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(80):
        time.sleep(0.5)
        if subprocess.run(["curl", "-sf", "-o", "/dev/null", BASE]).returncode == 0:
            return proc
    raise RuntimeError("preview 未起来")


def main() -> int:
    tag = sys.argv[1] if len(sys.argv) > 1 else "check"
    routes = sys.argv[2:] or ["#/", "#/c/3.4", "#/c/5.5"]
    SHOTS.mkdir(exist_ok=True)
    server = start_preview()
    report = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for vp, (w, h) in VIEWPORTS.items():
                ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                          is_mobile=(vp == "mobile"), has_touch=(vp == "mobile"))
                for route in routes:
                    page = ctx.new_page()
                    errors = []
                    page.on("console", lambda m, e=errors: e.append(f"{m.type}: {m.text}") if m.type == "error" else None)
                    page.on("pageerror", lambda exc, e=errors: e.append(f"pageerror: {exc}"))
                    page.goto(BASE + route.lstrip("/"), wait_until="networkidle")
                    page.wait_for_timeout(1400)
                    m = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight })")
                    slug = route.strip("#/").replace("/", "-") or "home"
                    name = f"{tag}-{slug}-{vp}.png"
                    page.screenshot(path=str(SHOTS / name), full_page=(vp == "desktop"))
                    report.append({"route": route, "viewport": vp, "shot": str(SHOTS / name),
                                   "scrollWidth": m["sw"], "clientWidth": m["cw"], "height": m["sh"], "errors": errors})
                    page.close()
                ctx.close()
            browser.close()
    finally:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGTERM)
        except Exception:
            pass
    print(json.dumps(report, ensure_ascii=False, indent=1))
    bad = [r for r in report if r["errors"] or r["scrollWidth"] > r["clientWidth"]]
    print(f"\nOK {len(report) - len(bad)}/{len(report)}; problems: {[(b['route'], b['viewport']) for b in bad]}")
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
