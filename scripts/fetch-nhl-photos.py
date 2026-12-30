#!/usr/bin/env python3
"""Fetches the players' photos for a private build: `python3 scripts/fetch-nhl-photos.py <out dir>` (needs Pillow).

<out>/heads/<NHL id>.webp     faces, built into the page with NHL_HEADSHOTS_DIR=<out>/heads
<out>/photos/<n>.json         action photos for Home's stories, bundled by NHL id mod 64; put the folder beside the built page as photos/
"""
import base64, concurrent.futures as cf, io, json, os, sys, urllib.request
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ids = set()
def walk(o):
    if isinstance(o, dict):
        if isinstance(o.get('nhlId'), int) and o['nhlId'] > 0: ids.add(o['nhlId'])
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)

def image(url):
    try:
        r = urllib.request.Request(url, headers={'User-Agent': 'hockey-sim-asset-fetch/1.0'})
        return Image.open(io.BytesIO(urllib.request.urlopen(r, timeout=30).read()))
    except Exception: return None

def one(i):
    head = image(f'https://assets.nhle.com/mugs/nhl/latest/{i}.png')
    if head is not None:
        head = head.convert('RGBA'); head.thumbnail((112, 112)); head.save(f'{out}/heads/{i}.webp', 'WEBP', quality=72, method=6)
    shot = image(f'https://assets.nhle.com/mugs/actionshots/1296x729/{i}.jpg')
    if shot is None or shot.width < 600: return i, None
    b = io.BytesIO(); shot.convert('RGB').resize((880, 495), Image.LANCZOS).save(b, 'WEBP', quality=58, method=5)
    return i, base64.b64encode(b.getvalue()).decode()

out = sys.argv[1]
for d in ('heads', 'photos'): os.makedirs(f'{out}/{d}', exist_ok=True)
walk(json.load(open(f'{ROOT}/packages/data/league.json')))
with cf.ThreadPoolExecutor(12) as ex: got = [(i, p) for i, p in ex.map(one, sorted(ids)) if p]
for n in range(64):
    json.dump({str(i): p for i, p in got if i % 64 == n}, open(f'{out}/photos/{n}.json', 'w'), indent=0)
print(len(ids), 'players,', len(got), 'action photos')
