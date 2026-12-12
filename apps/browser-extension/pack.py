#!/usr/bin/env python3
"""Package the extension as a zip that Chrome/Edge can load after extraction."""
import os
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "dist", "opencode-arabic-companion-extension.zip")
FILES = ["manifest.json", "popup.html", "popup.css", "popup.js", "lib.js", "README.md"]

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as archive:
    for name in FILES:
        archive.write(os.path.join(ROOT, name), name)
print(OUT)
