#!/usr/bin/env python3
"""
QA visual para Queue v2.
- Screenshots en 720p / 1080p / 4K
- Verificacion de prefers-reduced-motion
- Verificacion de avatar fallback (videos bloqueados)
"""
import os
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = os.path.join(os.path.dirname(__file__), "..", "screenshots", "queue-v2-qa")
os.makedirs(OUT, exist_ok=True)


def screenshot(page, url, filename, viewport=None):
    if viewport:
        page.set_viewport_size(viewport)
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(2500)
    path = os.path.join(OUT, filename)
    page.screenshot(path=path, full_page=False)
    print(f"✓ {path}")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # --- Resoluciones estandar ---
        for w, h, label in [(1280, 720, "720p"), (1920, 1080, "1080p"), (3840, 2160, "4k")]:
            page = browser.new_page(viewport={"width": w, "height": h})
            screenshot(page, f"{BASE}/turns/queue-v2", f"idle_{label}.png")
            page.close()

        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        screenshot(page, f"{BASE}/queue-v2-demo?state=calling", "calling_1080p.png")
        screenshot(page, f"{BASE}/queue-v2-demo?state=paused", "paused_1080p.png")
        page.close()

        # --- Reduced motion: las animaciones CSS deben estar desactivadas ---
        ctx = browser.new_context(
            viewport={"width": 1920, "height": 1080},
            reduced_motion="reduce",
        )
        page = ctx.new_page()
        screenshot(page, f"{BASE}/turns/queue-v2", "idle_reduced_motion.png")
        # Sanity check: pregunta al DOM si las animaciones estan desactivadas
        anim = page.evaluate(
            """() => {
              const el = document.querySelector('[class*="tipImage"]') || document.querySelector('img');
              if (!el) return null;
              const style = window.getComputedStyle(el);
              return { animationName: style.animationName, animationDuration: style.animationDuration };
            }"""
        )
        print("Reduced motion check:", anim)
        ctx.close()

        # --- Avatar fallback: bloquear videos de la enfermera ---
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080})
        page = ctx.new_page()
        page.route("**/queue-v2/nurse/*.mp4", lambda route: route.abort("failed"))
        screenshot(page, f"{BASE}/queue-v2-demo?state=calling", "calling_avatar_fallback.png")
        ctx.close()

        browser.close()
        print("QA completo.")


if __name__ == "__main__":
    main()
