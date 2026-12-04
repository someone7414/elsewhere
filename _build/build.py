#!/usr/bin/env python3
"""Builds Elsewhere: data files, country pages, toy pages, sitemap.

Run:  python3 _build/build.py
Inputs: _build/raw.json (from fetch.py, refreshed monthly by CI),
        _build/geo/countries-110m.json + countries-50m.json (world-atlas 2.0.2,
        Natural Earth, public domain), _build/geo/iso.csv (ISO 3166 codes).
Folders starting with "_" are not published.
"""
import csv
import html
import json
import math
import os
import re
import shutil
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA_OUT = os.path.join(ROOT, "assets", "data")

CONFIG = {
    "site_url": "https://someone7414.github.io/elsewhere/",
    "site_name": "Elsewhere",
    "bmc_id": "oscarkuo",
    "adsense_client": "",  # e.g. "ca-pub-123..." once approved (needs a custom domain)
    "contact_email": "",
}
BASE = "/elsewhere/"  # path prefix on GitHub Pages
THIS_YEAR = date.today().year

with open(os.path.join(HERE, "raw.json"), encoding="utf-8") as f:
    RAW = json.load(f)

# ---------------------------------------------------------------- indicators
# fmt: how numbers are shown. better: which direction is "good" (None = neutral).
IND = {
    "pop":    dict(label="Population", fmt="big", unit="people", better=None, src="wb", code="SP.POP.TOTL"),
    "area":   dict(label="Area", fmt="int", unit="km²", better=None, src="wb", code="AG.SRF.TOTL.K2"),
    "life":   dict(label="Life expectancy", fmt="d1", unit="years", better="up", src="wb", code="SP.DYN.LE00.IN",
                   desc="Years a newborn is expected to live at current death rates."),
    "gdp":    dict(label="Income per person", fmt="usd", unit="", better="up", src="wb", code="NY.GDP.PCAP.PP.CD",
                   desc="GDP per person, adjusted for local prices (PPP, current international $)."),
    "fert":   dict(label="Children per woman", fmt="d2", unit="", better=None, src="wb", code="SP.DYN.TFRT.IN"),
    "urban":  dict(label="Live in cities", fmt="pct", unit="", better=None, src="wb", code="SP.URB.TOTL.IN.ZS"),
    "net":    dict(label="Use the internet", fmt="pct", unit="", better="up", src="wb", code="IT.NET.USER.ZS"),
    "elec":   dict(label="Have electricity", fmt="pct", unit="", better="up", src="wb", code="EG.ELC.ACCS.ZS"),
    "age0":   dict(label="Children (0–14)", fmt="pct", unit="", better=None, src="wb", code="SP.POP.0014.TO.ZS"),
    "age1":   dict(label="Working age (15–64)", fmt="pct", unit="", better=None, src="wb", code="SP.POP.1564.TO.ZS"),
    "age2":   dict(label="Aged 65 and over", fmt="pct", unit="", better=None, src="wb", code="SP.POP.65UP.TO.ZS"),
    "u5":     dict(label="Child deaths before age 5", fmt="d1", unit="per 1,000 births", better="down", src="wb", code="SH.DYN.MORT"),
    "co2":    dict(label="CO₂ per person", fmt="d1", unit="tonnes a year", better="down", src="wb", code="EN.GHG.CO2.PC.CE.AR5"),
    "forest": dict(label="Forest cover", fmt="pct", unit="of land", better=None, src="wb", code="AG.LND.FRST.ZS"),
    "dens":   dict(label="Population density", fmt="int", unit="people per km²", better=None, src="wb", code="EN.POP.DNST"),
    "health": dict(label="Health spending per person", fmt="usd", unit="a year", better="up", src="wb", code="SH.XPD.CHEX.PC.CD"),
    "unemp":  dict(label="Unemployment", fmt="pct", unit="", better="down", src="wb", code="SL.UEM.TOTL.ZS"),
    "poor":   dict(label="In extreme poverty", fmt="pct", unit="", better="down", src="wb", code="SI.POV.DDAY",
                   desc="Share living on less than $3.00 a day (2021 prices)."),
    "tour":   dict(label="Tourist arrivals", fmt="big", unit="a year", better=None, src="wb", code="ST.INT.ARVL"),
    "phone":  dict(label="Mobile subscriptions", fmt="int", unit="per 100 people", better=None, src="wb", code="IT.CEL.SETS.P2"),
    "happy":  dict(label="Happiness", fmt="d2", unit="out of 10", better="up", src="owid", code="happiness-cantril-ladder",
                   desc="Average answer to: imagine a ladder from 0 (worst possible life) to 10 (best). Which step are you on?"),
    "median": dict(label="Median age", fmt="d1", unit="years", better=None, src="owid", code="median-age"),
}
# indicators on the time machine map, with fixed colour breaks (same for every year)
MAP_IND = {
    "life":  [45, 55, 62, 68, 73, 78, 82],
    "fert":  [1.3, 1.6, 2.1, 3, 4, 5, 6],
    "gdp":   [2000, 5000, 10000, 20000, 35000, 50000, 70000],
    "u5":    [5, 10, 25, 50, 100, 150, 250],
    "net":   [5, 15, 30, 50, 70, 85, 95],
    "urban": [15, 25, 40, 55, 70, 80, 90],
    "median": [18, 21, 25, 30, 35, 40, 45],
    "co2":   [0.5, 1, 2.5, 5, 8, 12, 16],
    "dens":  [10, 25, 50, 100, 200, 400, 1000],
    "happy": [4, 4.5, 5, 5.5, 6, 6.5, 7],
}

