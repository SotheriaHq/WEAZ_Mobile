"""Local scan fixture. Requires test-only Pillow and zxing-cpp (not app dependencies)."""
from pathlib import Path
import json
import subprocess
from PIL import Image, ImageDraw, ImageFont
import zxingcpp

root = Path(__file__).resolve().parents[1]
fixtures = json.loads(subprocess.check_output(
    ["node", "scripts/test-profile-qr-artwork.cjs", "--fixtures"], cwd=root
))
passed = 0
for fixture in fixtures:
    value, artwork, size = fixture["value"], fixture["artwork"], fixture["size"]
    modules, scale = artwork["modules"], 12
    qr = Image.new("RGB", ((modules + 8) * scale,) * 2, "white")
    draw = ImageDraw.Draw(qr)
    for row, cells in enumerate(fixture["rendered"]):
        for col, dark in enumerate(cells):
            if dark:
                draw.rectangle(((col + 4) * scale, (row + 4) * scale,
                                (col + 5) * scale - 1, (row + 5) * scale - 1),
                               fill="#6d28d9")
    center = artwork["center"]
    variants = [qr.copy()]
    if center:
        x, y = (center["left"] + 4) * scale, (center["top"] + 4) * scale
        width, height = center["width"] * scale, center["height"] * scale
        label = Image.new("RGB", (width, height), "white")
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", max(1, round(center["fontSize"] * scale)))
        ImageDraw.Draw(label).text((width / 2, height / 2), center["text"],
                                   font=font, fill="#6d28d9", anchor="mm")
        crop = round(scale * .25)
        variants[0].paste(label.crop((crop, crop, width - crop, height - crop)),
                          (x + crop, y + crop))
        # A fully dark exclusion is also required to decode, not just the label.
        stress = qr.copy()
        ImageDraw.Draw(stress).rectangle((x, y, x + width - 1, y + height - 1),
                                         fill="#6d28d9")
        variants.append(stress)
    for variant in variants:
        for outer in ("#ffffff", "#141416"):
            frame = Image.new("RGB", (size + 48, size + 48), outer)
            frame.paste(variant.resize((size, size), Image.Resampling.LANCZOS), (24, 24))
            decoded = zxingcpp.read_barcode(frame, formats=zxingcpp.BarcodeFormat.QRCode)
            assert decoded and decoded.text == value, (value, size, center, outer, decoded)
            passed += 1
print(f"PASS: {passed} rendered QR scans, both themes, exact payload and guarded center stress.")
