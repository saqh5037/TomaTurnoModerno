#!/usr/bin/env python3
"""
Demo visual de Queue v2 con Playwright.
Graba un video corto recorriendo idle -> calling -> paused y toma screenshots.
"""
import os
import subprocess
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = os.path.join(os.path.dirname(__file__), "..", "screenshots", "queue-v2-playwright")
os.makedirs(OUT, exist_ok=True)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(
            viewport={"width": 1920, "height": 1080},
            record_video_dir=OUT,
            record_video_size={"width": 1920, "height": 1080},
        )
        page = ctx.new_page()

        # 1. Idle real
        page.goto(f"{BASE}/turns/queue-v2", wait_until="networkidle")
        page.wait_for_timeout(3500)
        page.screenshot(path=os.path.join(OUT, "01_idle.png"))

        # 2. Calling overlay
        page.goto(f"{BASE}/queue-v2-demo?state=calling", wait_until="networkidle")
        page.wait_for_timeout(4500)
        page.screenshot(path=os.path.join(OUT, "02_calling.png"))

        # 3. Paused banner
        page.goto(f"{BASE}/queue-v2-demo?state=paused", wait_until="networkidle")
        page.wait_for_timeout(3500)
        page.screenshot(path=os.path.join(OUT, "03_paused.png"))

        ctx.close()
        browser.close()

    # Convertir webm a mp4 para compatibilidad
    webm_files = [f for f in os.listdir(OUT) if f.endswith(".webm")]
    if webm_files:
        src = os.path.join(OUT, webm_files[0])
        dst = os.path.join(OUT, "queue-v2-demo.mp4")
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", src,
                "-c:v", "libx264", "-preset", "fast", "-crf", "23",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                dst,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        os.remove(src)
        print(f"✓ Video: {dst}")

    print("Demo completo.")


if __name__ == "__main__":
    main()