NAME_FIX = {
    "KOR": "South Korea", "PRK": "North Korea", "EGY": "Egypt", "IRN": "Iran", "VEN": "Venezuela",
    "YEM": "Yemen", "GMB": "The Gambia", "BHS": "The Bahamas", "FSM": "Micronesia", "COD": "DR Congo",
    "COG": "Republic of the Congo", "LAO": "Laos", "KGZ": "Kyrgyzstan", "SVK": "Slovakia", "TUR": "Türkiye",
    "RUS": "Russia", "HKG": "Hong Kong", "MAC": "Macao", "VNM": "Vietnam", "CIV": "Côte d'Ivoire",
    "CUW": "Curaçao", "STP": "São Tomé and Príncipe", "PSE": "Palestine", "SYR": "Syria",
    "BRN": "Brunei", "MAF": "Saint Martin", "SXM": "Sint Maarten", "VIR": "US Virgin Islands",
    "VGB": "British Virgin Islands", "KNA": "Saint Kitts and Nevis", "LCA": "Saint Lucia",
    "VCT": "Saint Vincent and the Grenadines", "SOM": "Somalia", "PRI": "Puerto Rico", "WLD": "The world", "CZE": "Czechia",
}

# ---------------------------------------------------------------- helpers
def esc(s):
    return html.escape(str(s), quote=True)


def slugify(s):
    s = s.replace("ô", "o").replace("ç", "c").replace("ã", "a").replace("é", "e").replace("ü", "u").replace("í", "i")
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s


def num(v, fmt):
    if v is None:
        return "–"
    if fmt == "big":
        a = abs(v)
        if a >= 1e9:
            return f"{v / 1e9:.2f} billion"
        if a >= 1e6:
            return f"{v / 1e6:.1f} million"
        if a >= 1e3:
            return f"{v:,.0f}"
        return f"{v:.0f}"
    if fmt == "int":
        return f"{v:,.0f}"
    if fmt == "usd":
        return f"${v:,.0f}"
    if fmt == "pct":
        return f"{v:.0f}%" if v >= 10 or v == 0 else f"{v:.1f}%"
    if fmt == "d1":
        return f"{v:.1f}"
    if fmt == "d2":
        return f"{v:.2f}"
    return str(v)


def write(rel, text):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def dump(rel, obj):
    write(rel, json.dumps(obj, ensure_ascii=False, separators=(",", ":")))


# ---------------------------------------------------------------- countries
COUNTRIES = {}
for iso3, c in RAW["countries"].items():
    if iso3 == "WLD":
        continue
    name = NAME_FIX.get(iso3, c["name"])
    COUNTRIES[iso3] = {"n": name, "r": c["region"], "i": c["income"], "cap": c["capital"], "s": slugify(name), "iso2": c["iso2"]}

SERIES = {}
for k, s in RAW["series"].items():
    SERIES[k] = {c: {int(y): v for y, v in ys.items() if int(y) <= THIS_YEAR - 1} for c, ys in s.items()}


def latest(k, c, min_year=2008):
    ys = SERIES.get(k, {}).get(c)
    if not ys:
        return None
    y = max(ys)
    if y < min_year:
        return None
    return [ys[y], y]


LATEST = {k: {} for k in IND}
WORLD = {}
for k in IND:
    for c in COUNTRIES:
        v = latest(k, c, 2005 if k == "poor" else 2008)
        if v:
            LATEST[k][c] = v
    w = latest(k, "WLD", 2005)
    if w:
        WORLD[k] = w
# world population shares by region and by country, for "100 people"
POP = {c: v[0] for c, v in LATEST["pop"].items()}

# drop tiny territories with almost no data
for c in list(COUNTRIES):
    have = sum(1 for k in ("pop", "life", "gdp", "fert", "net", "urban") if c in LATEST[k])
    if have < 3:
        del COUNTRIES[c]
        for k in LATEST:
            LATEST[k].pop(c, None)

# ---------------------------------------------------------------- geometry
A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796
M = math.sqrt(3) / 2


def equal_earth(lon, lat):
    lam, phi = math.radians(lon), math.radians(lat)
    t = math.asin(M * math.sin(phi))
    t2 = t * t
    t6 = t2 * t2 * t2
    x = lam * math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
    y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))
    return x, y


