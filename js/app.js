/* Core: data, routing, navigation, units, theme, maps, address search, live data-release watcher */
const APP = (() => {
  const TABS = [["today", "Today", "sun"], ["dashboards", "Live", "gauge"], ["place", "My block", "pin"], ["map", "Map", "map"], ["help", "Get help", "phone"]];
  // pages that light up a parent tab: every live dashboard under Live, every help and services page under Get help
  const DASHES = ["heat", "air", "harbor", "illness", "cityservices", "safety"], HELPS = ["now", "services", "money", "health", "family", "seniors", "jobs", "community"];
  const DATA = [["brief", "City brief"], ["explore", "Explore"], ["compare", "Compare"], ["correlate", "Correlate"], ["live", "Live feeds"], ["status", "Data health"], ["methods", "Methods"], ["download", "Download"], ["refs", "Sources"], ["about", "About"]];
  const ALL = [...TABS.map(t => t[0]), ...DATA.map(t => t[0]), "plan", "guide", "now", "nb", "money", "health", "family", "seniors", "jobs", "community", "services", "harbor", "heat", "air", "illness", "cityservices", "safety"];
  const VIEWS = {}; const inited = {};
  const A = { data: null, maps: [], view: null };

  // ---------- theme ----------
  function isDark() { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; }
  const tileUrl = () => `https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/${isDark() ? "World_Dark_Gray_Base" : "World_Light_Gray_Base"}/MapServer/tile/{z}/{y}/{x}`;
  function setTheme(t) { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; U.store.set("theme", t || null); A.maps.forEach(m => { if (!m._ccpFallback) m._ccpTiles.setUrl(tileUrl()); }); document.dispatchEvent(new Event("themechange")); }
  document.documentElement.dataset.theme = "dark";

  function makeMap(elId, opts = {}) {
    const m = L.map(elId, { zoomControl: true, scrollWheelZoom: opts.scroll !== false, attributionControl: true }).setView(LIVE.CENTER, opts.zoom || 12);
    m._ccpTiles = L.tileLayer(tileUrl(), { maxZoom: 16, maxNativeZoom: 16, attribution: 'Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' }).addTo(m);
    m._ccpTiles.on("tileerror", () => { if (m._ccpFallback) return; m._ccpFallback = true; m._ccpTiles.setUrl("https://tile.openstreetmap.org/{z}/{x}/{y}.png"); m._ccpTiles.options.attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'; });
    A.maps.push(m); return m;
  }
  function legend(map, title, items) {
    if (map._ccpLegend) map.removeControl(map._ccpLegend);
    const c = L.control({ position: "bottomright" });
    c.onAdd = () => { const d = L.DomUtil.create("div", "legend"); d.innerHTML = `<b>${U.esc(title)}</b><br>` + items.map(([col, t]) => `<i style="background:${col}"></i>${U.esc(t)}`).join("<br>"); return d; };
    c.addTo(map); map._ccpLegend = c;
  }
  const NONRES_STYLE = { color: "#8a9aa6", weight: .6, fillOpacity: .6, fillColor: "url(#hatch)" };

  // ---------- data ----------
  async function load(bust = "") {
    const q = bust ? "?b=" + bust : "";
    const [tracts, csaList, catalog, centers, meta, research] = await Promise.all(
      ["tracts.geojson", "csa.json", "catalog.json", "centers.json", "meta.json", "research.json"].map(f => U.getJSON("data/" + f + q, bust ? { cache: "no-store" } : {})));
    const ind = {}; catalog.indicators.forEach(i => ind[i.key] = i);
    const feats = tracts.features; const byId = {}; feats.forEach(f => byId[f.properties.id] = f);
    const res = feats.filter(f => !f.properties.nonres);
    const csa = csaList.sort((a, b) => a.name.localeCompare(b.name)); const csaByName = {}; csa.forEach(c => csaByName[c.name] = c);
    const med = {}; catalog.indicators.forEach(i => med[i.key] = U.quantile(res.map(f => f.properties[i.key]), .5));
    A.data = { tracts, feats, res, byId, catalog, ind, csa, csaByName, centers, meta, research, med };
  }
  function tractAt(lat, lon) { const f = A.data.feats.find(f => U.inGeom([lon, lat], f.geometry)); return f ? f.properties.id : null; }
  function centroid(f) {
    const ring = (f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates[0])[0];
    let a = 0, x = 0, y = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const k = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += k; x += (ring[j][0] + ring[i][0]) * k; y += (ring[j][1] + ring[i][1]) * k; }
    return a ? [x / (3 * a), y / (3 * a)] : ring[0];
  }

  // ---------- build stamp: says plainly when the neighborhood data is behind schedule ----------
  function stamp() {
    const m = A.data.meta, h = U.buildAgeH(m), stale = h > U.STALE_H;
    const el = U.$("#buildStamp"); el.textContent = "Data build " + new Date(m.built).toLocaleString(LOC(), { dateStyle: "medium", timeStyle: "short" }) + (stale ? ` (${Math.round(h / 24)} days old)` : "");
    el.classList.toggle("stale", stale);
    U.$$(".stale-note").forEach(n => n.remove());
    if (stale) U.$$("section.view [data-sub]").forEach(v => v.insertAdjacentHTML("afterend", `<p class="stale-note">The neighborhood data was last rebuilt ${Math.round(h / 24)} days ago, so it is behind its daily schedule. Live weather, air, alerts and river readings are not affected.</p>`));
  }

  // ---------- live data-release watcher: new daily build => hot reload ----------
  function watchReleases() {
    LIVE.feeds.meta.on(async m => {
      if (!m || !A.data || m.built === A.data.meta.built) return;
      try {
        await load(m.built); stamp(); U.toast("New neighborhood data published " + new Date(m.built).toLocaleDateString(LOC()) + ". The page has been updated.");
        Object.keys(inited).forEach(k => { if (VIEWS[k]?.reload) VIEWS[k].reload(); });
        route();
      } catch (e) { console.warn("reload failed", e); }
    });
  }

  // ---------- address search with autocomplete (shared) ----------
  function searchForm(form, onPick) {
    form.innerHTML = `<div class="field">${I("search", 18)}
      <input type="search" placeholder="Start typing a Baltimore address" aria-label="Address" role="combobox" aria-expanded="false" aria-autocomplete="list" required>
      <ul class="suggest" role="listbox"></ul></div><button class="btn">Check</button><button type="button" class="btn alt" data-locate>${I("locate", 18)}<span>Use my location</span></button>`;
    const input = form.querySelector("input"), list = form.querySelector(".suggest"), btn = form.querySelector(".btn");
    let items = [], sel = -1, seq = 0;
    const close = () => { list.classList.remove("on"); input.setAttribute("aria-expanded", "false"); sel = -1; };
    const render = () => {
      list.innerHTML = items.map((s, i) => `<li role="option" aria-selected="${i === sel}" data-i="${i}">${U.esc(s.text)}</li>`).join("");
      list.classList.toggle("on", items.length > 0); input.setAttribute("aria-expanded", String(items.length > 0));
    };
    const go = async item => {
      close(); btn.disabled = true; btn.textContent = "Finding";
      try { const r = await LIVE.geocode(item || input.value.trim()); if (!r) throw new Error("nf"); input.value = r.label || input.value; onPick(r.lat, r.lon, r.label); }
      catch (e) { onPick(null, null, null, e.message === "nf" ? "We couldn't find that address in Baltimore City. Try the house number and street, e.g. 3400 N Charles St." : "Address search is unavailable right now. Click the map instead."); }
      finally { btn.disabled = false; btn.textContent = "Check"; }
    };
    input.addEventListener("input", U.debounce(async () => {
      const my = ++seq, t = input.value.trim(); if (t.length < 3) { items = []; render(); return; }
      const s = await LIVE.suggest(t); if (my !== seq) return; items = s; sel = -1; render();
    }, 220));
    input.addEventListener("keydown", e => {
      if (!list.classList.contains("on")) return;
      if (e.key === "ArrowDown") { sel = Math.min(items.length - 1, sel + 1); render(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(-1, sel - 1); render(); e.preventDefault(); }
      else if (e.key === "Enter" && sel >= 0) { e.preventDefault(); input.value = items[sel].text; go(items[sel]); }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("mousedown", e => { const li = e.target.closest("li"); if (!li) return; e.preventDefault(); const it = items[+li.dataset.i]; input.value = it.text; go(it); });
    input.addEventListener("blur", () => setTimeout(close, 150));
    form.addEventListener("submit", e => { e.preventDefault(); if (input.value.trim()) go(sel >= 0 ? items[sel] : null); });
    form.querySelector("[data-locate]").onclick = ev => {
      const b = ev.currentTarget;
      if (!navigator.geolocation) return onPick(null, null, null, "Your browser doesn't share location. Search an address instead.");
      const lbl = b.querySelector("span"); lbl.textContent = "Locating";
      navigator.geolocation.getCurrentPosition(p => { lbl.textContent = "Use my location"; onPick(p.coords.latitude, p.coords.longitude, "Your location"); },
        () => { lbl.textContent = "Use my location"; onPick(null, null, null, "Location permission was denied. Search an address instead."); }, { timeout: 12000, enableHighAccuracy: true });
    };
  }

  // ---------- routing ----------
  function route() {
    const [name, ...rest] = (location.hash.slice(1) || "today").split("/");
    if (!ALL.includes(name)) { location.hash = "today"; return; }
    renderNav(name); A.view = name;
    U.$$("section.view").forEach(s => s.classList.toggle("on", s.id === "v-" + name));
    const v = VIEWS[name];
    if (v) { if (!inited[name] && v.init) { v.init(); inited[name] = true; } v.show && v.show(rest.map(decodeURIComponent)); }
    FX.reveal(U.$("#v-" + name));
    U.$$("#v-" + name + " .place-list, #v-" + name + " .facts, #v-" + name + " .todo, #v-" + name + " .meters, #v-" + name + " .actions, #v-" + name + " .grid.g3, #v-" + name + " .grid.g2").forEach(el => { el.classList.remove("stagger"); void el.offsetWidth; el.classList.add("stagger"); });
    setTimeout(() => A.maps.forEach(m => m.invalidateSize()), 80);
    const sec = rest.find(x => /^sec-/.test(x));
    if (sec) setTimeout(() => { const el = document.getElementById(sec); const f = el?.closest("details.fold"); if (f) f.open = true; if (el) (f || el).scrollIntoView({ behavior: FX.reduce ? "auto" : "smooth", block: "start" }); }, 260);
    else if (!route.first) window.scrollTo(0, 0);
    route.first = false;
    // keyboard users must be able to scroll wide tables: make each scroll box focusable and named
    setTimeout(() => U.$$(".tablewrap:not([tabindex])").forEach(t => { t.tabIndex = 0; t.setAttribute("role", "region"); t.setAttribute("aria-label", (t.previousElementSibling?.innerText || "Table").split("\n")[0].slice(0, 60) + " (scrollable)"); }), 1500);
  }
  const isData = n => DATA.some(d => d[0] === n);
  function buildNav() {
    const link = ([k, t, ic]) => `<a href="#${k}" data-tab="${k}">${I(ic, 20)}<span>${t}</span></a>`;
    U.$("#mainnav").innerHTML = TABS.map(link).join("") + link(["explore", "Data", "chart"]).replace('data-tab="explore"', 'data-tab="data"');
    // phone tab bar: the four things people use most, plus More (opens the full menu)
    U.$("#appbar").innerHTML = [["today", "Today", "sun"], ["dashboards", "Live", "gauge"], ["place", "My block", "pin"], ["help", "Get help", "phone"], ["services", "Services", "grid"]].map(link).join("");
    const sub = DATA.map(([k, t]) => `<a href="#${k}" data-s="${k}">${t}</a>`).join("");
    U.$$("[data-sub]").forEach(n => n.innerHTML = sub);
    U.$("#alertBtn").innerHTML = I("bell", 20); U.$("#dataBtn").innerHTML = I("chart", 20); U.$("#sheetClose").innerHTML = I("x", 20);
    U.$$("[data-icon]").forEach(t => t.innerHTML = I(t.dataset.icon, 22));
  }
  function renderNav(active) {
    const key = isData(active) ? "data" : DASHES.includes(active) ? "dashboards" : HELPS.includes(active) ? "help" : active;
    U.$$("#mainnav a, #appbar a").forEach(a => { const on = a.dataset.tab === key; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
    U.$("#dataBtn").classList.toggle("on", isData(active));
    U.$$("[data-sub] a, [data-dash] a").forEach(a => a.classList.toggle("on", a.dataset.s === active));
    const cur = U.$(`#v-${active} [data-sub] a.on, #v-${active} [data-dash] a.on`); if (cur) cur.scrollIntoView({ block: "nearest", inline: "center" });
  }
  function setUnit(u) {
    U.store.set("unit", u); U.$$("[data-unit]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.unit === u)));
    document.dispatchEvent(new Event("unitchange"));
  }

  // ---------- about ----------
  VIEWS.about = {
    init() { this.show(); },
    show() {
      const { catalog, research } = A.data, ind = A.data.ind;
      U.$("#themeDefs").innerHTML = catalog.themes.map(t => `<li><b>${U.esc(t.label)}</b>: ${t.inputs.map(k => U.esc(ind[k].label.toLowerCase())).join(", ")}</li>`).join("");
      const h = research.heat, t = research.trees;
      U.$("#aboutFindings").innerHTML = `<h3 style="margin-top:14px">Findings behind the app</h3><ul>
        <li>Summer daytime surface temperature differs by about <b>${U.tC(h.lst_range[1] - h.lst_range[0], 0, true)}</b> across Baltimore's census tracts.</li>
        <li>Areas graded "D" (hazardous) on the 1937 redlining maps average <b>${U.tC(h.holc_lst_by_grade.D)}</b> versus ${U.tC(h.holc_lst_by_grade.A)} in "A" areas, with <b>${h.holc_tree_by_grade.D}%</b> tree cover versus ${h.holc_tree_by_grade.A}%.</li>
        <li>${h.veryhigh_n} tracts, home to about ${Math.round(h.veryhigh_pop / 1000)}k people, fall in the very-high heat-vulnerability class.</li>
        <li>Each young street tree cooled its 90 m surroundings by about <b>${U.tC(Math.abs(t.per_tree_c), 3, true)}</b> within a decade of planting (95% CI ${U.tC(Math.abs(t.hi), 3, true)} to ${U.tC(Math.abs(t.lo), 3, true)}); the city had about ${t.vacant_sites.toLocaleString()} empty street-tree sites.</li></ul>`;
    },
    reload() { this.show(); },
  };

  // iOS-style sliding thumb under segmented controls
  function segThumbs() {
    const place = seg => {
      const on = seg.querySelector('button[aria-pressed="true"]'); let th = seg.querySelector(".thumb");
      if (!th) { th = document.createElement("span"); th.className = "thumb"; seg.prepend(th); seg.classList.add("has-thumb"); }
      if (!on) return; th.style.width = on.offsetWidth + "px"; th.style.transform = `translateX(${on.offsetLeft}px)`;
    };
    const all = () => U.$$(".seg").forEach(place);
    new MutationObserver(all).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    addEventListener("resize", all); setTimeout(all, 300); document.fonts?.ready.then(all);
  }
  // gentle parallax on the sky scene
  function parallax() {
    if (FX.reduce) return; let tk = false;
    addEventListener("scroll", () => { if (tk) return; tk = true; requestAnimationFrame(() => { const y = Math.min(scrollY, 400);
      const sc = U.$("#hScene"), ct = U.$("#hSky .content"); if (sc) sc.style.transform = `translateY(${y * .25}px)`; if (ct) ct.style.transform = `translateY(${y * .1}px)`; tk = false; }); }, { passive: true });
  }

  async function start() {
    buildNav(); CINEMA.init(); I18N.init(); EASE.init(); BANNER.init();
    MORE.easy(); document.addEventListener("click", e => { const b = e.target.closest("[data-easy]"); if (b) MORE.easy(!document.documentElement.classList.contains("easy")); });
    U.$$("canvas.flagwave").forEach(c => FLAG.mount(c, c.id === "footFlag" ? { pole: true } : { amp: 0.09, speed: 0.8 }));
    U.$$("[data-unit]").forEach(b => b.onclick = () => setUnit(b.dataset.unit)); setUnit(U.unit());
    U.$("#themeBtn").onclick = () => setTheme(isDark() ? "light" : "dark");
    for (let tries = 0; ; tries++) {
      try { await load(); break; }
      catch (e) {
        if (location.protocol === "file:") { U.$("main").innerHTML = `<div class="card alert" style="margin-top:120px"><h3>Open this through a web server</h3><p>Serve the folder with a local web server, for example <code>python3 -m http.server</code>.</p></div>`; return; }
        U.toast(tries ? "Still reconnecting to the neighborhood data" : "Reconnecting to the neighborhood data");
        await new Promise(r => setTimeout(r, Math.min(30000, 3000 * (tries + 1))));
      }
    }
    stamp();
    Object.assign(VIEWS, RES.views, PLAN.views, RSC.views, REFS.views, BRIEF.views, HEALTH.views, EASE.views, OFF.views, LIFE.views, DASH.views, AIR.views, DASH2.views);
    ALERTS.init(); segThumbs(); parallax();
    route.first = true;
    addEventListener("hashchange", () => {
      let ran = false; const run = () => { if (!ran) { ran = true; route(); } };
      if (document.startViewTransition && !FX.reduce && !document.hidden) {
        try { const vt = document.startViewTransition(run); vt.ready.catch(() => {}); vt.finished.catch(() => {}); vt.updateCallbackDone.catch(() => {}); } catch { run(); }
        setTimeout(run, 350);   // never let a transition hold up navigation
      } else run();
    }); route();
    watchReleases();
    document.addEventListener("unitchange", () => { if (A.view && VIEWS[A.view]?.unit) VIEWS[A.view].unit(); else if (A.view && VIEWS[A.view]?.show) VIEWS[A.view].show(location.hash.slice(1).split("/").slice(1).map(decodeURIComponent)); });
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  Object.assign(A, { makeMap, legend, tractAt, centroid, isDark, searchForm, NONRES_STYLE, TABS, route });
  document.addEventListener("DOMContentLoaded", start);
  return A;
})();
