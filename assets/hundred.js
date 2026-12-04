/* If the world (or one country) were 100 people. Dots regroup on springs and can be flung. */
(function () {
  "use strict";
  const { load, fmt, Spring, loop, picker, setQuery, q, share, project, reduce } = EW;
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  const COL = ["var(--you)", "var(--third)", "var(--them)"];
  let core, place = "WLD", by = "age", dots = [], W = 900, H = 400, groups = [];

  function lr(vals) { // largest remainder: whole people that add to 100
    const s = vals.reduce((a, b) => a + b, 0);
    const raw = vals.map((v) => (v * 100) / s);
    const base = raw.map(Math.floor);
    let rem = 100 - base.reduce((a, b) => a + b, 0);
    raw.map((x, i) => [x - base[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rem-- > 0) base[i]++; });
    return base;
  }
  function v(k) { const x = place === "WLD" ? core.w[k] : core.v[k][place]; return x ? x : null; }

  const BY = {
    age: { label: "Age", make() {
      const a = [v("age0"), v("age1"), v("age2")];
      if (a.some((x) => !x)) return null;
      const n = lr(a.map((x) => x[0]));
      return { year: a[0][1], g: [["Children", "aged 0–14", n[0], COL[0]], ["Working age", "15–64", n[1], COL[1]], ["Older", "65 and over", n[2], COL[2]]] };
    } },
    urban: { label: "City or country", make() {
      const x = v("urban"); if (!x) return null;
      const n = lr([x[0], 100 - x[0]]);
      return { year: x[1], g: [["Live in cities", "", n[0], COL[0]], ["Live in the countryside", "", n[1], COL[1]]] };
    } },
    net: { label: "Online", make() {
      const x = v("net"); if (!x) return null;
      const n = lr([x[0], 100 - x[0]]);
      return { year: x[1], g: [["Use the internet", "", n[0], COL[0]], ["Offline", "", n[1], COL[1]]] };
    } },
    elec: { label: "Electricity", make() {
      const x = v("elec"); if (!x) return null;
      const n = lr([x[0], 100 - x[0]]);
      return { year: x[1], g: [["Have electricity", "", n[0], COL[0]], ["No electricity", "", n[1], COL[1]]] };
    } },
    poor: { label: "Extreme poverty", make() {
      const x = v("poor"); if (!x) return null;
      const n = lr([x[0], 100 - x[0]]);
      return { year: x[1], g: [["Live on under $3 a day", "", n[0], COL[0]], ["Above that line", "", n[1], COL[1]]] };
    } },
    region: { label: "Region", world: true, make() {
      const r = Object.entries(core.regions).sort((a, b) => b[1] - a[1]);
      const n = lr(r.map((x) => x[1]));
      const short = { "Middle East, North Africa, Afghanistan & Pakistan": "Middle East, North Africa, Afghanistan, Pakistan", "Latin America & Caribbean": "Latin America and Caribbean", "Europe & Central Asia": "Europe and Central Asia", "East Asia & Pacific": "East Asia and Pacific" };
      return { year: core.v.pop.USA[1], g: r.map((x, i) => [short[x[0]] || x[0], "", n[i], i === 0 ? COL[0] : COL[1]]) };
    } },
    country: { label: "Country", world: true, make() {
      const all = Object.entries(core.v.pop).sort((a, b) => b[1][0] - a[1][0]);
      const tot = all.reduce((s, x) => s + x[1][0], 0);
      const top = all.slice(0, 8);
      const rest = tot - top.reduce((s, x) => s + x[1][0], 0);
      const n = lr(top.map((x) => x[1][0]).concat([rest]));
      const g = top.map((x, i) => [core.c[x[0]].n, "", n[i], i < 2 ? COL[0] : COL[1]]);
      g.push(["Everywhere else", "", n[8], COL[2]]);
      return { year: top[0][1][1], g: g.filter((x) => x[2] > 0) };
    } },
  };

  /* ---------- layout: clusters flow left to right, wrapping */
  function wrap(text, width, px) {
    const max = Math.max(8, Math.floor(width / px));
    const out = [];
    let line = "";
    for (const w of text.split(" ")) {
      if (line && (line + " " + w).length > max) { out.push(line); line = w; } else line = line ? line + " " + w : w;
    }
    if (line) out.push(line);
    return out;
  }
  function layout(gs) {
    const box = $("stage").clientWidth;
    W = Math.max(320, box);
    const small = W < 520;
    const s = small ? 17 : 23; // dot spacing
    const r = small ? 6 : 8;
    const pad = small ? 16 : 28;
    const many = gs.length > 3;
    const out = [];
    let x = pad, y = pad, row = [];
    function flush() {
      if (!row.length) return 0;
      const lh = 36 + Math.max(...row.map((o) => o.lines.length)) * 15;
      let h = 0;
      for (const o of row) {
        o.y = y; o.labelH = lh;
        o.slots = [];
        for (let i = 0; i < o.g[2]; i++) o.slots.push([o.x + (i % o.cols) * s + s / 2, y + lh + Math.floor(i / o.cols) * s + s / 2]);
        h = Math.max(h, lh + Math.ceil(o.g[2] / o.cols) * s);
        out.push(o);
      }
      row = [];
      return h;
    }
    for (const g of gs) {
      const n = g[2];
      const cols = many ? Math.max(3, Math.min(10, Math.ceil(Math.sqrt(n * 1.6)))) : Math.max(4, Math.min(Math.floor((W - pad * 2) / gs.length / s) - 1, Math.ceil(Math.sqrt(n * 1.8))));
      const wBox = Math.max(cols * s, many ? 150 : 170);
      if (x + wBox > W - pad && x > pad) { y += flush() + 24; x = pad; }
      row.push({ g, x, cols, w: wBox, lines: wrap(g[0] + (g[1] ? ", " + g[1] : ""), wBox, 7.2) });
      x += wBox + (many ? 24 : 40);
    }
    H = y + flush() + pad;
    return { out, r };
  }

  /* ---------- dots */
  const kick = loop((dt) => {
    let busy = false;
    for (const d of dots) {
      if (d.drag) continue;
      if (d.wait > 0) { d.wait -= dt; busy = true; continue; }
      if (reduce.matches) { d.x.snap(); d.y.snap(); } else { d.x.step(dt); d.y.step(dt); }
      d.el.setAttribute("cx", d.x.value.toFixed(1));
      d.el.setAttribute("cy", d.y.value.toFixed(1));
      if (!d.x.resting || !d.y.resting) busy = true;
    }
    return busy;
  });

  function ensureDots(r) {
    const svg = $("dots");
    if (dots.length) return;
    for (let i = 0; i < 100; i++) {
      const el = document.createElementNS(NS, "circle");
      el.setAttribute("r", r);
      const d = { el, x: new Spring(W / 2, { response: 0.55, damping: 0.86 }), y: new Spring(H / 2, { response: 0.55, damping: 0.86 }), wait: 0 };
      el.setAttribute("cx", W / 2); el.setAttribute("cy", H / 2);
      svg.appendChild(el);
      dots.push(d);
      bindDrag(d);
    }
  }

  function bindDrag(d) {
    d.el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      d.el.setPointerCapture(e.pointerId);
      const svg = $("dots"), m = svg.getScreenCTM().inverse();
      const pt = (ev) => { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); return [p.x, p.y]; };
      const [px, py] = pt(e);
      const off = [d.x.value - px, d.y.value - py]; // respect where it was grabbed
      d.drag = true;
      let hist = [[performance.now(), d.x.value, d.y.value]];
      const move = (ev) => {
        const [x, y] = pt(ev);
        d.x.value = x + off[0]; d.y.value = y + off[1];
        d.el.setAttribute("cx", d.x.value); d.el.setAttribute("cy", d.y.value);
        hist.push([performance.now(), d.x.value, d.y.value]);
        if (hist.length > 6) hist.shift();
      };
      const up = () => {
        d.drag = false;
        const a = hist[0], b = hist[hist.length - 1], t = Math.max(0.016, (b[0] - a[0]) / 1000);
        d.x.velocity = (b[1] - a[1]) / t; d.y.velocity = (b[2] - a[2]) / t;
        // a flick carries momentum, so it earns a little bounce on the way home
        d.x.set({ response: 0.5, damping: 0.72 }); d.y.set({ response: 0.5, damping: 0.72 });
        d.wait = 0;
        d.el.removeEventListener("pointermove", move);
        d.el.removeEventListener("pointerup", up);
        d.el.removeEventListener("pointercancel", up);
        kick();
      };
      d.el.addEventListener("pointermove", move);
      d.el.addEventListener("pointerup", up);
      d.el.addEventListener("pointercancel", up);
    });
  }

  function render() {
    const spec = BY[by].make();
    if (!spec) return;
    groups = spec.g;
    const { out, r } = layout(groups);
    const svg = $("dots");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.style.height = H + "px";
    ensureDots(r);
    svg.querySelectorAll("text").forEach((t) => t.remove());
    let i = 0;
    out.forEach((o, gi) => {
      const t1 = document.createElementNS(NS, "text");
      t1.setAttribute("x", o.x); t1.setAttribute("y", o.y + 24); t1.setAttribute("class", "gnum");
      t1.textContent = o.g[2];
      const t2 = document.createElementNS(NS, "text");
      t2.setAttribute("class", "gsub");
      o.lines.forEach((ln, k) => {
        const ts = document.createElementNS(NS, "tspan");
        ts.setAttribute("x", o.x); ts.setAttribute("y", o.y + 44 + k * 15);
        ts.textContent = ln;
        t2.appendChild(ts);
      });
      svg.insertBefore(t2, svg.firstChild); svg.insertBefore(t1, svg.firstChild);
      for (const [x, y] of o.slots) {
        const d = dots[i];
        d.el.setAttribute("r", r);
        d.el.style.fill = o.g[3];
        d.x.set({ response: 0.55, damping: 0.9 }); d.y.set({ response: 0.55, damping: 0.9 });
        d.x.target = x; d.y.target = y;
        d.wait = reduce.matches ? 0 : (i % 25) * 0.008 + gi * 0.03;
        i++;
      }
    });
    kick();
    const name = place === "WLD" ? "the world" : core.c[place].n;
    $("h-title").textContent = `If ${name} were 100 people`;
    $("tally").innerHTML = groups.map((g) => `<div><dt>${g[0]}${g[1] ? ", " + g[1] : ""}</dt><dd>${g[2]}</dd></div>`).join("");
    $("h-note").textContent = `Based on ${spec.year} figures from the World Bank and the UN. Rounded to whole people, so they add up to exactly 100.`;
    document.querySelectorAll("#by button").forEach((b) => {
      b.setAttribute("aria-checked", String(b.dataset.v === by));
      const avail = (!BY[b.dataset.v].world || place === "WLD") && BY[b.dataset.v].make() != null;
      b.hidden = !avail;
    });
    setQuery({ c: place === "WLD" ? null : place.toLowerCase(), by: by === "age" ? null : by });
    document.title = `If ${name} were 100 people · Elsewhere`;
  }

  function pickBy(k) {
    if (!BY[k] || (BY[k].world && place !== "WLD") || !BY[k].make()) k = Object.keys(BY).find((x) => (!BY[x].world || place === "WLD") && BY[x].make());
    by = k;
    render();
  }

  load("core.json").then((c) => {
    core = c;
    const qc = (q("c") || "").toUpperCase();
    if (core.c[qc]) place = qc;
    $("by").innerHTML = Object.entries(BY).map(([k, o]) => `<button type="button" role="radio" aria-checked="false" data-v="${k}">${o.label}</button>`).join("");
    $("by").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pickBy(b.dataset.v); });
    const p = picker($("place"), core, { world: true, onChange: (v) => { place = v; pickBy(by); } });
    p.set(place, true);
    pickBy(q("by") || "age");
    let rt;
    addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(render, 150); });
    $("share").addEventListener("click", () => {
      const name = place === "WLD" ? "the world" : core.c[place].n;
      share(`If ${name} were 100 people`, `If ${name} were 100 people: ` + groups.map((g) => `${g[2]} ${g[0].toLowerCase()}`).join(", "));
    });
  });
})();
