#!/usr/bin/env python3
"""Marka simgelerini tek kaynaktan üretir (yuvarlatılmış kapsül + marka yeşili).

Kullanım:  python3 tools/make-icons.py
Üretilenler:
  icons/icon-512.png, icons/icon-192.png           → PWA / web (tam yeşil zemin, saydamlık yok)
  store/assets/icon-512.png                         → Play mağaza simgesi (32-bit PNG, alfa yok)
  android/app/src/main/res/mipmap-*/ic_launcher.png → eski tip Android simgesi
  android/app/src/main/res/mipmap-*/ic_launcher_round.png → yuvarlak simge
  android/app/src/main/res/mipmap-*/ic_launcher_foreground.png → adaptive icon ön planı (saydam)
ImageMagick (`convert`) gerekir.
"""
import os
import subprocess

GREEN = "#176B52"
WHITE = "#FFFFFF"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def generate(size, scale, out, background="green", round_mask=False):
    """Yuvarlatılmış kapsül (ilaç) simgesi çizer."""
    out = os.path.join(ROOT, out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    width = size * scale
    height = width * 0.42
    x1, y1 = (size - width) / 2, (size - height) / 2
    x2, y2 = x1 + width, y1 + height
    radius = height / 2
    base = [f"xc:{GREEN}" if background == "green" else "xc:none"]
    capsule = (f"fill {WHITE} roundrectangle {x1:.2f},{y1:.2f} {x2:.2f},{y2:.2f} "
               f"{radius:.2f},{radius:.2f}")
    divider = (f"fill {GREEN} rectangle {size / 2 - width * 0.022:.2f},{y1 + height * 0.10:.2f} "
               f"{size / 2 + width * 0.022:.2f},{y2 - height * 0.10:.2f}")
    args = ["convert", "-size", f"{size}x{size}"] + base + ["-draw", capsule, "-draw", divider]
    if round_mask:
        args += ["(", "-size", f"{size}x{size}", "xc:none", "-fill", "white",
                 "-draw", f"circle {size / 2},{size / 2} {size / 2},0", ")",
                 "-alpha", "off", "-compose", "CopyOpacity", "-composite"]
    # Play simgesi/grafikleri saydamlık kabul etmez: alfa kanalı olmayan PNG üret
    if background == "green" and not round_mask:
        args += ["-type", "TrueColor", "-define", "png:color-type=2"]
    args += ["-depth", "8", out]
    subprocess.run(args, check=True)


def main():
    # Web / PWA ve mağaza simgesi: tam yeşil zemin (siyah köşe yok, alfa yok)
    generate(512, 0.64, "icons/icon-512.png")
    generate(192, 0.64, "icons/icon-192.png")
    generate(512, 0.64, "store/assets/icon-512.png")

    # Android eski tip (legacy) + yuvarlak simgeler
    legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for density, size in legacy.items():
        folder = f"android/app/src/main/res/mipmap-{density}"
        generate(size, 0.62, f"{folder}/ic_launcher.png")
        generate(size, 0.50, f"{folder}/ic_launcher_round.png", round_mask=True)

    # Adaptive icon ön planı: saydam zemin, güvenli alanda beyaz kapsül
    foreground = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    for density, size in foreground.items():
        generate(size, 0.54, f"android/app/src/main/res/mipmap-{density}/ic_launcher_foreground.png",
                 background="none")
    print("Simgeler üretildi.")


if __name__ == "__main__":
    main()
