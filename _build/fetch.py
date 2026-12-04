"""Fetch open data for Elsewhere into _build/raw.json.

Sources: World Bank WDI API and Our World in Data grapher CSVs (UN WPP, World
Happiness Report, Global Carbon Project). If a source fails, the previous
values for that series are kept, so one bad month never blanks the site.
Run monthly by .github/workflows/refresh.yml. Standard library only.
"""
import csv, io, json, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {"User-Agent": "elsewhere-data-refresh/1.0"}

WB = {
    "pop": "SP.POP.TOTL",
    "area": "AG.SRF.TOTL.K2",
    "life": "SP.DYN.LE00.IN",
    "gdp": "NY.GDP.PCAP.PP.CD",
    "fert": "SP.DYN.TFRT.IN",
    "urban": "SP.URB.TOTL.IN.ZS",
    "net": "IT.NET.USER.ZS",
    "elec": "EG.ELC.ACCS.ZS",
    "age0": "SP.POP.0014.TO.ZS",
    "age1": "SP.POP.1564.TO.ZS",
    "age2": "SP.POP.65UP.TO.ZS",
    "u5": "SH.DYN.MORT",
    "co2": "EN.GHG.CO2.PC.CE.AR5",
    "forest": "AG.LND.FRST.ZS",
    "dens": "EN.POP.DNST",
    "health": "SH.XPD.CHEX.PC.CD",
    "unemp": "SL.UEM.TOTL.ZS",
    "poor": "SI.POV.DDAY",
    "tour": "ST.INT.ARVL",
    "phone": "IT.CEL.SETS.P2",
}
# Our World in Data grapher slugs (whole series, every country incl. Taiwan)
OWID = {
    "happy": "happiness-cantril-ladder",
    "median": "median-age",
}
# Used only to fill Taiwan, which the World Bank does not publish
OWID_TW = {
    "pop": "population",
    "life": "life-expectancy",
    "fert": "children-born-per-woman",
    "co2": "co2-emissions-per-capita",
    "u5": "child-mortality",
}


def get(url, tries=3):
    for i in range(tries):
        try:
            t = time.time()
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                body = r.read()
            print(f"  {time.time() - t:5.1f}s {len(body):>9} {url[:110]}", flush=True)
            return body
        except Exception as e:  # noqa
            print(f"  retry {i + 1}: {e} {url[:110]}", flush=True)
            if i == tries - 1:
                raise
            time.sleep(3 * (i + 1))


def rnd(v):
    if v is None:
        return None
    if v == 0:
        return 0
    a = abs(v)
    if a >= 1000:
        return round(v)
    if a >= 10:
        return round(v, 1)
    return round(v, 2 if a >= 1 else 3)


def wb_countries():
    data = json.loads(get("https://api.worldbank.org/v2/country?format=json&per_page=400"))[1]
    out = {}
    for c in data:
        agg = c["region"]["id"] == "NA"
        if agg and c["id"] != "WLD":
            continue
        out[c["id"]] = {
            "name": c["name"], "iso2": c["iso2Code"],
            "region": c["region"]["value"].strip() if not agg else "",
            "income": c["incomeLevel"]["value"].strip() if not agg else "",
            "capital": c["capitalCity"],
        }
    return out


def wb_series(code):
    url = f"https://api.worldbank.org/v2/country/all/indicator/{code}?format=json&per_page=20000&date=1960:2030"
    js = json.loads(get(url))
    pages = js[0]["pages"]
    rows = js[1] or []
    for p in range(2, pages + 1):
        rows += json.loads(get(url + f"&page={p}"))[1] or []
    out = {}
    for r in rows:
        if r["value"] is None:
            continue
        out.setdefault(r["countryiso3code"], {})[int(r["date"])] = rnd(r["value"])
    return out


def owid_series(slug):
    txt = get(f"https://ourworldindata.org/grapher/{slug}.csv?v=1&csvType=full&useColumnShortNames=false").decode("utf-8")
    rd = csv.reader(io.StringIO(txt))
    head = next(rd)
    out = {}
    for row in rd:
        code = row[1]
        if not code or code.startswith("OWID_") and code != "OWID_WRL":
            continue
        if code == "OWID_WRL":
            code = "WLD"
        try:
            out.setdefault(code, {})[int(row[2])] = rnd(float(row[3]))
        except (ValueError, IndexError):
            pass
    return out


def safe(fn, key):
    try:
        return fn(key)
    except Exception as e:  # noqa
        print(f"FAILED {key}: {e}", file=sys.stderr, flush=True)
        return None


def main(path):
    try:
        with open(path) as f:
            prev = json.load(f)
    except (OSError, ValueError):
        prev = {"series": {}, "countries": {}}
    try:
        countries = wb_countries()
    except Exception as e:  # noqa
        print("FAILED country list:", e, file=sys.stderr)
        countries = {k: v for k, v in prev["countries"].items() if k != "TWN"}
    countries["TWN"] = {"name": "Taiwan", "iso2": "TW", "region": "East Asia & Pacific",
                        "income": "High income", "capital": "Taipei"}
    with ThreadPoolExecutor(4) as ex:
        wb = dict(zip(WB, ex.map(lambda k: safe(wb_series, WB[k]), WB)))
        ow = dict(zip(OWID, ex.map(lambda k: safe(owid_series, OWID[k]), OWID)))
        owtw = dict(zip(OWID_TW, ex.map(lambda k: safe(owid_series, OWID_TW[k]), OWID_TW)))
    series, stale = {}, []
    for k, v in {**wb, **ow}.items():
        if v is None:
            stale.append(k)
            v = {c: {int(y): x for y, x in ys.items()} for c, ys in prev["series"].get(k, {}).items()}
        series[k] = v
    filled = {}
    for k, s in owtw.items():
        if s and "TWN" in s and "TWN" not in series[k]:
            scale = 10 if k == "u5" else 1  # OWID child mortality is a percentage, WB is per 1,000
            series[k]["TWN"] = {y: rnd(v * scale) for y, v in s["TWN"].items() if 1960 <= y <= 2030}
            filled[k] = OWID_TW[k]
        elif not s and "TWN" in prev["series"].get(k, {}):
            series[k]["TWN"] = prev["series"][k]["TWN"]
            filled[k] = OWID_TW[k]
    # Taiwan land area (Ministry of the Interior); density derived from it
    series["area"]["TWN"] = {2023: 36197}
    if "TWN" in series["pop"]:
        series["dens"]["TWN"] = {int(y): rnd(p / 36197) for y, p in series["pop"]["TWN"].items()}
    keep = set(countries)
    for k in series:
        series[k] = {c: v for c, v in series[k].items() if c in keep}
    if len(series.get("pop", {})) < 150:
        sys.exit("population series looks broken, not writing")
    raw = {"fetched": time.strftime("%Y-%m-%d", time.gmtime()), "countries": countries,
           "series": series, "taiwan_fill": filled, "stale": stale}
    with open(path, "w") as f:
        json.dump(raw, f, separators=(",", ":"))
    print("ok", len(countries), "stale:", stale, {k: len(v) for k, v in series.items()})


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "_build/raw.json")