def topo_decode(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(idx):
        out = []
        for i in idx:
            pts = arcs[i] if i >= 0 else arcs[~i][::-1]
            out.extend(pts if not out else pts[1:])
        return out

    feats = []
    for g in topo["objects"]["countries"]["geometries"]:
        if g["type"] == "Polygon":
            polys = [[ring(r) for r in g["arcs"]]]
        elif g["type"] == "MultiPolygon":
            polys = [[ring(r) for r in p] for p in g["arcs"]]
        else:
            continue
        feats.append((g.get("id"), g.get("properties", {}).get("name", ""), polys))
    return feats


ISO_NUM = {}
with open(os.path.join(HERE, "geo", "iso.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        ISO_NUM[row["country-code"]] = row["alpha-3"]
NAME_ISO = {"Kosovo": "XKX", "Taiwan": "TWN", "N. Cyprus": None, "Somaliland": None}


def feat_iso(fid, name):
    if name in NAME_ISO:
        return NAME_ISO[name]
    return ISO_NUM.get(fid)


def ring_area(pts):
    a = 0
    for i in range(len(pts) - 1):
        a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return abs(a) / 2


def path_from(rings, fmt=lambda v: f"{v:.1f}", min_step=0.5):
    out = []
    for r in rings:
        last = None
        seg = []
        for x, y in r:
            if last and abs(x - last[0]) < min_step and abs(y - last[1]) < min_step:
                continue
            seg.append((x, y))
            last = (x, y)
        if len(seg) < 3:
            continue
        d = "M" + fmt(seg[0][0]) + " " + fmt(seg[0][1])
        px, py = seg[0]
        for x, y in seg[1:]:
            d += "l" + fmt(x - px) + " " + fmt(y - py)
            px, py = x, y
        out.append(d + "z")
    return "".join(out).replace(" -", "-")


def build_map():
    with open(os.path.join(HERE, "geo", "countries-110m.json"), encoding="utf-8") as f:
        topo = json.load(f)
    W = 1000
    xmax, _ = equal_earth(180, 0)
    _, ytop = equal_earth(0, 84)
    _, ybot = equal_earth(0, -57)
    s = W / (2 * xmax)
    H = round((ytop - ybot) * s, 1)
    paths = {}
    for fid, name, polys in topo_decode(topo):
        iso = feat_iso(fid, name)
        if name == "Antarctica":
            continue
        rings = []
        for poly in polys:
            for r in poly:
                if any(abs(r[i][0] - r[i - 1][0]) > 180 for i in range(1, len(r))):
                    # ring crosses the antimeridian: keep it on one side, the overflow is clipped by the viewBox
                    east = sum(lo for lo, _ in r) / len(r) > 0
                    r = [(lo + 360 if east and lo < 0 else lo - 360 if not east and lo > 0 else lo, la) for lo, la in r]
                rings.append([((equal_earth(lo, la)[0] + xmax) * s, (ytop - equal_earth(lo, la)[1]) * s) for lo, la in r])
        d = path_from(rings)
        if iso:
            paths[iso] = paths.get(iso, "") + d
        else:
            paths.setdefault("_", "")
            paths["_"] += d
    return {"w": W, "h": H, "p": paths}


def build_shapes():
    with open(os.path.join(HERE, "geo", "countries-50m.json"), encoding="utf-8") as f:
        topo = json.load(f)
    shapes = {}
    for fid, name, polys in topo_decode(topo):
        iso = feat_iso(fid, name)
        if not iso or iso in shapes:
            continue
        outer = [p[0] for p in polys]
        areas = [ring_area(r) for r in outer]
        mi = max(range(len(outer)), key=lambda i: areas[i])
        main = outer[mi]
        mx0 = min(p[0] for p in main); mx1 = max(p[0] for p in main)
        my0 = min(p[1] for p in main); my1 = max(p[1] for p in main)
        w, h = mx1 - mx0, my1 - my0
        pad = min(w, h) * 0.3 + 0.5
        keep = []
        for r, a in zip(outer, areas):
            cx = sum(p[0] for p in r) / len(r)
            cy = sum(p[1] for p in r) / len(r)
            if mx0 - pad <= cx <= mx1 + pad and my0 - pad <= cy <= my1 + pad and a >= areas[mi] * 0.004:
                keep.append(r)
        lat0 = math.radians((my0 + my1) / 2)
        k = math.cos(lat0)
        pts = [[(lo * k, -la) for lo, la in r] for r in keep]
        x0 = min(p[0] for r in pts for p in r); x1 = max(p[0] for r in pts for p in r)
        y0 = min(p[1] for r in pts for p in r); y1 = max(p[1] for r in pts for p in r)
        sc = 100 / max(x1 - x0, y1 - y0, 1e-6)
        ox = (100 - (x1 - x0) * sc) / 2
        oy = (100 - (y1 - y0) * sc) / 2
        rings = [[((x - x0) * sc + ox, (y - y0) * sc + oy) for x, y in r] for r in pts]
        shapes[iso] = path_from(rings, fmt=lambda v: f"{v:.0f}" if abs(v) >= 9.95 else f"{v:.1f}", min_step=1.4)
    return shapes


# ---------------------------------------------------------------- data files
def build_data():
    if os.path.isdir(DATA_OUT):
        shutil.rmtree(DATA_OUT)
    core = {
        "updated": RAW["fetched"],
        "ind": {k: {kk: v for kk, v in m.items() if kk in ("label", "fmt", "unit", "better", "desc")} for k, m in IND.items()},
        "c": COUNTRIES,
        "v": LATEST,
        "w": WORLD,
    }
    # world by region and by country, for the 100 people toy
    reg = {}
    for c, p in POP.items():
        if c in COUNTRIES and COUNTRIES[c]["r"]:
            reg[COUNTRIES[c]["r"]] = reg.get(COUNTRIES[c]["r"], 0) + p
    core["regions"] = reg
    dump("assets/data/core.json", core)
    MAP = build_map()
    SHAPES = build_shapes()
    dump("assets/data/map.json", MAP)
    dump("assets/data/shapes.json", {c: s for c, s in SHAPES.items() if c in COUNTRIES})
    for k, breaks in MAP_IND.items():
        ys = [y for c in SERIES[k] for y in SERIES[k][c]]
        y0, y1 = max(1960, min(ys)), max(ys)
        d = {}
        for c in COUNTRIES:
            s = SERIES[k].get(c)
            if not s:
                continue
            d[c] = [s.get(y) for y in range(y0, y1 + 1)]
        w = SERIES[k].get("WLD", {})
        dump(f"assets/data/series/{k}.json", {"y0": y0, "y1": y1, "breaks": breaks, "d": d,
                                              "w": [w.get(y) for y in range(y0, y1 + 1)]})
    return MAP, SHAPES


# ---------------------------------------------------------------- page shell
NAV = [("swap/", "Life swap"), ("100-people/", "100 people"), ("higher-lower/", "Higher or lower"), ("map/", "Time machine")]

LOGO = ('<svg class="logo" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9.5" fill="none" stroke="currentColor" '
        'stroke-width="1.3"/><path d="M1.5 11h19M11 1.5v19" stroke="currentColor" stroke-width="1.3"/><circle cx="11" cy="11" r="3" fill="var(--you)"/></svg>')


def page(rel, title, desc, body, active="", scripts=(), canonical=None, og_type="website", extra_head=""):
    depth = rel.count("/")
    url = CONFIG["site_url"] + (rel[:-len("index.html")] if rel.endswith("index.html") else rel)
    nav = "".join(f'<a href="{BASE}{href}"{" aria-current=page" if active == href else ""}>{esc(lbl)}</a>' for href, lbl in NAV)
    ads = ""
    if CONFIG["adsense_client"]:
        ads = (f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='
               f'{CONFIG["adsense_client"]}" crossorigin="anonymous"></script>')
    js = "".join(f'<script src="{BASE}assets/{s}?v={RAW["fetched"]}" defer></script>' for s in ("app.js",) + tuple(scripts))
    full_title = title if title.startswith("Elsewhere") else f"{title} · Elsewhere"
    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(full_title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{esc(canonical or url)}">
<meta property="og:type" content="{og_type}">
<meta property="og:title" content="{esc(full_title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{esc(url)}">
<meta property="og:site_name" content="Elsewhere">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0c0f12">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500&family=Barlow+Condensed:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<link rel="icon" href="{BASE}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="{BASE}assets/style.css?v={RAW['fetched']}">
{ads}{extra_head}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="{BASE}">{LOGO}<span>Elsewhere</span></a>
    <nav class="nav" aria-label="Toys">{nav}</nav>
  </div>
</header>
<main id="main" data-base="{BASE}">
{body}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div>
      <a class="brand brand-sm" href="{BASE}">{LOGO}<span>Elsewhere</span></a>
      <p>Play with the world's numbers. Data from the World Bank, the United Nations and Our World in Data, last refreshed {esc(RAW['fetched'])}.</p>
    </div>
    <nav aria-label="More">
      <a href="{BASE}countries/">All countries</a>
      <a href="{BASE}about/">Data and methods</a>
      <a href="{BASE}privacy/">Privacy</a>
    </nav>
  </div>
</footer>
<script data-name="BMC-Widget" data-cfasync="false" src="https://cdnjs.buymeacoffee.com/1.0.0/widget.prod.min.js" data-id="{CONFIG['bmc_id']}" data-description="Support me on Buy me a coffee!" data-message="" data-color="#5F7FFF" data-position="Right" data-x_margin="18" data-y_margin="18"></script>
{js}
</body>
</html>
"""
    write(rel, doc)
    return url


def picker(id_, label, value=""):
    return (f'<button type="button" class="picker" id="{id_}" data-value="{esc(value)}" aria-haspopup="listbox">'
            f'<span class="picker-k">{esc(label)}</span><span class="picker-v">Choose a country</span>'
            f'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>')


# ---------------------------------------------------------------- pages
def shape_svg(shapes, iso, cls="sil"):
    d = shapes.get(iso)
    if not d:
        return ""
    return f'<svg class="{cls}" viewBox="-2 -2 104 104" aria-hidden="true"><path d="{d}"/></svg>'


def static_map_svg(MAP, k="life"):
    breaks = MAP_IND[k]
    out = []
    for iso, d in MAP["p"].items():
        v = LATEST[k].get(iso)
        if v is None:
            cls = "nd"
        else:
            b = sum(1 for t in breaks if v[0] >= t)
            cls = f"q{b}"
        name = COUNTRIES.get(iso, {}).get("n", "")
        title = f"<title>{esc(name)}: {num(v[0], 'd1')} years</title>" if v and name else ""
        out.append(f'<path class="{cls}" d="{d}">{title}</path>')
    return (f'<svg class="worldmap" viewBox="0 0 {MAP["w"]} {MAP["h"]}" role="img" '
            f'aria-label="World map shaded by life expectancy"><defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#161c20"/><line x1="0" y1="0" x2="0" y2="5" stroke="#2a3339" stroke-width="1.4"/></pattern></defs>{"".join(out)}</svg>')


def home(MAP, SHAPES):
    kids = largest_remainder([WORLD[k][0] for k in ("age0", "age1", "age2")])[0]
    city = round(WORLD["urban"][0])
    body = f"""
<section class="hero wrap">
  <div class="hero-copy">
    <h1>Play with the world's numbers</h1>
    <p class="lede">Swap your life with someone born somewhere else. Shrink the planet to 100 people. Bet on which country has more. Every answer comes from open data, and every view has a link you can send.</p>
    <form class="quick" id="quick" action="{BASE}swap/">
      <span>I was born in</span>
      {picker("q-from", "Born in")}
      <span>. Show me life in</span>
      {picker("q-to", "Instead")}
      <button class="btn btn-primary" type="submit">Swap lives</button>
    </form>
  </div>
</section>
<section class="wrap">
  <a class="map-tease" href="{BASE}map/" aria-label="Open the time machine map">
    {static_map_svg(MAP)}
    <span class="map-cap"><strong>Life expectancy today.</strong> Open the time machine to watch it change since 1960.</span>
  </a>
</section>
<section class="wrap toys" aria-label="Toys">
  <a class="toy" href="{BASE}swap/">
    <svg class="toy-art" viewBox="0 0 120 64" aria-hidden="true"><rect x="8" y="14" width="78" height="12" rx="3" class="f-you"/><rect x="8" y="34" width="104" height="12" rx="3" class="f-them"/></svg>
    <h2>Life swap</h2><p>Born somewhere else, how long would you live, what would you earn, how crowded would it be?</p></a>
  <a class="toy" href="{BASE}100-people/">
    <svg class="toy-art" viewBox="0 0 120 64" aria-hidden="true">{''.join(f'<circle cx="{14 + (i % 10) * 10}" cy="{12 + (i // 10) * 10}" r="3.4" class="{"f-you" if i < 26 else "f-ink"}"/>' for i in range(50))}</svg>
    <h2>The world as 100 people</h2><p>{kids} would be children, {city} would live in cities. Sort the crowd and watch it regroup.</p></a>
  <a class="toy" href="{BASE}higher-lower/">
    <svg class="toy-art" viewBox="0 0 120 64" aria-hidden="true"><rect x="10" y="8" width="44" height="48" rx="6" class="f-card"/><rect x="66" y="8" width="44" height="48" rx="6" class="f-card"/><path d="M88 22l-7 8h14z" class="f-you"/><path d="M88 46l-7-8h14z" class="f-them"/></svg>
    <h2>Higher or lower</h2><p>Which has more people, more forest, happier citizens? A new daily round every day.</p></a>
  <a class="toy" href="{BASE}map/">
    <svg class="toy-art" viewBox="0 0 120 64" aria-hidden="true"><path d="M10 48h100" class="s-line"/><circle cx="74" cy="48" r="6" class="f-you"/><path d="M14 36c14-18 30 4 44-8s26-14 50-20" class="s-them"/></svg>
    <h2>Time machine</h2><p>Drag through 60 years and watch the map change colour as the world gets older, richer and online.</p></a>
</section>
<section class="wrap fact" aria-live="polite">
  <p class="fact-k">Today's oddity</p>
  <p class="fact-v" id="fact">Loading a fact…</p>
  <button class="btn btn-quiet" id="fact-next" type="button">Another one</button>
</section>
"""
    page("index.html", "Elsewhere · Play with the world's numbers",
         "Interactive toys built on open world data: swap your life with another country, see the world as 100 people, play higher or lower, and scrub a time machine map from 1960.",
         body, scripts=("home.js",))


def swap_page():
    body = f"""
<section class="wrap tool-head">
  <h1>What if you'd been born somewhere else?</h1>
  <p class="lede">Pick where you were born and anywhere else. The cards are sorted with the biggest differences first.</p>
  <div class="swapbar">
    {picker("from", "Born in")}
    <button class="swap-btn" id="swap-dir" type="button" aria-label="Swap the two countries">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    {picker("to", "Instead")}
    <button class="btn btn-quiet" id="dice" type="button">Surprise me</button>
  </div>
</section>
<section class="wrap">
  <div class="swap-hero" id="swap-hero"></div>
  <div class="cards" id="cards"></div>
  <div class="share-row">
    <button class="btn btn-primary" id="share" type="button">Share this swap</button>
    <button class="btn btn-quiet" id="save" type="button">Save as image</button>
    <span class="toast" id="toast" role="status"></span>
  </div>
</section>
"""
    page("swap/index.html", "Life swap: what if you were born in another country?",
         "Compare your life with someone born in another country: life expectancy, income, children, internet, happiness and more, from World Bank and UN data.",
         body, active="swap/", scripts=("swap.js",))


def hundred_page():
    body = f"""
<section class="wrap tool-head">
  <h1 id="h-title">If the world were 100 people</h1>
  <p class="lede">Each dot is one in a hundred. Pick a way to sort them and watch them regroup. You can fling the dots around, they find their way back.</p>
  <div class="hund-controls">
    {picker("place", "Place", "WLD")}
    <div class="seg" id="by" role="radiogroup" aria-label="Sort people by"></div>
  </div>
</section>
<section class="wrap">
  <div class="stage" id="stage"><svg id="dots" role="img" aria-labelledby="h-title"></svg></div>
  <dl class="tally" id="tally"></dl>
  <p class="note" id="h-note"></p>
  <div class="share-row"><button class="btn btn-primary" id="share" type="button">Share this view</button><span class="toast" id="toast" role="status"></span></div>
</section>
"""
    page("100-people/index.html", "If the world were 100 people",
         "The world, or any country, shrunk to 100 people: how many are children, live in cities, are online, have electricity, live in each region.",
         body, active="100-people/", scripts=("hundred.js",))


def hl_page():
    body = """
<section class="wrap tool-head hl-head">
  <h1>Higher or lower</h1>
  <p class="lede">Does the second country have more or less? Tap a button, press the arrow keys, or drag the card up or down.</p>
  <div class="seg" id="mode" role="radiogroup" aria-label="Game mode">
    <button type="button" role="radio" aria-checked="true" data-v="daily">Daily ten</button>
    <button type="button" role="radio" aria-checked="false" data-v="endless">Endless</button>
  </div>
</section>
<section class="wrap">
  <p class="hl-q" id="q" aria-live="polite"></p>
  <div class="hl-board" id="board"></div>
  <div class="hl-actions" id="actions">
    <button class="btn btn-big" id="hi" type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3.5 7.5L8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Higher</button>
    <button class="btn btn-big" id="lo" type="button"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 8.5L8 13l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Lower</button>
  </div>
  <div class="hl-score" id="score" aria-live="polite"></div>
  <div class="hl-end" id="end" hidden></div>
</section>
"""
    page("higher-lower/index.html", "Higher or lower: the country stats game",
         "Guess whether a country has a higher or lower population, life expectancy, income, forest cover or happiness. A new daily round, plus an endless mode.",
         body, active="higher-lower/", scripts=("hl.js",))


def map_page():
    body = """
<section class="wrap tool-head">
  <h1>Time machine</h1>
  <p class="lede">Drag the year, or press play. Colours use the same scale for every year, so a change in colour is a real change.</p>
  <div class="seg seg-wrap" id="ind" role="radiogroup" aria-label="What to show"></div>
</section>
<section class="wrap">
  <div class="tm">
    <div class="tm-year" aria-live="off"><span id="year">2023</span></div>
    <div class="tm-map" id="tm-map"></div>
    <div class="tm-legend" id="legend"></div>
    <div class="scrub">
      <button class="play" id="play" type="button" aria-label="Play"><svg viewBox="0 0 20 20" aria-hidden="true"><path id="play-icon" d="M6 4l10 6-10 6z" fill="currentColor"/></svg></button>
      <div class="track" id="track" role="slider" tabindex="0" aria-label="Year"><div class="track-fill" id="fill"></div><div class="thumb" id="thumb"></div></div>
    </div>
    <div class="tip" id="tip" hidden></div>
  </div>
  <div class="tm-side">
    <div class="rank"><h2 id="top-h">Highest</h2><ol id="top"></ol></div>
    <div class="rank"><h2 id="bot-h">Lowest</h2><ol id="bot"></ol></div>
    <div class="rank pin" id="pin"><h2>Tap a country</h2><p class="note">Its whole history appears here.</p></div>
  </div>
</section>
"""
    page("map/index.html", "Time machine: world map from 1960 to today",
         "Scrub through 60 years of world data on an animated map: life expectancy, children per woman, income, internet use, child mortality, CO₂ and more.",
         body, active="map/", scripts=("map.js",))


def rank_of(k, iso):
    vals = sorted(((v[0], c) for c, v in LATEST[k].items()), reverse=True)
    for i, (_, c) in enumerate(vals):
        if c == iso:
            return i + 1, len(vals)
    return None, len(vals)


COUNTRY_STATS = ["pop", "life", "gdp", "median", "fert", "happy", "urban", "net", "u5", "co2", "dens", "forest", "health", "elec", "unemp", "tour"]


def country_page(iso, SHAPES):
    c = COUNTRIES[iso]
    name = c["n"]
    tiles = []
    for k in COUNTRY_STATS:
        v = LATEST[k].get(iso)
        if not v:
            continue
        m = IND[k]
        r, tot = rank_of(k, iso)
        w = WORLD.get(k)
        world = f'<span class="t-w">World {num(w[0], m["fmt"])}</span>' if w and k not in ("pop", "area", "tour") else ""
        tiles.append(f'<div class="tile"><dt>{esc(m["label"])}</dt><dd><span class="t-v">{num(v[0], m["fmt"])}</span>'
                     f'<span class="t-u">{esc(m["unit"])}</span></dd><dd class="t-meta">#{r} of {tot} · {v[1]}{" · " if world else ""}{world}</dd></div>')
    # 100 people by age, static
    a = [LATEST[k].get(iso, [None])[0] for k in ("age0", "age1", "age2")]
    hundred = ""
    if all(x is not None for x in a):
        n = largest_remainder(a)
        dots = []
        cls = ["f-you"] * n[0] + ["f-ink"] * n[1] + ["f-them"] * n[2]
        for i, cl in enumerate(cls):
            dots.append(f'<circle cx="{8 + (i % 20) * 14}" cy="{8 + (i // 20) * 14}" r="5" class="{cl}"/>')
        hundred = (f'<section class="wrap c-sec"><h2>If {esc(name)} were 100 people</h2>'
                   f'<svg class="mini-dots" viewBox="0 0 276 66" role="img" aria-label="{n[0]} children, {n[1]} of working age, {n[2]} aged 65 and over">{"".join(dots)}</svg>'
                   f'<p class="legend-row"><span><i class="key" style="background:var(--you)"></i>{n[0]} children (0–14)</span><span><i class="key" style="background:var(--third)"></i>{n[1]} aged 15–64</span><span><i class="key" style="background:var(--them)"></i>{n[2]} aged 65+</span></p>'
                   f'<a class="btn btn-quiet" href="{BASE}100-people/?c={iso.lower()}">Sort them other ways</a></section>')
    # swap suggestions: same region (biggest), plus a few well-known ones
    region = [x for x in COUNTRIES if COUNTRIES[x]["r"] == c["r"] and x != iso and x in POP]
    region.sort(key=lambda x: -POP[x])
    picks = []
    for x in region[:4] + ["USA", "JPN", "DEU", "NGA", "IND", "BRA", "NOR"]:
        if x != iso and x in COUNTRIES and x not in picks:
            picks.append(x)
    picks = picks[:8]
    swaps = "".join(f'<a class="chip" href="{BASE}swap/?from={iso.lower()}&amp;to={x.lower()}">{esc(name)} vs {esc(COUNTRIES[x]["n"])}</a>' for x in picks)
    sil = shape_svg(SHAPES, iso, "sil sil-lg")
    life = LATEST["life"].get(iso)
    gdp = LATEST["gdp"].get(iso)
    bits = []
    if life:
        bits.append(f"a baby born there can expect to live {life[0]:.0f} years")
    if gdp:
        bits.append(f"the average income is {num(gdp[0], 'usd')} a year at local prices")
    lede = f"In {name}, " + " and ".join(bits) + "." if bits else f"Key numbers for {name}."
    desc = f"{name} in numbers: population, life expectancy, income, median age, happiness, internet use and more, ranked against every other country."
    body = f"""
<section class="wrap c-head">
  <div>
    <p class="crumb"><a href="{BASE}countries/">Countries</a> / {esc(c['r'] or '')}</p>
    <h1>{esc(name)} in numbers</h1>
    <p class="lede">{esc(lede)}</p>
    <a class="btn btn-primary" href="{BASE}swap/?to={iso.lower()}">Swap your life with {esc(name)}</a>
  </div>
  {sil}
</section>
<section class="wrap"><dl class="tiles">{''.join(tiles)}</dl></section>
{hundred}
<section class="wrap c-sec"><h2>Compare {esc(name)}</h2><div class="chips">{swaps}</div></section>
<section class="wrap c-sec note">Ranks count every country with data. Sources: World Bank World Development Indicators, UN World Population Prospects and the World Happiness Report via Our World in Data. <a href="{BASE}about/">Details</a>.</section>
"""
    page(f"country/{c['s']}/index.html", f"{name} in numbers", desc, body)


def largest_remainder(vals, total=100):
    s = sum(vals)
    raw = [v * total / s for v in vals]
    base = [int(math.floor(x)) for x in raw]
    rem = total - sum(base)
    order = sorted(range(len(vals)), key=lambda i: -(raw[i] - base[i]))
    for i in order[:rem]:
        base[i] += 1
    return base


def countries_index(SHAPES):
    by = {}
    for iso, c in COUNTRIES.items():
        by.setdefault(c["r"] or "Other", []).append((c["n"], iso))
    secs = []
    for r in sorted(by):
        items = "".join(f'<li><a href="{BASE}country/{COUNTRIES[i]["s"]}/">{shape_svg(SHAPES, i, "sil sil-xs")}<span>{esc(n)}</span></a></li>' for n, i in sorted(by[r]))
        secs.append(f'<section class="c-sec"><h2>{esc(r)}</h2><ul class="clist">{items}</ul></section>')
    body = f"""
<section class="wrap tool-head"><h1>All countries</h1><p class="lede">{len(COUNTRIES)} countries and territories, each with its numbers, ranks and swaps.</p></section>
<div class="wrap">{''.join(secs)}</div>
"""
    page("countries/index.html", "All countries in numbers", "Browse every country's key numbers: population, life expectancy, income, happiness and more.", body)


def about_page():
    rows = "".join(
        f'<tr><td>{esc(m["label"])}</td><td>{"World Bank WDI" if m["src"] == "wb" else "Our World in Data"}</td>'
        f'<td><a href="{"https://data.worldbank.org/indicator/" + m["code"] if m["src"] == "wb" else "https://ourworldindata.org/grapher/" + m["code"]}">{esc(m["code"])}</a></td></tr>'
        for m in IND.values())
    tw = ", ".join(sorted(RAW.get("taiwan_fill", {})))
    body = f"""
<section class="wrap prose">
  <h1>Data and methods</h1>
  <p>Elsewhere turns public statistics into toys. Nothing here is a forecast or an opinion: every number comes from one of the sources below, and the site refreshes them on the 5th of every month. Last refresh: {esc(RAW['fetched'])}.</p>
  <h2>Sources</h2>
  <div class="table-wrap"><table><thead><tr><th>Number</th><th>Source</th><th>Series</th></tr></thead><tbody>{rows}</tbody></table></div>
  <p>Happiness comes from the World Happiness Report (Gallup World Poll) and median age from the UN World Population Prospects, both through <a href="https://ourworldindata.org">Our World in Data</a> (CC BY 4.0). World Bank data is licensed CC BY 4.0. Country outlines are from <a href="https://www.naturalearthdata.com">Natural Earth</a> (public domain).</p>
  <h2>Taiwan</h2>
  <p>The World Bank does not publish figures for Taiwan. For Taiwan we use UN World Population Prospects, Global Carbon Project and World Happiness Report figures through Our World in Data ({esc(tw)}). Income and the other World Bank series have no matching source for Taiwan, so they are shown as missing rather than guessed.</p>
  <h2>How the toys count</h2>
  <ul>
    <li><strong>Latest value.</strong> Each country uses its most recent year with data, as long as it is 2008 or later (2005 for extreme poverty). The year is shown next to the number.</li>
    <li><strong>100 people.</strong> Shares are rounded to whole people with the largest-remainder method, so they always add up to exactly 100.</li>
    <li><strong>Life swap ratios.</strong> "2.3× more" compares the two latest values directly. Income is GDP per person at purchasing power parity, which adjusts for local prices, but it is an average and not what a typical person takes home.</li>
    <li><strong>Higher or lower.</strong> Pairs closer than 3% are skipped, since the sources are not that precise. The daily round is the same for everyone on the same UTC date.</li>
    <li><strong>Time machine.</strong> Colour breaks are fixed per indicator across all years. Grey hatching means no data for that country and year.</li>
  </ul>
</section>
"""
    page("about/index.html", "Data and methods", "Where Elsewhere's numbers come from and how the toys calculate them.", body)


def privacy_page():
    contact = f' or by email at {esc(CONFIG["contact_email"])}' if CONFIG["contact_email"] else ""
    ads = ("<p>This site may show ads from Google AdSense. Google and its partners may use cookies to show ads based on your visits to this and other sites. You can turn off personalised ads at <a href=\"https://adssettings.google.com\">adssettings.google.com</a>.</p>"
           if CONFIG["adsense_client"] else "<p>The site does not show ads at the moment. If that changes, this page will say which ad network is used and how to opt out.</p>")
    body = f"""
<section class="wrap prose">
  <h1>Privacy</h1>
  <p>Last updated {date.today().isoformat()}.</p>
  <h2>What stays on your device</h2>
  <p>Your country choices, game scores and streaks are kept in your browser's local storage so the toys remember them. They are never sent to us. Clearing your browser data removes them.</p>
  <h2>Hosting</h2>
  <p>The site is hosted on GitHub Pages. GitHub may log your IP address for security, as described in the <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub Privacy Statement</a>.</p>
  <h2>Fonts</h2>
  <p>Text is set in Barlow and JetBrains Mono, loaded from Google Fonts, which receives your IP address when the fonts load. See the <a href="https://developers.google.com/fonts/faq/privacy">Google Fonts privacy FAQ</a>.</p>
  <h2>Buy Me a Coffee</h2>
  <p>The support button loads a widget from Buy Me a Coffee, which receives your IP address and browser details when it loads. If you choose to support the site, the payment is handled by Buy Me a Coffee under its own privacy policy.</p>
  <h2>Ads</h2>
  {ads}
  <h2>Contact</h2>
  <p>Questions about this policy can be sent through the GitHub repository's issue tracker{contact}.</p>
</section>
"""
    page("privacy/index.html", "Privacy", "Privacy policy for Elsewhere.", body)


def sitemap(urls):
    today = date.today().isoformat()
    items = "".join(f"<url><loc>{esc(u)}</loc><lastmod>{today}</lastmod></url>" for u in urls)
    write("sitemap.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{items}</urlset>\n')
    write("robots.txt", f"User-agent: *\nAllow: /\nSitemap: {CONFIG['site_url']}sitemap.xml\n")


def main():
    MAP, SHAPES = build_data()
    home(MAP, SHAPES)
    swap_page()
    hundred_page()
    hl_page()
    map_page()
    about_page()
    privacy_page()
    countries_index(SHAPES)
    for iso in COUNTRIES:
        country_page(iso, SHAPES)
    s = CONFIG["site_url"]
    urls = [s, s + "swap/", s + "100-people/", s + "higher-lower/", s + "map/", s + "countries/", s + "about/", s + "privacy/"]
    urls += [f"{s}country/{COUNTRIES[i]['s']}/" for i in COUNTRIES]
    sitemap(urls)
    print(f"built {len(COUNTRIES)} countries, {len(urls)} urls")


if __name__ == "__main__":
    main()
