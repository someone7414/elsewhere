/* Home: quick swap form and a random comparison. */
(function () {
  "use strict";
  const { load, fmt, times, picker, reduce } = EW;
  const $ = (id) => document.getElementById(id);
  const T = [
    ["dens", (a, b, r) => `<strong>${a}</strong> is <b>${times(r)}</b> more crowded than <strong>${b}</strong>.`],
    ["area", (a, b, r) => `You could fit <strong>${b}</strong> into <strong>${a}</strong> about <b>${Math.round(r).toLocaleString("en-US")} times</b>.`],
    ["gdp", (a, b, r) => `The average income in <strong>${a}</strong> is <b>${times(r)}</b> that of <strong>${b}</strong>, after adjusting for prices.`],
    ["co2", (a, b, r) => `A person in <strong>${a}</strong> emits <b>${times(r)}</b> more CO₂ than a person in <strong>${b}</strong>.`],
    ["health", (a, b, r) => `<strong>${a}</strong> spends <b>${times(r)}</b> more on each person's health than <strong>${b}</strong>.`],
    ["u5", (a, b, r) => `A child born in <strong>${a}</strong> is <b>${times(r)}</b> more likely to die before age 5 than one born in <strong>${b}</strong>.`],
    ["tour", (a, b, r) => `<strong>${a}</strong> gets <b>${times(r)}</b> as many tourists as <strong>${b}</strong>.`],
    ["life", (a, b, d) => `A baby born in <strong>${a}</strong> can expect <b>${d.toFixed(0)} more years</b> of life than one born in <strong>${b}</strong>.`, "diff"],
    ["median", (a, b, d) => `The typical person in <strong>${a}</strong> is <b>${d.toFixed(0)} years older</b> than in <strong>${b}</strong>.`, "diff"],
  ];
  let core;

  function fact() {
    for (let i = 0; i < 100; i++) {
      const [k, say, kind] = T[Math.floor(Math.random() * T.length)];
      const keys = Object.keys(core.v[k]).filter((c) => core.v.pop[c] && core.v.pop[c][0] > 1e6);
      const a = keys[Math.floor(Math.random() * keys.length)], b = keys[Math.floor(Math.random() * keys.length)];
      if (!a || a === b) continue;
      const va = core.v[k][a][0], vb = core.v[k][b][0];
      if (kind === "diff") { if (va - vb >= 8) return say(core.c[a].n, core.c[b].n, va - vb); }
      else if (vb > 0 && va / vb >= 3) return say(core.c[a].n, core.c[b].n, va / vb);
    }
    return "The world is uneven.";
  }
  function showFact() {
    const el = $("fact");
    el.innerHTML = fact();
    if (!reduce.matches) el.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" });
  }

  load("core.json").then((c) => {
    core = c;
    const from = EW.guessHome(core);
    const pool = Object.keys(core.c).filter((k) => k !== from && core.v.pop[k] && core.v.pop[k][0] > 5e6 && core.v.life[k]);
    const pf = picker($("q-from"), core), pt = picker($("q-to"), core);
    pf.set(from, true);
    pt.set(pool[Math.floor(Math.random() * pool.length)], true);
    $("quick").addEventListener("submit", (e) => {
      e.preventDefault();
      location.href = `${EW.BASE}swap/?from=${pf.value.toLowerCase()}&to=${pt.value.toLowerCase()}`;
    });
    showFact();
    $("fact-next").addEventListener("click", showFact);
  });
})();
