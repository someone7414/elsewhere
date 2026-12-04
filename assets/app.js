/* Elsewhere shared runtime: data loading, number formatting, springs, the country picker, sharing. */
(function () {
  "use strict";
  const main = document.getElementById("main");
  const BASE = (main && main.dataset.base) || "/";
  const cache = {};
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  function load(name) {
    if (!cache[name]) {
      cache[name] = fetch(BASE + "assets/data/" + name).then((r) => {
        if (!r.ok) throw new Error(name + " " + r.status);
        return r.json();
      });
    }
    return cache[name];
  }

  /* ---------- numbers */
  function fmt(v, f, opts) {
    if (v == null || isNaN(v)) return "–";
    const a = Math.abs(v);
    switch (f) {
      case "big":
        if (a >= 1e9) return (v / 1e9).toFixed(2) + " billion";
        if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e8 ? 0 : 1) + " million";
        return Math.round(v).toLocaleString("en-US");
      case "int": return Math.round(v).toLocaleString("en-US");
      case "usd": return "$" + Math.round(v).toLocaleString("en-US");
      case "pct": return (a >= 10 || a === 0 ? Math.round(v) : v.toFixed(1)) + "%";
      case "d1": return v.toFixed(1);
      case "d2": return v.toFixed(2);
      default: return String(v);
    }
  }
  function times(r) {
    if (r >= 100) return Math.round(r).toLocaleString("en-US") + "×";
    if (r >= 10) return Math.round(r) + "×";
    return (Math.round(r * 10) / 10).toFixed(1).replace(/\.0$/, "") + "×";
  }

  /* ---------- springs (Apple's damping ratio + response, mass 1) */
  class Spring {
    constructor(value, opts) {
      this.value = value; this.target = value; this.velocity = 0;
      this.set(opts || {});
    }
    set(o) {
      const response = o.response || 0.4, damping = o.damping == null ? 1 : o.damping;
      this.k = Math.pow((2 * Math.PI) / response, 2);
      this.c = (4 * Math.PI * damping) / response;
      return this;
    }
    step(dt) {
      // semi-implicit Euler in 4 ms substeps: stable at any frame rate
      let t = dt;
      while (t > 0) {
        const h = Math.min(t, 0.004);
        const f = -this.k * (this.value - this.target) - this.c * this.velocity;
        this.velocity += f * h;
        this.value += this.velocity * h;
        t -= h;
      }
    }
    get resting() { return Math.abs(this.velocity) < 0.01 && Math.abs(this.value - this.target) < 0.01; }
    snap() { this.value = this.target; this.velocity = 0; }
  }

  /* a loop that runs while any spring is moving and stops itself */
  function loop(tick) {
    let raf = 0, last = 0;
    function frame(t) {
      const dt = last ? Math.min((t - last) / 1000, 1 / 30) : 1 / 60;
      last = t;
      const busy = tick(dt);
      if (busy) raf = requestAnimationFrame(frame); else { raf = 0; last = 0; }
    }
    return function kick() { if (!raf) raf = requestAnimationFrame(frame); };
  }

  // Apple's momentum projection (scroll-style exponential decay)
  function project(v, d) { d = d || 0.998; return ((v / 1000) * d) / (1 - d); }
  function rubber(over, dim, c) { c = c || 0.55; return (over * dim * c) / (dim + c * Math.abs(over)); }

  /* ---------- storage */
  const store = {
    get(k, d) { try { const v = localStorage.getItem("ew:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("ew:" + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };

  /* guess where the visitor is from: saved choice, then browser language region */
  function guessHome(core) {
    const saved = store.get("home");
    if (saved && core.c[saved]) return saved;
    for (const l of navigator.languages || [navigator.language || ""]) {
      const m = /-([A-Z]{2})$/i.exec(l);
      if (!m) continue;
      const hit = Object.keys(core.c).find((k) => core.c[k].iso2 === m[1].toUpperCase());
      if (hit) return hit;
    }
    return "USA";
  }

  function names(core) {
    return Object.keys(core.c).map((k) => ({ k, n: core.c[k].n, s: strip(core.c[k].n) })).sort((a, b) => a.n.localeCompare(b.n));
  }
  function strip(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  /* ---------- country picker: a button that opens a searchable list, anchored to its trigger */
  let openPop = null;
  function picker(btn, core, opts) {
    opts = opts || {};
    const list = names(core);
    if (opts.world) list.unshift({ k: "WLD", n: "The world", s: "the world world" });
    const label = btn.querySelector(".picker-v");
    const api = {
      value: btn.dataset.value || "",
      set(v, silent) {
        api.value = v;
        btn.dataset.value = v;
        const item = list.find((x) => x.k === v);
        label.textContent = item ? item.n : "Choose a country";
        if (!silent && opts.onChange) opts.onChange(v);
      },
    };
    btn.addEventListener("click", () => open());
    function open() {
      if (openPop) openPop.close();
      const pop = document.createElement("div");
      pop.className = "pop";
      pop.setAttribute("role", "dialog");
      pop.innerHTML = '<input type="search" placeholder="Search countries" aria-label="Search countries" autocomplete="off" spellcheck="false"><ul role="listbox"></ul>';
      document.body.appendChild(pop);
      const input = pop.querySelector("input"), ul = pop.querySelector("ul");
      const r = btn.getBoundingClientRect();
      const w = pop.offsetWidth, h = pop.offsetHeight;
      let left = Math.min(Math.max(12, r.left), innerWidth - w - 12);
      let top = r.bottom + 6;
      if (top + h > innerHeight - 12 && r.top - h - 6 > 12) top = r.top - h - 6;
      pop.style.left = left + "px";
      pop.style.top = top + "px";
      pop.style.setProperty("--ox", (r.left + r.width / 2 - left) + "px");
      pop.style.setProperty("--oy", top > r.top ? "0px" : h + "px");
      let shown = [], sel = 0;
      function render() {
        const q = strip(input.value.trim());
        shown = q ? list.filter((x) => x.s.includes(q) || x.k.toLowerCase() === q) : list;
        shown.sort((a, b) => (q ? (a.s.startsWith(q) ? 0 : 1) - (b.s.startsWith(q) ? 0 : 1) : 0) || a.n.localeCompare(b.n));
        if (opts.world && !q) shown = [list[0]].concat(shown.filter((x) => x.k !== "WLD"));
        sel = Math.max(0, shown.findIndex((x) => x.k === api.value));
        if (q) sel = 0;
        ul.innerHTML = shown.length
          ? shown.slice(0, 400).map((x, i) => `<li role="option" data-k="${x.k}" aria-selected="${i === sel}">${x.n}${opts.hint ? `<small>${opts.hint(x.k)}</small>` : ""}</li>`).join("")
          : '<li class="empty">No match</li>';
        const cur = ul.children[sel];
        if (cur && !q) cur.scrollIntoView({ block: "center" });
      }
      function choose(k) { close(); if (k) api.set(k); btn.focus(); }
      function move(d) {
        if (!shown.length) return;
        ul.children[sel] && ul.children[sel].setAttribute("aria-selected", "false");
        sel = (sel + d + shown.length) % shown.length;
        ul.children[sel].setAttribute("aria-selected", "true");
        ul.children[sel].scrollIntoView({ block: "nearest" });
      }
      input.addEventListener("input", render);
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
        else if (e.key === "Enter") { e.preventDefault(); shown[sel] && choose(shown[sel].k); }
        else if (e.key === "Escape") { close(); btn.focus(); }
      });
      ul.addEventListener("pointerdown", (e) => { const li = e.target.closest("li[data-k]"); if (li) { ul.querySelectorAll("[aria-selected=true]").forEach((x) => x.setAttribute("aria-selected", "false")); li.setAttribute("aria-selected", "true"); } });
      ul.addEventListener("click", (e) => { const li = e.target.closest("li[data-k]"); if (li) choose(li.dataset.k); });
      function outside(e) { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); }
      setTimeout(() => document.addEventListener("pointerdown", outside), 0);
      function close() {
        document.removeEventListener("pointerdown", outside);
        openPop = null;
        if (reduce.matches) { pop.remove(); return; }
        pop.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(.96)" }], { duration: 140, easing: "ease-in" }).onfinish = () => pop.remove();
      }
      openPop = { close };
      render();
      if (!reduce.matches) pop.animate([{ opacity: 0, transform: "scale(.96)", filter: "blur(4px)" }, { opacity: 1, transform: "scale(1)", filter: "blur(0)" }], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
      input.focus({ preventScroll: true });
    }
    if (api.value) api.set(api.value, true);
    return api;
  }

  /* ---------- sharing */
  function toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("on"), 2200);
  }
  async function share(title, text, url) {
    url = url || location.href;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title, text, url }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(text ? text + "\n" + url : url);
      toast("Copied. Paste it anywhere.");
    } catch (e) {
      prompt("Copy this link", url);
    }
  }
  function setQuery(params) {
    const u = new URL(location.href);
    for (const k in params) { if (params[k] == null || params[k] === "") u.searchParams.delete(k); else u.searchParams.set(k, params[k]); }
    history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
  }
  function q(name) { return new URL(location.href).searchParams.get(name); }

  /* seeded random for the daily game */
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s += 0x6d2b79f5;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shapeSVG(shapes, iso, cls) {
    const d = shapes && shapes[iso];
    if (!d) return `<svg class="${cls || "sil"}" viewBox="-2 -2 104 104" aria-hidden="true"><circle cx="50" cy="50" r="18"/></svg>`;
    return `<svg class="${cls || "sil"}" viewBox="-2 -2 104 104" aria-hidden="true"><path d="${d}"/></svg>`;
  }

  window.EW = { BASE, load, fmt, times, Spring, loop, project, rubber, store, picker, share, toast, setQuery, q, rng, shapeSVG, reduce, guessHome };

  window.EW.ready = load("core.json");
})();
