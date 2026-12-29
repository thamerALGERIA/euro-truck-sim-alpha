"""
Compose high-resolution PBR textures by blending crisp European road markings,
concrete joints, Atlas Cargo curtain-sider livery, rear doors, tire tread, and
road signs directly onto real Poly Haven CC0 1K textures!
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random

TEX = Path('/home/antigravity/thamerALGERIA/euro-truck-sim-alpha/assets/textures')
TEX.mkdir(parents=True, exist_ok=True)

def font(size, bold=True):
    candidates = [
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()

# 1. Highway Asphalt (Poly Haven real asphalt_albedo + crisp weathered Euro lane markings)
asph = Image.open(TEX / 'asphalt_albedo.jpg').convert('RGB').resize((1024, 1024))
# Darken asphalt slightly for rich realistic European highway tarmac
from PIL import ImageEnhance
asph = ImageEnhance.Brightness(asph).enhance(0.72)
asph = ImageEnhance.Contrast(asph).enhance(1.18)

# Subtle tire track wear darkening down both lane centers
wear = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
wd = ImageDraw.Draw(wear)
for lx in [190, 340, 684, 834]:
    wd.rectangle([lx - 26, 0, lx + 26, 1024], fill=(10, 12, 16, 48))
wear = wear.filter(ImageFilter.GaussianBlur(14))
asph = Image.alpha_composite(asph.convert('RGBA'), wear)

# Crisp white shoulders, double amber center, dashed lane lines
md = ImageDraw.Draw(asph)
md.rectangle([0, 0, 74, 1024], fill=(130, 134, 138, 65))
md.rectangle([950, 0, 1024, 1024], fill=(130, 134, 138, 65))
md.rectangle([76, 0, 96, 1024], fill=(232, 236, 240, 235))
md.rectangle([928, 0, 948, 1024], fill=(232, 236, 240, 235))
md.rectangle([494, 0, 506, 1024], fill=(238, 178, 22, 240))
md.rectangle([518, 0, 530, 1024], fill=(238, 178, 22, 240))
for y in range(48, 1024, 256):
    md.rectangle([286, y, 302, y + 128], fill=(230, 234, 238, 220))
    md.rectangle([722, y, 738, y + 128], fill=(230, 234, 238, 220))
asph.convert('RGB').save(TEX / 'highway_albedo.jpg', quality=92)

# 2. Depot Concrete Slab Grid (Poly Haven real concrete_albedo + subtle weathered expansion joints)
conc = Image.open(TEX / 'concrete_albedo.jpg').convert('RGBA').resize((1024, 1024))
cd = ImageDraw.Draw(conc)
for p in [0, 512]:
    cd.line([(p, 0), (p, 1024)], fill=(58, 60, 62, 165), width=6)
    cd.line([(0, p), (1024, p)], fill=(58, 60, 62, 165), width=6)
    cd.line([(p + 5, 0), (p + 5, 1024)], fill=(200, 200, 198, 55), width=2)
# Subtle oil stains
rng = random.Random(42)
stain = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
sd = ImageDraw.Draw(stain)
for _ in range(10):
    sx, sy, sr = rng.randint(80, 944), rng.randint(80, 944), rng.randint(25, 75)
    sd.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(32, 30, 28, 30))
stain = stain.filter(ImageFilter.GaussianBlur(18))
conc = Image.alpha_composite(conc, stain)
conc.convert('RGB').save(TEX / 'depot_concrete_albedo.jpg', quality=92)

# 3. Atlas Cargo Trailer Side Livery (2048x512 crisp ribbed curtain-sider!)
W, H = 2048, 512
liv = Image.new('RGBA', (W, H), (235, 239, 244, 255))
ld = ImageDraw.Draw(liv)
# Vertical gradient shading + realistic curtain straps/ribs
for y in range(H):
    t = y / H
    v = int(244 - t * 28)
    ld.line([(0, y), (W, y)], fill=(v - 2, v, v + 4, 255))
for x in range(0, W, 64):
    ld.rectangle([x, 0, x + 5, H], fill=(160, 168, 178, 85))
    ld.rectangle([x + 6, 0, x + 9, H], fill=(255, 255, 255, 95))
    # Curtain buckle strap near bottom
    ld.rectangle([x + 12, H - 58, x + 28, H - 14], fill=(42, 48, 58, 220))
    ld.rectangle([x + 16, H - 40, x + 24, H - 22], fill=(200, 206, 214, 255))

# Diagonal corporate slate & amber European stripe
ld.polygon([(0, 355), (1440, 355), (1630, 0), (2048, 0), (2048, 512), (0, 512)], fill=(20, 36, 56, 255))
ld.polygon([(0, 336), (1425, 336), (1615, 0), (1665, 0), (1465, 360), (0, 360)], fill=(245, 158, 11, 255))
# Subtle grime bottom skirt
grime = Image.new('RGBA', (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(grime)
for y in range(H - 90, H):
    a = int(((y - (H - 90)) / 90) ** 1.8 * 70)
    gd.line([(0, y), (W, y)], fill=(28, 25, 20, a))
liv = Image.alpha_composite(liv, grime)
ld = ImageDraw.Draw(liv)

# Typography
ld.text((120, 96), 'ATLAS', fill=(18, 36, 56, 255), font=font(168))
ld.text((124, 254), 'CARGO LOGISTICS', fill=(235, 148, 8, 255), font=font(76))
ld.text((124, 405), 'EU-500  ·  13.6m MEGA  ·  40T GVW  ·  ALGERIA — EUROPE EXPRESS', fill=(214, 222, 232, 255), font=font(32, False))

# ECE R104 yellow reflective contour tape
for x in range(44, W - 44, 128):
    ld.rectangle([x, 474, x + 92, 492], fill=(252, 204, 28, 255))
liv.convert('RGB').save(TEX / 'trailer_side_albedo.jpg', quality=92)

# 4. Trailer Rear Barn Doors (1024x1024)
rd = Image.new('RGB', (1024, 1024), (226, 232, 238))
dd = ImageDraw.Draw(rd)
dd.rectangle([14, 14, 1010, 1010], outline=(100, 112, 126), width=26)
dd.line([(512, 24), (512, 1000)], fill=(58, 66, 76), width=12)
# Steel locking bars + latches
for bx in [210, 420, 604, 814]:
    dd.rectangle([bx - 12, 40, bx + 12, 984], fill=(140, 150, 162), outline=(60, 68, 78), width=3)
    dd.rectangle([bx - 22, 560, bx + 22, 625], fill=(70, 78, 88))
# Red/amber chevron safety plates
for x0 in [58, 608]:
    dd.rectangle([x0, 845, x0 + 358, 945], fill=(208, 36, 36))
    for k in range(0, 358, 76):
        dd.polygon([(x0 + k, 945), (x0 + k + 38, 845), (x0 + k + 68, 845), (x0 + k + 30, 945)], fill=(250, 204, 21))
# Speed limit decals 80 / 90
for cx, lbl in [(245, '80'), (780, '90')]:
    dd.ellipse([cx - 82, 620, cx + 82, 784], fill=(250, 250, 250), outline=(210, 32, 32), width=16)
    dd.text((cx, 702), lbl, fill=(18, 22, 28), font=font(78), anchor='mm')
dd.text((512, 265), 'ATLAS', fill=(18, 36, 56), font=font(120), anchor='mm')
dd.rectangle([300, 340, 724, 356], fill=(245, 158, 11))
dd.text((512, 415), 'CARGO LOGISTICS', fill=(55, 68, 86), font=font(54), anchor='mm')
rd.save(TEX / 'trailer_rear_albedo.jpg', quality=92)

# 5. Realistic Heavy Tire Tread Albedo & Normal/Bump
tw, th = 512, 512
tread = Image.new('RGB', (tw, th), (24, 26, 30))
td = ImageDraw.Draw(tread)
for gx in [78, 168, 256, 344, 434]:
    td.rectangle([gx - 12, 0, gx + 12, th], fill=(8, 9, 11))
for gy in range(0, th, 42):
    td.line([(0, gy), (128, gy + 16), (256, gy), (384, gy + 16), (512, gy)], fill=(10, 11, 13), width=8)
tread.save(TEX / 'tire_tread.jpg', quality=90)

# 6. License Plate (EU style)
lp = Image.new('RGB', (512, 128), (246, 248, 250))
lpd = ImageDraw.Draw(lp)
lpd.rectangle([0, 0, 68, 128], fill=(24, 72, 185))
lpd.ellipse([18, 26, 50, 58], outline=(252, 210, 38), width=4)
lpd.text((34, 92), 'EU', fill=(255, 255, 255), font=font(28), anchor='mm')
lpd.text((290, 66), 'DZ 408-EU', fill=(15, 23, 42), font=font(68), anchor='mm')
lpd.rectangle([4, 4, 508, 124], outline=(30, 41, 59), width=6)
lp.save(TEX / 'plate_eu.jpg', quality=92)

# 7. Road Sign Gantries
def make_sign(filename, title, subtitle, bg):
    sg = Image.new('RGB', (1024, 320), bg)
    sd = ImageDraw.Draw(sg)
    sd.rectangle([14, 14, 1010, 306], outline=(250, 252, 255), width=16)
    sd.text((512, 118), title, fill=(255, 255, 255), font=font(96), anchor='mm')
    sd.text((512, 224), subtitle, fill=(253, 224, 71), font=font(54), anchor='mm')
    sg.save(TEX / filename, quality=92)

make_sign('sign_highway.jpg', 'HIGHWAY LOOP', '← DEPOT   ·   HILL GRADE 9.5% →', (24, 74, 168))
make_sign('sign_bumps.jpg', 'SUSPENSION TEST', 'BUMPS  ·  MOGULS  ·  20 KM/H', (198, 102, 10))
make_sign('sign_hill.jpg', 'GRADE 9.5% AHEAD', 'LOW GEAR  ·  USE RETARDER', (175, 28, 28))
make_sign('sign_slalom.jpg', 'HANDLING SKID PAD', 'SLALOM  ·  JACKKNIFE TEST', (6, 118, 82))

print('Generated all composite PBR textures successfully!')
