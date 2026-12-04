/* Life swap: what changes if you'd been born in another country. */
(function () {
  "use strict";
  const { load, fmt, times, picker, store, setQuery, q, share, toast, shapeSVG, reduce } = EW;
  const $ = (id) => document.getElementById(id);

  // kind: "diff" compares b - a, "ratio" compares b / a, "pct" compares two shares
  const FACTS = [
    { k: "life", kind: "diff", scale: 5, say: (a, b, d) => d > 0 ? `You'd live <b class="up">${d.toFixed(1)} years longer</b>` : `You'd live <b class="down">${(-d).toFixed(1)} years less</b>`, same: "You'd live about as long" },
    { k: "gdp", kind: "ratio", say: (a, b, r) => r > 1 ? `People earn <b class="up">${times(r)} more</b> on average` : r < 0.5 ? `People earn <b class="down">${times(1 / r)} less</b> on average` : `People earn <b class="down">${Math.round((1 - r) * 100)}% less</b> on average`, same: "People earn about the same on average", note: "GDP per person at local prices (PPP)" },
    { k: "u5", kind: "ratio", say: (a, b, r) => r > 1 ? `A child is <b class="down">${times(r)} more likely</b> to die before turning 5` : `A child is <b class="up">${times(1 / r)} less likely</b> to die before turning 5`, same: "Children survive to age 5 about as often", note: "Deaths before age 5 per 1,000 births" },
    { k: "happy", kind: "diff", scale: 0.8, say: (a, b, d) => `People rate their lives <b class="${d > 0 ? "up" : "down"}">${b.toFixed(1)} out of 10</b>, not ${a.toFixed(1)}`, same: "People rate their lives about the same", note: "Ladder from 0 (worst life) to 10 (best)" },
    { k: "median", kind: "diff", scale: 8, say: (a, b, d) => `The typical person is <b>${Math.abs(d).toFixed(0)} years ${d > 0 ? "older" : "younger"}</b>`, same: "The typical person is about the same age", note: "Median age" },
    { k: "fert", kind: "ratio", say: (a, b) => `Families have <b>${b.toFixed(1)} children</b> on average, not ${a.toFixed(1)}`, same: "Families are about the same size", note: "Children per woman" },
    { k: "net", kind: "pct", say: (a, b) => `<b class="${b > a ? "up" : "down"}">${fmt(b, "pct")}</b> of people are online, compared with ${fmt(a, "pct")}`, same: "About as many people are online" },
    { k: "elec", kind: "pct", say: (a, b) => `<b class="${b > a ? "up" : "down"}">${fmt(b, "pct")}</b> of homes have electricity, compared with ${fmt(a, "pct")}`, skip: (a, b) => a > 99 && b > 99 },
    { k: "poor", kind: "pct", say: (a, b) => `<b class="${b < a ? "up" : "down"}">${fmt(b, "pct")}</b> live on under $3 a day, compared with ${fmt(a, "pct")}`, same: "Extreme poverty is about as rare", skip: (a, b) => a < 1 && b < 1 },
    { k: "urban", kind: "pct", say: (a, b) => `<b>${fmt(b, "pct")}</b> of people live in cities, compared with ${fmt(a, "pct")}`, same: "About as many people live in cities" },
    { k: "dens", kind: "ratio", say: (a, b, r) => r > 1 ? `It's <b>${times(r)} more crowded</b>` : `It's <b>${times(1 / r)} less crowded</b>`, same: "It's about as crowded", note: "People per km²" },
    { k: "co2", kind: "ratio", say: (a, b, r) => r > 1 ? `Each person emits <b class="down">${times(r)} more CO₂</b>` : `Each person emits <b class="up">${times(1 / r)} less CO₂</b>`, same: "Each person emits about the same CO₂", note: "Tonnes of CO₂ per person a year" },
    { k: "health", kind: "ratio", say: (a, b, r) => r > 1 ? `<b class="up">${times(r)} more</b> is spent on each person's health` : `<b class="down">${times(1 / r)} less</b> is spent on each person's health`, same: "Health spending per person is about the same", note: "Health spending per person, US$" },
    { k: "unemp", kind: "pct", say: (a, b) => `<b class="${b < a ? "up" : "down"}">${fmt(b, "pct")}</b> of workers can't find a job, compared with ${fmt(a, "pct")}`, same: "Unemployment is about the same" },
    { k: "forest", kind: "pct", say: (a, b) => `<b>${fmt(b, "pct")}</b> of the land is forest, compared with ${fmt(a, "pct")}`, same: "There's about as much forest" },
    { k: "pop", kind: "ratio", say: (a, b) => `You'd share the country with <b>${fmt(b, "big")}</b> people, not ${fmt(a, "big")}` },
    { k: "area", kind: "ratio", say: (a, b, r) => r > 1 ? `The country is <b>${times(r)} bigger</b>` : `The country is <b>${times(1 / r)} smaller</b>` },
  ];

  let core, shapes, from, to;

  function score(f, a, b) {
    if (f.kind === "diff") return Math.abs(b - a) / f.scale;
    if (f.kind === "pct") return Math.abs(b - a) / 22;
    if (a <= 0 || b <= 0) return 0;
    return Math.abs(Math.log(b / a)) / (f.k === "pop" || f.k === "area" ? 2.2 : 1);
  }

  function build(A, B) {
    const out = [];
    for (const f of FACTS) {
      const va = core.v[f.k][A], vb = core.v[f.k][B];
      if (!va || !vb) continue;
      const a = va[0], b = vb[0];
      if (f.skip && f.skip(a, b)) continue;
      const s = score(f, a, b);
      const small = f.kind === "ratio" ? s < 0.08 : f.kind === "diff" ? s < 0.1 : s < 0.06;
      const x = f.kind === "diff" ? b - a : f.kind === "ratio" ? b / a : b - a;
      const html = small && f.same ? f.same : f.say(a, b, x);
      out.push({ f, a, b, ya: va[1], yb: vb[1], s: small ? s / 10 : s, html });
    }
    return out.sort((p, q) => q.s - p.s);
  }

  function bar(cls, name, v, max, m) {
    const w = max > 0 ? Math.max(0.5, (v / max) * 100) : 0;
    return `<div class="bar ${cls}"><div class="bar-l"><span>${name}</span><span class="num">${fmt(v, m.fmt)}${m.unit && m.fmt !== "pct" ? " " + m.unit : ""}</span></div><div class="bar-t"><div class="bar-f" style="width:${w}%"></div></div></div>`;
  }

  function render(animate) {
    if (!from || !to) return;
    const A = core.c[from], B = core.c[to];
    $("swap-hero").innerHTML = `
      <div class="side">${shapeSVG(shapes, from, "sil you")}<div><div class="sub">Born in</div><div class="nm">${A.n}</div></div></div>
      <svg class="arrow" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="side r">${shapeSVG(shapes, to, "sil them")}<div><div class="sub">Instead</div><div class="nm">${B.n}</div></div></div>`;
    const facts = from === to ? [] : build(from, to);
    const cards = $("cards");
    if (from === to) {
      cards.innerHTML = `<p class="note">Same place twice. Pick somewhere else for the second country.</p>`;
      return;
    }
    cards.innerHTML = facts.map((x) => {
      const m = core.ind[x.f.k];
      const max = Math.max(x.a, x.b);
      const yrs = x.ya === x.yb ? x.ya : `${x.ya} and ${x.yb}`;
      return `<article class="card"><p class="say">${x.html}</p><div class="bars">${bar("you", A.n, x.a, max, m)}${bar("them", B.n, x.b, max, m)}</div><p class="src">${x.f.note || m.label} · ${yrs}</p></article>`;
    }).join("");
    if (animate && !reduce.matches) {
      [...cards.children].forEach((c, i) => {
        c.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: Math.min(i, 8) * 40, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" });
        c.querySelectorAll(".bar-f").forEach((b) => b.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 700, delay: 120 + Math.min(i, 8) * 40, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
      });
    }
    setQuery({ from: from.toLowerCase(), to: to.toLowerCase() });
    document.title = `${A.n} vs ${B.n}: life swap · Elsewhere`;
    store.set("home", from);
  }

  function randomOther(not) {
    const pool = Object.keys(core.c).filter((k) => k !== not && core.v.pop[k] && core.v.pop[k][0] > 3e6 && core.v.life[k] && core.v.gdp[k]);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ---------- share card image */
  function drawCard() {
    const A = core.c[from], B = core.c[to];
    const facts = build(from, to).slice(0, 4);
    const W = 1200, H = 630, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const css = getComputedStyle(document.documentElement);
    const col = (n) => css.getPropertyValue(n).trim();
    g.fillStyle = "#0c0f12"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#222b31"; g.lineWidth = 2; g.strokeRect(24, 24, W - 48, H - 48);
    const font = '"Barlow Condensed", system-ui, sans-serif', mono = '"JetBrains Mono", ui-monospace, monospace';
    function sil(iso, x, y, s, color) {
      const d = shapes[iso];
      if (!d) return;
      g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = color; g.fill(new Path2D(d)); g.restore();
    }
    sil(from, 64, 56, 110, "#ff5a36");
    sil(to, 1026, 56, 110, "#4aa3e8");
    g.fillStyle = "#7d8a92"; g.font = `400 22px ${mono}`;
    g.fillText("If I'd been born in", 200, 88);
    g.fillStyle = "#e6ebe8"; g.font = `600 64px ${font}`;
    g.fillText(fit(g, B.n, 780), 200, 150);
    g.fillStyle = "#7d8a92"; g.font = `400 22px ${mono}`;
    g.fillText("instead of " + A.n, 200, 190);
    let y = 270;
    for (const f of facts) {
      const txt = f.html.replace(/<[^>]+>/g, "");
      g.fillStyle = "#ff5a36"; g.fillRect(64, y - 26, 6, 34);
      g.fillStyle = "#e6ebe8"; g.font = `500 36px ${font}`;
      g.fillText(fit(g, txt, 1040), 90, y);
      y += 74;
    }
    g.fillStyle = "#7d8a92"; g.font = `400 20px ${mono}`;
    g.fillText("someone7414.github.io/elsewhere · World Bank, UN, OWID data", 64, H - 40);
    return c;
  }
  function fit(g, s, w) {
    if (g.measureText(s).width <= w) return s;
    while (s.length > 4 && g.measureText(s + "…").width > w) s = s.slice(0, -1);
    return s + "…";
  }

  Promise.all([load("core.json"), load("shapes.json")]).then(([c, s]) => {
    core = c; shapes = s;
    const qf = (q("from") || "").toUpperCase(), qt = (q("to") || "").toUpperCase();
    from = core.c[qf] ? qf : EW.guessHome(core);
    to = core.c[qt] ? qt : randomOther(from);
    const hint = (k) => (core.v.life[k] ? fmt(core.v.life[k][0], "d1") + " yrs" : "");
    const pf = picker($("from"), core, { onChange: (v) => { from = v; render(true); }, hint });
    const pt = picker($("to"), core, { onChange: (v) => { to = v; render(true); }, hint });
    pf.set(from, true); pt.set(to, true);
    render(true);
    let turn = 0;
    $("swap-dir").addEventListener("click", (e) => {
      [from, to] = [to, from];
      pf.set(from, true); pt.set(to, true);
      turn += 180;
      const svg = e.currentTarget.querySelector("svg");
      if (!reduce.matches) svg.animate([{ transform: `rotate(${turn - 180}deg)` }, { transform: `rotate(${turn}deg)` }], { duration: 450, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" });
      render(true);
    });
    $("dice").addEventListener("click", () => { to = randomOther(from); pt.set(to, true); render(true); });
    $("share").addEventListener("click", () => {
      const top = build(from, to).slice(0, 3).map((x) => "· " + x.html.replace(/<[^>]+>/g, "")).join("\n");
      share(`${core.c[from].n} vs ${core.c[to].n}`, `If I'd been born in ${core.c[to].n} instead of ${core.c[from].n}:\n${top}`);
    });
    $("save").addEventListener("click", () => {
      drawCard().toBlob((b) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = `elsewhere-${from.toLowerCase()}-vs-${to.toLowerCase()}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast("Image saved.");
      });
    });
  });
})();
