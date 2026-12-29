"""Preserve the committed ice-silver swept-W app icons during CI packaging.

The shipped desktop icons (desktop/build/icon.png, icon.ico, tray*.png) and
app favicon (app/public/favicon.png) are committed directly. Keep them intact
instead of overwriting them with the legacy artwork in assets/wavr-logo.jpg.b64,
and sync extension/public/icon/*.png from desktop/build/icon.png so every surface
uses the same W mark.
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REQUIRED = [
    "desktop/build/icon.png",
    "desktop/build/icon.ico",
    "desktop/build/tray.png",
    "desktop/build/tray@2x.png",
    "desktop/build/tray@3x.png",
    "app/public/favicon.png",
]


def main():
    missing = [rel for rel in REQUIRED if not os.path.isfile(os.path.join(ROOT, rel))]
    if missing:
        print(f"Missing committed icons: {', '.join(missing)}", file=sys.stderr)
        sys.exit(1)

    icon_path = os.path.join(ROOT, "desktop/build/icon.png")
    ext = os.path.join(ROOT, "extension/public/icon")
    os.makedirs(ext, exist_ok=True)
    with Image.open(icon_path).convert("RGBA") as src:
        for size in (16, 32, 48, 96, 128):
            src.resize((size, size), Image.LANCZOS).save(os.path.join(ext, f"{size}.png"))

    print("Kept committed swept-W icons", os.path.getsize(os.path.join(ROOT, "desktop/build/icon.ico")))


if __name__ == "__main__":
    main()
