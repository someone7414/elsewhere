/* Higher or lower: a daily ten (same for everyone) and an endless streak. */
(function () {
  "use strict";
  const { load, fmt, Spring, loop, store, share, rng, shapeSVG, project, rubber, reduce } = EW;
  const $ = (id) => document.getElementById(id);
  const STATS = {
    pop: "population", life: "life expectancy", gdp: "income per person", area: "land area", dens: "population density",
    co2: "CO₂ per person", net: "share of people online", fert: "children per woman", median: "median age",
    happy: "happiness score", forest: "forest cover", tour: "tourist arrivals", u5: "child mortality", health: "health spending per person",
  };
  const DAY0 = Date.UTC(2026, 11, 1);
  let core, shapes, mode = "daily", round = null, results = [], busy = false, streak = 0;
  const today = Math.floor((Date.now() - DAY0) / 864e5) + 1;

  function pool(k) {
    return Object.keys(core.c).filter((c) => core.v.pop[c] && core.v.pop[c][0] >= 2e6 && core.v[k][c]);
  }
  function makeRound(r) {
    const keys = Object.keys(STATS);
    for (let tries = 0; tries < 200; tries++) {
      const k = keys[Math.floor(r() * keys.length)];
      const p = pool(k);
      const a = p[Math.floor(r() * p.length)], b = p[Math.floor(r() * p.length)];
      if (a === b) continue;
      const va = core.v[k][a][0], vb = core.v[k][b][0];
      if (!va || !vb || Math.abs(va - vb) / Math.max(va, vb) < 0.03) continue;
      return { k, a, b, va, vb };
    }
  }
  function daily() { const r = rng(today * 7919); return Array.from({ length: 10 }, () => makeRound(r)); }
  let rounds = [], idx = 0;

  function val(k, v) { const m = core.ind[k]; return fmt(v, m.fmt) + (m.fmt === "pct" || m.fmt === "usd" || !m.unit ? "" : ` <span class="unit">${m.unit}</span>`); }

  function card(cls, iso, inner) {
    return `<div class="hl-card ${cls}">${shapeSVG(shapes, iso)}<div class="nm">${core.c[iso].n}</div>${inner}</div>`;
  }

  function show(enter) {
    round = rounds[idx];
    const m = core.ind[round.k];
    $("q").innerHTML = `Is <b>${core.c[round.b].n}</b>'s ${STATS[round.k]} higher or lower than <b>${core.c[round.a].n}</b>'s?`;
    $("board").innerHTML = card("a", round.a, `<div class="val">${val(round.k, round.va)}</div><div class="unit">${m.label}, ${core.v[round.k][round.a][1]}</div>`)
      + card("b", round.b, `<div class="val hidden-val" id="bval">?</div><div class="unit">${m.label}</div>`);
    $("hi").disabled = $("lo").disabled = false;
    busy = false;
    bindDrag($("board").querySelector(".hl-card.b"));
    if (enter && !reduce.matches) {
      [...$("board").children].forEach((c, i) => c.animate([{ transform: "translateX(48px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 480, delay: i * 50, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" }));
    }
    score();
  }

  function score() {
    if (mode === "daily") {
      const pips = Array.from({ length: 10 }, (_, i) => `<i class="${results[i] == null ? "" : results[i] ? "ok" : "no"}"></i>`).join("");
      $("score").innerHTML = `<span>Daily #${today}</span><span class="pips" aria-label="${results.filter(Boolean).length} right so far">${pips}</span><span>Round <b>${Math.min(idx + 1, 10)}</b> of 10</span>`;
    } else {
      $("score").innerHTML = `<span>Streak <b>${streak}</b></span><span>Best <b>${store.get("best", 0)}</b></span>`;
    }
  }

  const ICON_OK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_NO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function answer(higher) {
    if (busy || !round) return;
    busy = true;
    $("hi").disabled = $("lo").disabled = true;
    const right = higher === round.vb > round.va;
    const b = $("board").querySelector(".hl-card.b");
    const el = $("bval");
    el.classList.remove("hidden-val");
    // count up from the first country's value, so the reveal reads as a comparison
    const m = core.ind[round.k];
    const t0 = performance.now(), dur = reduce.matches ? 0 : 700;
    const from = round.va, to = round.vb;
    (function tick(t) {
      const p = dur ? Math.min(1, (t - t0) / dur) : 1;
      const e = 1 - Math.pow(1 - p, 3);
      el.innerHTML = val(round.k, from + (to - from) * e);
      if (p < 1) requestAnimationFrame(tick);
      else {
        el.insertAdjacentHTML("afterend", "");
        b.querySelector(".unit").textContent = `${m.label}, ${core.v[round.k][round.b][1]}`;
        b.insertAdjacentHTML("beforeend", `<span class="verdict ${right ? "ok" : "no"}">${right ? ICON_OK + "Right" : ICON_NO + "Wrong"}</span>`);
        if (navigator.vibrate && !right) navigator.vibrate(30);
        setTimeout(() => next(right), 1300);
      }
    })(t0);
  }

  function next(right) {
    if (mode === "daily") {
      results[idx] = right;
      store.set("daily:" + today, results);
      idx++;
      if (idx >= 10) return end();
    } else {
      if (right) { streak++; if (streak > store.get("best", 0)) store.set("best", streak); }
      else return end();
      rounds.push(makeRound(Math.random));
      idx++;
    }
    show(true);
  }

  function end() {
    $("actions").hidden = true;
    $("q").textContent = "";
    score();
    const box = $("end");
    box.hidden = false;
    if (mode === "daily") {
      const n = results.filter(Boolean).length;
      const line = results.map((r) => (r ? "■" : "□")).join("");
      box.innerHTML = `<h2>${n} out of 10</h2><p class="lede">${n >= 9 ? "You know this planet." : n >= 6 ? "Better than a coin toss, by a distance." : "The world is stranger than it looks."} A new daily ten starts at midnight UTC.</p>
        <p class="mono">${line}</p><div class="row"><button class="btn btn-primary" id="sh" type="button">Share your score</button><button class="btn btn-quiet" id="go-endless" type="button">Play endless</button></div><span class="toast" id="toast" role="status"></span>`;
      $("sh").onclick = () => share("Elsewhere higher or lower", `Elsewhere daily #${today}: ${n}/10\n${line}`, location.origin + location.pathname);
      $("go-endless").onclick = () => setMode("endless");
    } else {
      box.innerHTML = `<h2>Streak of ${streak}</h2><p class="lede">Your best is ${store.get("best", 0)}.</p><div class="row"><button class="btn btn-primary" id="again" type="button">Go again</button><button class="btn btn-quiet" id="sh" type="button">Share</button></div><span class="toast" id="toast" role="status"></span>`;
      $("again").onclick = () => setMode("endless");
      $("sh").onclick = () => share("Elsewhere higher or lower", `I got a streak of ${streak} on Elsewhere's higher or lower.`, location.origin + location.pathname);
    }
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll("#mode button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.v === m)));
    $("end").hidden = true;
    $("actions").hidden = false;
    idx = 0;
    if (m === "daily") {
      rounds = daily();
      results = store.get("daily:" + today, []);
      idx = results.length;
      if (idx >= 10) { $("board").innerHTML = ""; return end(); }
    } else {
      streak = 0;
      rounds = [makeRound(Math.random)];
    }
    show(true);
  }

  /* ---------- drag the second card up (higher) or down (lower) */
  function bindDrag(el) {
    const y = new Spring(0, { response: 0.35, damping: 0.8 });
    let dragging = false;
    const kick = loop((dt) => {
      if (!dragging) y.step(dt);
      el.style.transform = `translateY(${y.value.toFixed(1)}px)`;
      return dragging || !y.resting;
    });
    el.addEventListener("pointerdown", (e) => {
      if (busy) return;
      el.setPointerCapture(e.pointerId);
      const y0 = e.clientY - y.value;
      let hist = [[performance.now(), y.value]], started = false;
      dragging = true;
      kick();
      const move = (ev) => {
        const raw = ev.clientY - y0;
        if (!started && Math.abs(raw) < 10) return; // hysteresis before committing to a drag
        started = true;
        const lim = 110;
        y.value = Math.abs(raw) > lim ? Math.sign(raw) * (lim + rubber(Math.abs(raw) - lim, 300)) : raw;
        hist.push([performance.now(), y.value]);
        if (hist.length > 6) hist.shift();
      };
      const up = () => {
        dragging = false;
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
        const a = hist[0], b = hist[hist.length - 1];
        const v = (b[1] - a[1]) / Math.max(0.016, (b[0] - a[0]) / 1000);
        y.velocity = v;
        y.target = 0;
        const end = y.value + project(v, 0.99);
        if (started && Math.abs(end) > 90) answer(end < 0);
        kick();
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    });
  }

  Promise.all([load("core.json"), load("shapes.json")]).then(([c, s]) => {
    core = c; shapes = s;
    $("hi").addEventListener("click", () => answer(true));
    $("lo").addEventListener("click", () => answer(false));
    document.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea")) return;
      if (e.key === "ArrowUp") { e.preventDefault(); answer(true); }
      if (e.key === "ArrowDown") { e.preventDefault(); answer(false); }
    });
    $("mode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setMode(b.dataset.v); });
    setMode("daily");
  });
})();
