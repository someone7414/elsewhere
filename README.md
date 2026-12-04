# Elsewhere

Play with the world's numbers: https://someone7414.github.io/elsewhere/

- **Life swap**: what changes if you'd been born in another country
- **100 people**: the world, or any country, as 100 dots you can sort and fling
- **Higher or lower**: a daily ten and an endless streak
- **Time machine**: a world map you scrub from 1960 to today
- A page per country with its numbers and ranks

## How it works

- `_build/fetch.py` pulls World Bank and Our World in Data series into `_build/raw.json`.
  `.github/workflows/refresh.yml` runs it on the 5th of every month and redeploys.
- `_build/build.py` turns `raw.json` and the Natural Earth outlines in `_build/geo/`
  into every page plus `assets/data/*.json`. Pages CI runs it on each push; generated files are not committed.
- `assets/` holds the hand-written CSS and JavaScript. No framework, no build step beyond Python.

Run locally: `python3 _build/build.py`, then serve the folder's parent so the site sits at `/elsewhere/`.

Data: World Bank WDI (CC BY 4.0), UN WPP, World Happiness Report and Global Carbon Project via Our World in Data (CC BY 4.0), Natural Earth (public domain).
