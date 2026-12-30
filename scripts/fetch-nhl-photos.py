#!/usr/bin/env python3
"""Fetches the players' photos for a private build: `python3 scripts/fetch-nhl-photos.py <out dir>` (needs Pillow).

<out>/heads/<NHL id>.webp     faces, built into the page with NHL_HEADSHOTS_DIR=<out>/heads
<out>/photos/<n>.json         action photos for Home's stories, bundled by NHL id mod 64; put the folder beside the built page as photos/
"""
import base64, concurrent.futures as cf, io, json, os, sys, urllib.request
from PIL import Image

# Men whose action photo is a stand-in from the league (an empty rink, a crest): their stories draw the sweater instead.
NO_PHOTO = {
    8474102, 8474141, 8474189, 8474568, 8474574, 8474590, 8474593, 8475235, 8475287, 8475314, 8475462, 8475660, 8475683, 8475692, 8475768, 8475799,
    8475848, 8475883, 8476389, 8476399, 8476422, 8476467, 8476874, 8476885, 8476891, 8476925, 8476927, 8476945, 8476979, 8477335, 8477425, 8477426,
    8477444, 8477498, 8477501, 8477903, 8477971, 8478042, 8478047, 8478109, 8478136, 8478147, 8478178, 8478434, 8478446, 8478450, 8478454, 8478458,
    8478470, 8478472, 8478569, 8478854, 8478975, 8479066, 8479346, 8479361, 8479369, 8479520, 8479576, 8479638, 8479639, 8479705, 8479772, 8479973,
    8479976, 8479983, 8480801, 8480813, 8480842, 8480876, 8480891, 8480893, 8480950, 8481030, 8481032, 8481033, 8481035, 8481122, 8481163, 8481523,
    8481524, 8481550, 8481567, 8481577, 8481624, 8481641, 8481708, 8481806, 8482073, 8482076, 8482110, 8482166, 8482171, 8482221, 8482447, 8482459,
    8482518, 8482641, 8482657, 8482667, 8482700, 8482713, 8482720, 8482742, 8482747, 8482768, 8482802, 8482803, 8482953, 8483430, 8483432, 8483436,
    8483460, 8483467, 8483495, 8483532, 8483546, 8483553, 8483679, 8483710, 8483766, 8483787, 8484152, 8484154, 8484406, 8484770, 8484803, 8484958,
    8484987, 8485468, 8485469, 8485594, 8485702, 8486103, 8486161, 8486171
}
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
    if i in NO_PHOTO: return i, None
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
