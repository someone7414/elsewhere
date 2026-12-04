/* Time machine: a choropleth you scrub from 1960 to the latest year. */
(function () {
  "use strict";
  const { load, fmt, Spring, loop, setQuery, q, reduce } = EW;
  const $ = (id) => document.getElementById(id);
  const IND = [
    ["life", "Life expectancy"], ["fert", "Children per woman"], ["u5", "Child deaths"], ["gdp", "Income"],
    ["net", "Online"], ["urban", "In cities"], ["median", "Median age"], ["co2", "CO₂ per person"],
    ["dens", "Density"], ["happy", "Happiness"],
  ];
  let core, map, series, key, year, pinned = null, playing = false, paths = {};

  function bucket(v, br) { let b = 0; for (const t of br) if (v >= t) b++; return b; }
  function val(iso, y) {
    const a = series.d[iso];
    if (!a) return null;
    const i = y - series.y0;
    return a[i] == null ? null : a[i];
  }
  // latest value at or before y, within 5 years, so sparse series still read as a map
  function near(iso, y) {
    for (let k = 0; k <= 5; k++) { const v = val(iso, y - k); if (v != null) return [v, y - k]; }
    return null;
  }
  function f(v) { return fmt(v, core.ind[key].fmt); }
  function unit() { const m = core.ind[key]; return m.fmt === "pct" || m.fmt === "usd" ? "" : " " + (m.unit || ""); }

  function buildSVG() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${map.w} ${map.h}`);
    svg.setAttribute("class", "worldmap");
    svg.setAttribute("role", "img");
    svg.innerHTML = '<defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#161c20"/><line x1="0" y1="0" x2="0" y2="5" stroke="#2a3339" stroke-width="1.4"/></pattern></defs>';
    for (const iso in map.p) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", map.p[iso]);
      if (iso !== "_") { p.dataset.iso = iso; paths[iso] = p; }
      else p.setAttribute("class", "nd");
      svg.appendChild(p);
    }
    $("tm-map").appendChild(svg);
    svg.addEventListener("pointermove", hover);
    svg.addEventListener("pointerleave", () => { $("tip").hidden = true; });
    svg.addEventListener("click", (e) => { const iso = e.target.dataset && e.target.dataset.iso; if (iso && core.c[iso]) pin(iso); });
  }

  function paint() {
    const br = series.breaks;
    for (const iso in paths) {
      const v = near(iso, year);
      const p = paths[iso];
      p.setAttribute("class", v ? "q" + bucket(v[0], br) : "nd");
      p.classList.toggle("sel", iso === pinned);
    }
    $("year").textContent = year;
    const t = (year - series.y0) / Math.max(1, series.y1 - series.y0);
    thumbSpring.target = t;
    kick();
    $("track").setAttribute("aria-valuenow", year);
    $("track").setAttribute("aria-valuetext", String(year));
    ranks();
    if (pinned) pinPanel();
  }

  function ranks() {
    const rows = [];
    for (const iso in core.c) {
      if (!core.v.pop[iso] || core.v.pop[iso][0] < 1e6) continue;
      const v = near(iso, year);
      if (v) rows.push([iso, v[0]]);
    }
    rows.sort((a, b) => b[1] - a[1]);
    const li = (r) => `<li><span>${core.c[r[0]].n}</span><b>${f(r[1])}</b></li>`;
    const label = core.ind[key].label.toLowerCase();
    $("top-h").textContent = `Highest ${label}, ${year}`;
    $("bot-h").textContent = `Lowest ${label}, ${year}`;
    $("top").innerHTML = rows.slice(0, 6).map(li).join("") || "<li><span>No data this year</span></li>";
    $("bot").innerHTML = rows.slice(-6).reverse().map(li).join("") || "<li><span>No data this year</span></li>";
  }

  function legend() {
    const br = series.breaks;
    const g = (v) => (Number.isInteger(v) ? v.toLocaleString("en-US") : String(v));
    const lab = [`< ${g(br[0])}`].concat(br.map((b, i) => (i < br.length - 1 ? `${g(b)}–${g(br[i + 1])}` : `${g(b)}+`)));
    $("legend").innerHTML = lab.map((l, i) => `<div class="sw"><i class="q${i}" style="background:var(--q${i})"></i><span>${l}</span></div>`).join("")
      + `<div class="sw nd-key"><i style="background:repeating-linear-gradient(45deg,#2a3339 0 1.4px,#161c20 1.4px 5px)"></i><span>No data</span></div>`;
    $("tm-map").querySelector("svg").setAttribute("aria-label", `World map of ${core.ind[key].label.toLowerCase()} by country`);
  }

  function hover(e) {
    const iso = e.target.dataset && e.target.dataset.iso;
    const tip = $("tip");
    if (!iso || !core.c[iso]) { tip.hidden = true; return; }
    const v = near(iso, year);
    tip.innerHTML = `<b>${core.c[iso].n}</b><br>${v ? f(v[0]) + unit() + (v[1] !== year ? ` (${v[1]})` : "") : "No data"}`;
    tip.hidden = false;
    const box = $("tm-map").parentElement.getBoundingClientRect();
    let x = e.clientX - box.left + 14, y = e.clientY - box.top + 14;
    if (x + 200 > box.width) x -= 220;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }

  function pin(iso) {
    pinned = iso;
    setQuery({ c: iso.toLowerCase() });
    paint();
    if (matchMedia("(max-width: 760px)").matches) $("pin").scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "nearest" });
  }

  function pinPanel() {
    const a = series.d[pinned] || [], w = series.w || [];
    const n = series.y1 - series.y0 + 1;
    const vals = a.concat(w).filter((v) => v != null);
    const W = 300, H = 90, pad = 4;
    let body = `<p class="note">No ${core.ind[key].label.toLowerCase()} data for ${core.c[pinned].n}.</p>`;
    if (vals.length) {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const X = (i) => pad + (i / (n - 1)) * (W - 2 * pad);
      const Y = (v) => H - 14 - ((v - lo) / (hi - lo || 1)) * (H - 24);
      const line = (arr) => { let d = "", on = false; arr.forEach((v, i) => { if (v == null) { on = false; return; } d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); on = true; }); return d; };
      const yi = year - series.y0;
      const now = near(pinned, year);
      body = `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${core.c[pinned].n} and the world, ${series.y0} to ${series.y1}">
        <line class="yr" x1="${X(yi)}" x2="${X(yi)}" y1="0" y2="${H - 12}"/>
        <path class="wl" d="${line(w)}"/><path class="ln" d="${line(a)}"/>
        <text x="${pad}" y="${H - 1}">${series.y0}</text><text x="${W - pad}" y="${H - 1}" text-anchor="end">${series.y1}</text></svg>
        <p class="note"><span class="key" style="background:var(--you)"></span>${core.c[pinned].n}: ${now ? f(now[0]) + unit() + " in " + now[1] : "no data in " + year}
        <span class="key" style="background:transparent;border:1px dashed var(--ink-3)"></span>World</p>`;
    }
    $("pin").innerHTML = `<h2>${core.c[pinned].n}</h2>${body}<p><a href="${EW.BASE}country/${core.c[pinned].s}/">All numbers for ${core.c[pinned].n}</a></p>`;
  }

  async function setKey(k) {
    key = k;
    series = await load(`series/${k}.json`);
    year = Math.min(Math.max(year || series.y1, series.y0), series.y1);
    // most series lag a year or two: start on the last year with decent coverage
    if (!q("y") || !setKey.done) {
      for (let y = series.y1; y > series.y0; y--) {
        const n = Object.keys(series.d).filter((i) => val(i, y) != null).length;
        if (n > 120) { year = y; break; }
      }
    }
    setKey.done = true;
    document.querySelectorAll("#ind button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.v === k)));
    legend();
    paint();
    setQuery({ k, y: null });
  }

  /* ---------- scrubber: 1:1 drag, spring for jumps */
  const thumbSpring = new Spring(1, { response: 0.28, damping: 1 });
  let dragging = false;
  const kick = loop((dt) => {
    if (dragging || reduce.matches) thumbSpring.snap(); else thumbSpring.step(dt);
    const pct = (thumbSpring.value * 100).toFixed(3) + "%";
    $("thumb").style.left = pct;
    $("fill").style.width = pct;
    return !thumbSpring.resting;
  });
  function yearAt(clientX) {
    const r = $("track").getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return Math.round(series.y0 + t * (series.y1 - series.y0));
  }
  function scrubTo(y) { if (y !== year) { year = y; paint(); } }
  function bindTrack() {
    const tr = $("track");
    tr.setAttribute("aria-valuemin", series.y0);
    tr.setAttribute("aria-valuemax", series.y1);
    tr.addEventListener("pointerdown", (e) => {
      stop();
      tr.setPointerCapture(e.pointerId);
      dragging = false;
      scrubTo(yearAt(e.clientX)); // jump animates on the spring
      tr.classList.add("drag");
      const move = (ev) => { dragging = true; scrubTo(yearAt(ev.clientX)); thumbSpring.target = Math.min(1, Math.max(0, (ev.clientX - tr.getBoundingClientRect().left) / tr.getBoundingClientRect().width)); kick(); };
      const up = () => { dragging = false; tr.classList.remove("drag"); paint(); tr.removeEventListener("pointermove", move); tr.removeEventListener("pointerup", up); tr.removeEventListener("pointercancel", up); setQuery({ y: year }); };
      tr.addEventListener("pointermove", move);
      tr.addEventListener("pointerup", up);
      tr.addEventListener("pointercancel", up);
    });
    tr.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (e.key === "Home") scrubTo(series.y0);
      else if (e.key === "End") scrubTo(series.y1);
      else if (d) scrubTo(Math.min(series.y1, Math.max(series.y0, year + d)));
      else return;
      e.preventDefault();
      setQuery({ y: year });
    });
  }

  /* ---------- play */
  let timer = 0;
  function play() {
    if (year >= series.y1) year = series.y0;
    playing = true;
    $("play-icon").setAttribute("d", "M5 4h4v12H5zM11 4h4v12h-4z");
    $("play").setAttribute("aria-label", "Pause");
    let last = 0;
    const step = (t) => {
      if (!playing) return;
      if (t - last > (reduce.matches ? 400 : 140)) {
        last = t;
        if (year >= series.y1) { stop(); return; }
        year++;
        paint();
      }
      timer = requestAnimationFrame(step);
    };
    timer = requestAnimationFrame(step);
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(timer);
    $("play-icon").setAttribute("d", "M6 4l10 6-10 6z");
    $("play").setAttribute("aria-label", "Play");
  }

  Promise.all([load("core.json"), load("map.json")]).then(async ([c, m]) => {
    core = c; map = m;
    buildSVG();
    $("ind").innerHTML = IND.map(([k, l]) => `<button type="button" role="radio" aria-checked="false" data-v="${k}">${l}</button>`).join("");
    $("ind").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { stop(); setKey(b.dataset.v); } });
    const qk = q("k"), qy = parseInt(q("y"), 10), qc = (q("c") || "").toUpperCase();
    if (core.c[qc]) pinned = qc;
    await setKey(IND.some((x) => x[0] === qk) ? qk : "life");
    if (qy) { year = Math.min(Math.max(qy, series.y0), series.y1); paint(); }
    bindTrack();
    $("play").addEventListener("click", () => (playing ? stop() : play()));
  });
})();
