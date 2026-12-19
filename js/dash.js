/* Live dashboards: Harbor and flooding (#harbor) and Heat and weather (#heat).
   Feeds come from js/live.js (tide, nwps, streams, obs, wx10, alerts, city, water) and refresh on their own
   while the page is open; leaving the page stops them. Everything here is computed in the browser. */
const DASH = (() => {
  const TZ = LIVE.TZ, H6 = 6 * 36e5, D1 = 864e5;
  const F = id => LIVE.feeds[id];
  const isC = () => U.unit() === "C";
  const T = (ms, o) => new Date(ms).toLocaleString(LOC(), { timeZone: TZ, ...o });
  const when = ms => T(ms, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const day = ms => T(ms, { weekday: "long", month: "short", day: "numeric" });
  const hourOf = ms => +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date(ms));
  const dateKey = ms => new Date(ms).toLocaleDateString("en-CA", { timeZone: TZ });
  const fin = v => v != null && Number.isFinite(v);
  // water levels in feet (US) or metres (metric), rain in inches or millimetres
  const lv = (v, d = 1) => !fin(v) ? "—" : isC() ? (v * .3048).toFixed(2) + " m" : v.toFixed(d) + " ft";
  const lvd = (v, d = 1) => { if (!fin(v)) return "—"; const z = Math.abs(v) < .5 * 10 ** -d; return (z ? "" : v > 0 ? "+" : "−") + lv(z ? 0 : Math.abs(v), d); };
  const lvU = v => isC() ? v * .3048 : v;
  const rain = v => !fin(v) ? "—" : isC() ? Math.round(v * 25.4) + " mm" : v.toFixed(2) + " in";
  const tU = f => isC() ? U.fToC(f) : f;
  const esc = U.esc;
  const pill = (t, c) => `<span class="pill dpill" style="background:${c}">${esc(t)}</span>`;
  const ago = ms => fin(ms) ? U.timeAgo(ms) : "—";
  const skel = h => `<div class="skeleton" style="height:${h}px"></div>`;
  const ext = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  const kpi = (num, lab, note) => `<div class="kpi"><b>${num}</b><span>${lab}</span>${note ? `<small>${note}</small>` : ""}</div>`;
  const interp = (arr, t) => {   // value of a sorted [t, v] series at time t
    if (!arr || !arr.length || t < arr[0][0] || t > arr[arr.length - 1][0]) return null;
    let i = arr.findIndex(p => p[0] >= t); if (i <= 0) return arr[Math.max(0, i)][1];
    const [t0, v0] = arr[i - 1], [t1, v1] = arr[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
  };

  // ---------- charts: time on a plain linear axis, ticks at Baltimore midnights (and noons on short spans) ----------
  const charts = {};
  function ticks(min, max) {
    const out = [], noon = max - min <= 4 * D1;
    for (let t = Math.ceil(min / 36e5) * 36e5; t <= max; t += 36e5) { const h = hourOf(t); if (h === 0 || (noon && h === 12)) out.push(t); }
    return out;
  }
  const tick = v => hourOf(v) === 12 ? T(v, { hour: "numeric" }) : T(v, { weekday: "short", day: "numeric" });
  const HLINES = { id: "hlines", afterDatasetsDraw(c, a, o) {
    const y = c.scales.y, x = c.scales.x, ctx = c.ctx; if (!o || !o.lines) return;
    o.lines.forEach(l => {
      if (l.y < y.min || l.y > y.max) return; const py = y.getPixelForValue(l.y);
      ctx.save(); ctx.strokeStyle = l.color; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(x.left, py); ctx.lineTo(x.right, py); ctx.stroke();
      ctx.setLineDash([]); ctx.font = "600 11px Inter, system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      const w = ctx.measureText(l.text).width + 8; ctx.fillStyle = U.cssVar("--surface"); ctx.globalAlpha = .85; ctx.fillRect(x.left + 4, py - 16, w, 14); ctx.globalAlpha = 1;
      ctx.fillStyle = U.cssVar("--ink"); ctx.fillText(l.text, x.left + 8, py - 3); ctx.restore();
    });
  } };
  const NOW = { id: "nowline", afterDatasetsDraw(c, a, o) {
    if (!o || !o.on) return; const x = c.scales.x, y = c.scales.y, px = x.getPixelForValue(Date.now()); if (px < x.left || px > x.right) return;
    const ctx = c.ctx; ctx.save(); ctx.strokeStyle = U.cssVar("--ink-2"); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, y.top); ctx.lineTo(px, y.bottom); ctx.stroke();
    ctx.fillStyle = U.cssVar("--ink-2"); ctx.font = "700 11px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("Now", px, y.top - 4); ctx.restore();
  } };
  function chart(id, type, datasets, { min, max, lines = [], yTitle = "", fmt = v => v, yMin, yMax, now = true, xticks, tickFmt, titleFmt, stacked = false } = {}) {
    const el = U.$("#" + id); if (!el || typeof Chart === "undefined") return;
    const again = !!charts[id]; if (again) charts[id].destroy();
    const ink = U.cssVar("--ink-2"), grid = U.cssVar("--line"), shown = datasets.filter(d => !d.hideLegend);
    charts[id] = new Chart(el, { type, data: { datasets }, plugins: [HLINES, NOW], options: {
      maintainAspectRatio: false, parsing: false, normalized: true, animation: { duration: again || FX.reduce ? 0 : 700 },
      layout: { padding: { top: 14 } }, interaction: { mode: "nearest", axis: "x", intersect: false },
      plugins: {
        legend: { display: shown.length > 1, labels: { color: ink, boxWidth: 16, boxHeight: 3, filter: it => !datasets[it.datasetIndex].hideLegend } },
        tooltip: { callbacks: { title: it => it.length ? (titleFmt || when)(it[0].parsed.x) : "", label: c => `${c.dataset.label}: ${fmt(c.parsed.y)}` } },
        hlines: { lines }, nowline: { on: now },
      },
      scales: {
        x: { type: "linear", min, max, offset: type === "bar", grid: { color: grid }, stacked, afterBuildTicks: ax => { ax.ticks = (xticks || ticks)(min, max).map(value => ({ value })); }, ticks: { color: ink, maxRotation: 0, autoSkip: true, callback: tickFmt || tick } },
        y: { stacked, min: yMin, max: yMax, grid: { color: grid }, ticks: { color: ink }, title: { display: !!yTitle, text: yTitle, color: ink }, beginAtZero: type === "bar" },
      } } });
  }
  const line = (label, data, color, extra = {}) => ({ label, data: data.map(([x, y]) => ({ x, y })), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, tension: .25, ...extra });

  // ---------- live wiring: subscribe while the page is showing, stop when it isn't ----------
  // phones show tables as list rows: each cell carries its column name
  const labelTables = root => root && root.querySelectorAll("table.dash-table").forEach(t => {
    const h = [...t.querySelectorAll("thead th")].map(th => th.textContent.trim());
    t.querySelectorAll("tbody tr").forEach(tr => [...tr.children].forEach((td, i) => { if (h[i]) td.dataset.label = h[i]; }));
  });
  function wire(view, ids, draw) {
    let subs = [];
    const go = () => { if (APP.view === view) { try { draw(); labelTables(U.$("#v-" + view)); } catch (e) { console.error(e); } } };
    const start = () => { if (!subs.length) subs = ids.map(id => F(id).on(U.debounce(go, 120))); go(); };
    addEventListener("hashchange", () => { if ((location.hash.slice(1) || "today").split("/")[0] !== view) { subs.forEach(u => u()); subs = []; } });
    document.addEventListener("themechange", go);
    return start;
  }

  // =====================================================================================
  // HARBOR AND FLOODING
  // =====================================================================================
  const FCAT = {
    no_flooding: { t: "No flooding", c: "var(--s0)", lvl: 0 }, action: { t: "Near flood stage", c: "var(--s2)", lvl: 1 },
    minor: { t: "Minor flooding", c: "var(--s3)", lvl: 2 }, moderate: { t: "Moderate flooding", c: "var(--s4)", lvl: 3 }, major: { t: "Major flooding", c: "var(--s5)", lvl: 4 },
  };
  const catOf = (v, c) => !fin(v) || !c || c.minor == null ? null : v >= (c.major ?? 1e9) ? "major" : v >= (c.moderate ?? 1e9) ? "moderate" : v >= c.minor ? "minor" : v >= (c.action ?? 1e9) ? "action" : "no_flooding";
  const CATNAME = { action: "Action stage", minor: "Minor flood", moderate: "Moderate flood", major: "Major flood" };
  const gName = n => String(n || "").replace(/^at /, "").replace(/ in Baltimore$/, "").replace(/\s*\(IN MLLW\)/, "");
  const FLOODY = /flood|coastal|surge|tropical|hurricane/i;

  function harborShell() {
    U.$("#hbBody").innerHTML = `
      <div class="dash-status" id="hbStatus">${skel(150)}</div>
      <div id="hbAlerts"></div>
      <div class="kpis" id="hbKpis">${skel(90)}</div>
      <div class="section-h"><div><h2>Harbor water level</h2><p class="sub">Fort McHenry tide gauge: the last 3 days measured, and the next 3 days from the National Weather Service forecast and the tide table. Dashed lines are the official flood stages.</p></div><span class="livetag"><span class="livedot"></span>Every 6 min</span></div>
      <div class="card"><div class="chartbox tall"><canvas id="hbChart" role="img" aria-label="Chart of the harbor water level, measured and forecast, with flood stages"></canvas></div>
        <details class="howto"><summary>How to read this chart</summary><ul><li>Heights are above <b>mean lower low water</b>, the average of each day's lowest tide. This is the datum NOAA and the National Weather Service use for Baltimore's flood stages.</li><li>The <b>tide table</b> is the tide from the moon and sun alone. When the measured line runs above it, wind and rain are pushing extra water into the harbor (a <b>surge</b>).</li><li>Flood stages come from the National Weather Service: at <b>minor</b> flood stage water reaches low spots along the Fells Point and Inner Harbor waterfront.</li></ul></details>
        <details class="howto"><summary>See the numbers</summary><div class="tablewrap"><table id="hbTable"></table></div></details></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">What each water level means</div><ul class="impacts" id="hbImpacts">${skel(160)}</ul></div>
        <div class="card"><div class="label">Next high and low tides</div><div id="hbTides">${skel(160)}</div></div>
      </div>
      <div class="section-h"><div><h2>Streams and rivers</h2><p class="sub">City and nearby gauges that have official flood stages, closest to flooding first.</p></div><span class="livetag"><span class="livedot"></span>Every 15 min</span></div>
      <div class="tablewrap"><table class="dash-table" id="hbStreams"><tbody><tr><td>${skel(120)}</td></tr></tbody></table></div>
      <div id="hbSensors"></div>
      <div class="section-h"><div><h2>Map</h2><p class="sub">Gauges colored by flood status, and the harbor's water-quality sampling sites. Tap a dot for details.</p></div></div>
      <div class="mapbox short" id="hbMap"></div>
      <div class="section-h"><div><h2>Rain</h2><p class="sub">Rain per hour over Baltimore: the last 2 days (model estimate) and the next 2 days (forecast). Heavy rain is what floods streets, basements and the city's streams.</p></div></div>
      <div class="card"><div class="chartbox"><canvas id="hbRain" role="img" aria-label="Chart of hourly rain, past and forecast"></canvas></div></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">Highest harbor floods on record</div><ol class="crests" id="hbCrests">${skel(120)}</ol><p class="note">Fort McHenry gauge, in feet above mean lower low water. "Preliminary" crests have not yet been reviewed by NOAA and may change.</p></div>
        <div class="card"><div class="label">If water is rising where you are</div><ul>
          <li><b>Never walk or drive through flood water.</b> Six inches of moving water can knock you down; a foot can float a car. In an emergency, call <a href="tel:911">911</a>.</li>
          <li>Street flooding, a clogged storm drain or water in your basement: call <a href="tel:311">311</a> or use the 311 app.</li>
          <li>See whether your address is in a FEMA flood zone on <a href="#place">My block</a>.</li>
          <li>Get warnings by text: <a href="#alerts">sign up for alerts</a>.</li></ul>
          <p class="note">Gauges measure the harbor and the larger streams. Heavy downpours can flood streets and basements far from any gauge.</p></div>
      </div>
      <p class="note">Sources: ${ext("https://tidesandcurrents.noaa.gov/stationhome.html?id=8574680", "NOAA Tides and Currents, Baltimore (Fort McHenry) station 8574680")}; ${ext("https://water.noaa.gov/gauges/bltm2", "National Water Prediction Service")} flood stages, impacts and forecasts; ${ext("https://waterdata.usgs.gov/", "USGS")} stream gauges; ${ext("https://open-meteo.com/", "Open-Meteo")} rain; National Weather Service alerts; Waterfront Partnership water-quality sampling. Updated in your browser while this page is open.</p>`;
  }

  function harborDraw() {
    const tide = F("tide").value, nw = F("nwps").value, wx = F("wx10").value, AL = F("alerts").value || [];
    const g = (nw?.gauges || []).find(x => x.lid === "BLTM2");
    const cats = g?.cats || { action: 2.5, minor: 3.4, moderate: 4.6, major: 6 };
    const now = Date.now(), obs = tide?.obs || [], last = obs[obs.length - 1];
    const vNow = last ? last[1] : g?.stage, tNow = last ? last[0] : g?.time;
    const predNow = last ? interp(tide.pred, last[0]) : null, surge = fin(vNow) && fin(predNow) ? vNow - predNow : null;
    const fc = (nw?.harborFc || []).filter(p => p[0] > now && p[0] <= now + 3 * D1);
    const fut = fc.length ? fc : (tide?.pred || []).filter(p => p[0] > now && p[0] <= now + 3 * D1);
    const peak = fut.reduce((m, p) => !m || p[1] > m[1] ? p : m, null);
    const cNow = catOf(vNow, cats), cPeak = peak ? catOf(peak[1], cats) : null;
    const lNow = FCAT[cNow]?.lvl ?? 0, lPeak = FCAT[cPeak]?.lvl ?? 0;
    // rain totals
    const hr = wx ? wx.hourly.time.map((t, i) => [t * 1000, wx.hourly.precipitation[i]]) : [];
    const sum = (a, b) => hr.filter(p => p[0] > a && p[0] <= b).reduce((s, p) => s + (p[1] || 0), 0);
    const rPast = wx ? sum(now - D1, now) : null, rNext = wx ? sum(now, now + D1) : null;

    // ---- status ----
    if (tide || g) {
      const head = lNow >= 2 ? "The harbor is flooding now" : lPeak >= 2 ? `Flooding is forecast at the harbor ${T(peak[0], { weekday: "long" }) === T(now, { weekday: "long" }) ? "today" : T(peak[0], { weekday: "long" })}` :
        lNow === 1 || lPeak === 1 ? "High water near flood stage" : "No harbor flooding expected";
      const why = lNow >= 2 ? `The water is ${lvd(vNow - cats.minor)} over minor flood stage. Stay away from flooded waterfront promenades and streets.` :
        lPeak >= 2 ? `The forecast peak is ${lv(peak[1])} around ${when(peak[0])}, ${lv(peak[1] - cats.minor)} over minor flood stage.` :
        lPeak === 1 ? `The forecast peak of ${lv(peak[1])} around ${when(peak[0])} is close to minor flood stage (${lv(cats.minor)}). Low waterfront spots may get wet.` :
        peak ? `The highest water in the next 3 days should be ${lv(peak[1])} around ${when(peak[0])}, ${lv(cats.minor - peak[1])} below minor flood stage.` : "";
      const c = FCAT[cNow] || FCAT.no_flooding, worst = lPeak > lNow ? FCAT[cPeak] : c;
      U.$("#hbStatus").innerHTML = `<div class="card dash-hero" style="--tone:${worst.c}">
        <div class="dash-big"><b>${lv(vNow)}</b><span>harbor water level now</span></div>
        <div class="dash-msg"><div class="label"><span class="livedot"></span>Fort McHenry gauge · ${ago(tNow)}</div><h2>${esc(head)}</h2><p>${esc(why)}</p>
        <p class="dash-pills">${pill("Now: " + c.t, c.c)}${cPeak ? pill("Next 3 days: " + FCAT[cPeak].t, FCAT[cPeak].c) : ""}</p></div></div>`;
    } else if (F("tide").err && F("nwps").err) U.$("#hbStatus").innerHTML = `<div class="card"><h3>Reconnecting to NOAA</h3><p class="muted">The tide and flood services aren't answering. This page tries again on its own.</p></div>`;

    // ---- flood-related NWS alerts ----
    const fa = AL.filter(a => FLOODY.test(a.event || ""));
    U.$("#hbAlerts").innerHTML = fa.map(a => `<div class="card alert dash-alert"><div class="label">${I("alert", 18)}National Weather Service · until ${a.ends || a.expires ? when(Date.parse(a.ends || a.expires)) : "further notice"}</div><h3>${esc(a.event)}</h3><p>${esc(a.headline || "")}</p>${a.instruction ? `<details><summary>What to do</summary><p>${esc(a.instruction)}</p></details>` : ""}</div>`).join("");

    // ---- KPIs ----
    const next = (tide?.hilo || []).find(h => h.t > now && h.type === "H");
    U.$("#hbKpis").innerHTML =
      kpi(lv(vNow), "Water level now", !fin(vNow) ? "Fort McHenry" : vNow < cats.minor ? `${lv(cats.minor - vNow)} below minor flood stage` : `${lv(vNow - cats.minor)} over minor flood stage`) +
      kpi(lvd(surge), "Above or below the tide table", fin(surge) ? (Math.abs(surge) < .3 ? "Close to the normal tide" : surge > 0 ? "Wind or rain is pushing water in" : "Wind is pushing water out") : "Waiting for the tide gauge") +
      kpi(peak ? lv(peak[1]) : "—", "Highest in the next 3 days", peak ? when(peak[0]) + (fc.length ? " · NWS forecast" : " · tide table") : "Waiting for the forecast") +
      kpi(next ? T(next.t, { hour: "numeric", minute: "2-digit" }) : "—", "Next high tide", next ? `${T(next.t, { weekday: "long" })}, ${lv(next.v)} on the tide table` : "Waiting for NOAA") +
      kpi(rain(rPast), "Rain in the last 24 hours", "Model estimate") +
      kpi(rain(rNext), "Rain in the next 24 hours", "Forecast");

    // ---- harbor chart + table ----
    if (tide || fc.length) {
      const min = now - 3 * D1, max = now + 3 * D1, cv = a => a.filter(p => p[0] >= min && p[0] <= max).map(([t, v]) => [t, lvU(v)]);
      const ds = [
        line("Measured", cv(obs), U.cssVar("--link")),
        line("Tide table", cv(tide?.pred || []), U.cssVar("--ink-3"), { borderDash: [2, 3], borderWidth: 1.5 }),
      ];
      if (fc.length) ds.push(line("NWS forecast", cv([...(last ? [last] : []), ...fc]), U.cssVar("--accent"), { borderWidth: 2.5 }));
      const col = { action: "--s2", minor: "--s3", moderate: "--s4", major: "--s5" };
      const all = ds.flatMap(d => d.data.map(p => p.y)), hi = Math.max(...all, lvU(cats.minor) + lvU(.4));
      chart("hbChart", "line", ds, { min, max, yTitle: isC() ? "metres" : "feet", fmt: v => (isC() ? v.toFixed(2) + " m" : v.toFixed(2) + " ft"), yMax: Math.ceil(hi * 2) / 2,
        lines: Object.entries(col).filter(([k]) => cats[k] != null).map(([k, v]) => ({ y: lvU(cats[k]), color: U.cssVar(v), text: `${CATNAME[k]} ${lv(cats[k])}` })) });
      const rows = []; for (let t = Math.ceil((now - D1) / (3 * 36e5)) * 3 * 36e5; t <= now + 3 * D1; t += 3 * 36e5) rows.push(t);
      U.$("#hbTable").innerHTML = `<thead><tr><th>Time</th><th>Measured</th><th>Tide table</th><th>NWS forecast</th></tr></thead><tbody>${rows.map(t => `<tr><td>${when(t)}</td><td>${t <= now ? lv(interp(obs, t), 2) : ""}</td><td>${lv(interp(tide?.pred, t), 2)}</td><td>${t > now ? lv(interp(nw?.harborFc, t), 2) : ""}</td></tr>`).join("")}</tbody>`;
    }

    // ---- impacts ----
    if (g) {
      const imp = [...g.impacts].sort((a, b) => a.stage - b.stage);
      const reachAt = s => (nw.harborFc || []).find(p => p[0] > now && p[1] >= s);
      U.$("#hbImpacts").innerHTML = imp.length ? imp.map(i => {
        const nowHit = fin(vNow) && vNow >= i.stage, f = !nowHit && reachAt(i.stage);
        return `<li class="${nowHit ? "hit" : f ? "soon" : ""}"><b>${lv(i.stage, 2)}</b><span>${esc(i.statement)}${nowHit ? ` <em>Happening now</em>` : f ? ` <em>Forecast ${esc(when(f[0]))}</em>` : ""}</span></li>`; }).join("") : `<li><span class="muted">The National Weather Service lists no impacts for this gauge.</span></li>`;
      const top = [...g.crests].sort((a, b) => b.stage - a.stage).slice(0, 6);
      U.$("#hbCrests").innerHTML = top.map(c => `<li><b>${lv(c.stage, 2)}</b> ${esc(new Date(c.occurredTime).toLocaleDateString(LOC(), { month: "long", year: "numeric", timeZone: TZ }))}${c.preliminary === "P" ? ` <span class="chip">Preliminary</span>` : ""}</li>`).join("") || `<li class="muted">No records listed.</li>`;
    }

    // ---- tides ----
    const hl = (tide?.hilo || []).filter(h => h.t > now - 36e5).slice(0, 8);
    if (tide) U.$("#hbTides").innerHTML = hl.length ? `<ul class="tides">${hl.map(h => `<li class="${h.type === "H" ? "hi" : "lo"}"><span>${h.type === "H" ? "High" : "Low"}</span><b>${esc(when(h.t))}</b><em>${lv(h.v)}</em></li>`).join("")}</ul><p class="note">Tide-table heights. Wind and rain can make the real water higher or lower (see "Above or below the tide table").</p>` : `<p class="muted">No tide predictions right now.</p>`;

    // ---- streams ----
    const S = F("streams").value || {};
    if (nw) {
      const fl = nw.gauges.filter(x => x.lid !== "BLTM2" && x.cats.minor != null).map(x => { const u = S[x.lid] && S[x.lid][S[x.lid].length - 1]; const y = u && (!x.time || u[0] > x.time) ? { ...x, stage: u[1], time: u[0] } : x; return { ...y, pct: fin(y.stage) ? y.stage / y.cats.minor : null }; })
        .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
      U.$("#hbStreams").innerHTML = `<thead><tr><th>Gauge</th><th>Now</th><th>Minor flood stage</th><th>How close to flooding</th><th>Last 3 days</th><th>Status</th><th>Updated</th></tr></thead><tbody>${fl.map(x => {
        const c = FCAT[catOf(x.stage, x.cats)] || null, s = S[x.lid], tr = trend(s);
        const pct = fin(x.pct) ? Math.max(0, Math.min(1, x.pct)) : 0;
        return `<tr><td><b>${esc(gName(x.name))}</b></td><td class="num">${lv(x.stage, 2)}${tr ? ` <span class="dtrend ${tr.k}" title="${tr.t}">${tr.a}</span>` : ""}</td><td class="num">${lv(x.cats.minor)}</td>
          <td><div class="closebar" role="img" aria-label="${fin(x.pct) ? Math.round(x.pct * 100) + "% of flood stage" : "No reading"}"><i style="width:${(pct * 100).toFixed(1)}%;background:${c ? c.c : "var(--ink-3)"}"></i></div><small>${!fin(x.stage) ? "No current reading" : x.stage < x.cats.minor ? lv(x.cats.minor - x.stage) + " below flood stage" : lv(x.stage - x.cats.minor) + " over flood stage"}</small></td>
          <td>${spark(s, x.cats.minor)}</td><td>${c ? pill(c.t, c.c) : `<span class="chip">${x.cat === "out_of_service" ? "Out of service" : "No reading"}</span>`}</td><td class="muted">${ago(x.time)}</td></tr>`; }).join("")}</tbody>`;
      const other = nw.gauges.filter(x => x.lid !== "BLTM2" && x.cats.minor == null && fin(x.stage) && x.time && now - x.time < D1);
      const off = nw.gauges.filter(x => x.cats.minor == null && !(fin(x.stage) && x.time && now - x.time < D1)).length;
      U.$("#hbSensors").innerHTML = other.length ? `<details class="howto"><summary>${other.length} more neighborhood stream sensors (no official flood stage)</summary><div class="tablewrap"><table class="dash-table"><thead><tr><th>Sensor</th><th>Water level</th><th>Updated</th></tr></thead><tbody>${other.sort((a, b) => gName(a.name).localeCompare(gName(b.name))).map(x => `<tr><td>${esc(gName(x.name))}</td><td class="num">${lv(x.stage, 2)}</td><td class="muted">${ago(x.time)}</td></tr>`).join("")}</tbody></table></div><p class="note">These sensors read the depth at the gauge itself, so their numbers can't be compared with each other or with flood stages.${off ? ` ${off} more are offline or out of service.` : ""}</p></details>` : "";
      harborMap(nw.gauges);
    } else if (F("nwps").err) U.$("#hbStreams").innerHTML = `<tbody><tr><td class="muted">The National Water Prediction Service isn't answering. This page tries again on its own.</td></tr></tbody>`;

    // ---- rain ----
    if (wx) {
      const min = now - 2 * D1, max = now + 2 * D1, pts = hr.filter(p => p[0] >= min && p[0] <= max).map(([t, v]) => [t, isC() ? v * 25.4 : v]);
      const bar = (label, d, color) => ({ label, data: d.map(([x, y]) => ({ x, y })), backgroundColor: color, borderWidth: 0, borderRadius: 2, barPercentage: 1, categoryPercentage: .9 });
      chart("hbRain", "bar", [bar("Past (estimate)", pts.filter(p => p[0] <= now), U.cssVar("--link")), bar("Forecast", pts.filter(p => p[0] > now), U.cssVar("--accent"))],
        { min, max, yTitle: isC() ? "mm per hour" : "inches per hour", fmt: v => isC() ? v.toFixed(1) + " mm" : v.toFixed(2) + " in" });
    }
  }
  function trend(s) {
    if (!s || s.length < 4) return null; const [t1, v1] = s[s.length - 1], prev = s.find(p => p[0] >= t1 - 3 * 36e5); if (!prev) return null;
    const d = v1 - prev[1]; return Math.abs(d) < .05 ? { a: "→", k: "flat", t: "Steady over 3 hours" } : d > 0 ? { a: "↑", k: "up", t: "Rising over 3 hours" } : { a: "↓", k: "down", t: "Falling over 3 hours" };
  }
  function spark(s, flood) {
    if (!s || s.length < 2) return `<span class="muted small">—</span>`;
    const W = 120, Hh = 30, t0 = s[0][0], t1 = s[s.length - 1][0], vs = s.map(p => p[1]);
    const lo = Math.min(...vs), hi = Math.max(...vs, lo + .5), X = t => ((t - t0) / (t1 - t0 || 1) * W).toFixed(1), Y = v => (Hh - 2 - (v - lo) / (hi - lo) * (Hh - 4)).toFixed(1);
    const step = Math.max(1, Math.floor(s.length / 90));
    return `<svg class="spark" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Water level over 3 days, from ${lv(s[0][1], 2)} to ${lv(s[s.length - 1][1], 2)}"><polyline fill="none" stroke="var(--link)" stroke-width="1.6" stroke-linejoin="round" points="${s.filter((p, i) => i % step === 0 || i === s.length - 1).map(p => X(p[0]) + "," + Y(p[1])).join(" ")}"/><circle cx="${X(t1)}" cy="${Y(s[s.length - 1][1])}" r="2.6" fill="var(--link)"/></svg>`;
  }
  let hbMap, hbLayer;
  function harborMap(gs) {
    if (typeof L === "undefined" || !U.$("#hbMap")) return;
    if (!hbMap) { hbMap = APP.makeMap("hbMap", { zoom: 11, scroll: false }); hbMap.setView([39.30, -76.63], 11); }
    if (hbLayer) hbLayer.remove(); hbLayer = L.layerGroup().addTo(hbMap);
    const col = v => U.cssVar(v.replace(/var\((.*)\)/, "$1"));
    gs.filter(x => fin(x.stage) || x.cats.minor != null).forEach(x => {
      const c = FCAT[catOf(x.stage, x.cats)], big = x.lid === "BLTM2";
      L.circleMarker([x.lat, x.lon], { radius: big ? 11 : x.cats.minor != null ? 8 : 5, weight: 2, color: U.cssVar("--surface"), fillColor: c ? col(c.c) : U.cssVar("--ink-3"), fillOpacity: .95 })
        .bindPopup(`<b>${esc(gName(x.name))}</b><br>${fin(x.stage) ? "Water level " + lv(x.stage, 2) : "No current reading"}${x.cats.minor != null ? `<br>Minor flood stage ${lv(x.cats.minor)}` : ""}<br>${c ? c.t : "No official flood stage"} · ${ago(x.time)}`).addTo(hbLayer);
    });
    MORE.file("harbor.json").then(h => (h.sites || []).forEach(s => L.marker([s.lat, s.lon], { icon: L.divIcon({ className: "wq-pin", html: `<span style="background:${/pass/i.test(s.status) ? U.cssVar("--s0") : U.cssVar("--s4")}"></span>`, iconSize: [14, 14] }) })
      .bindPopup(`<b>${esc(s.name)}</b><br>Harbor bacteria sample: ${esc(s.status)} (${esc(s.date)})<br><small>${esc(h.source)}</small>`).addTo(hbLayer))).catch(() => {});
    APP.legend(hbMap, "Flood status", [[col(FCAT.no_flooding.c), "No flooding"], [col(FCAT.action.c), "Near flood stage"], [col(FCAT.minor.c), "Minor"], [col(FCAT.moderate.c), "Moderate"], [col(FCAT.major.c), "Major"], [U.cssVar("--ink-3"), "No flood stage"]]);
    setTimeout(() => hbMap.invalidateSize(), 60);
  }

  // =====================================================================================
  // HEAT AND WEATHER
  // =====================================================================================
  const feels = (Tf, RH, V) => !fin(Tf) ? null : Tf >= 80 ? U.heatIndex(Tf, RH) : Tf <= 50 ? U.windChill(Tf, V) : Tf;
  const HEATY = /heat|cold|freez|frost|wind chill|winter|snow|ice|blizzard/i;
  function hours(wx) {
    const h = wx.hourly; return h.time.map((t, i) => {
      const Tf = h.temperature_2m[i], RH = h.relative_humidity_2m[i], V = h.wind_speed_10m[i];
      return { t: t * 1000, T: Tf, RH, V, fl: feels(Tf, RH, V), cat: LIVE.feelsCat(Tf, RH, V), p: h.precipitation[i], pp: h.precipitation_probability[i], uv: h.uv_index[i] };
    }).filter(x => fin(x.T));
  }
  function stationNow(list) {
    const o = list && list[list.length - 1]; if (!o) return null;
    const Tf = U.cToF(o.c), V = fin(o.kmh) ? o.kmh * .621371 : 0;
    return { t: o.t, T: Tf, RH: o.rh, fl: feels(Tf, o.rh, V), cat: LIVE.feelsCat(Tf, o.rh, V), text: o.text };
  }
  function heatShell() {
    U.$("#hxBody").innerHTML = `
      <div class="dash-status" id="hxStatus">${skel(150)}</div>
      <div id="hxAlerts"></div>
      <div class="kpis" id="hxKpis">${skel(90)}</div>
      <div class="section-h"><div><h2>Temperature and feels-like</h2><p class="sub">The last 3 days and the next 7, hour by hour. Feels-like uses the National Weather Service heat index when it's 80°F or warmer and wind chill when it's 50°F or colder. Dots are readings from the Inner Harbor weather station.</p></div><span class="livetag"><span class="livedot"></span>Live</span></div>
      <div class="card"><div class="chartbox tall"><canvas id="hxChart" role="img" aria-label="Chart of temperature and feels-like temperature, past and forecast"></canvas></div>
        <details class="howto"><summary>See the numbers</summary><div class="tablewrap"><table id="hxTable"></table></div></details></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">Risky hours in the next 3 days</div><div id="hxRisk">${skel(120)}</div></div>
        <div class="card"><div class="label">Downtown versus the airport, last 36 hours</div><div class="chartbox"><canvas id="hxIsland" role="img" aria-label="Chart comparing Inner Harbor and BWI Airport temperatures"></canvas></div><p class="note" id="hxIslandNote"></p></div>
      </div>
      <div class="section-h"><div><h2>Next 7 days</h2></div></div>
      <div class="tablewrap"><table class="dash-table" id="hxWeek"><tbody><tr><td>${skel(200)}</td></tr></tbody></table></div>
      <div class="section-h"><div><h2>Where summer heat hits hardest</h2><p class="sub">The 10 neighborhoods with the hottest ground where people live, from satellite summers 2019–2025 (Baltimore Heat Atlas). On hot days these blocks heat up first and cool down last.</p></div><a href="#brief">City brief</a></div>
      <div class="tablewrap"><table class="dash-table" id="hxHot"><tbody><tr><td>${skel(200)}</td></tr></tbody></table></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">Stay safe</div><ul id="hxTips"></ul></div>
        <div class="card"><div class="label">Places to warm up or cool down</div><p id="hxCenters"></p><p><a class="btn small" href="#help/sec-places">Find the closest one</a> <a class="btn small alt" href="#plan">Plan my day</a></p></div>
      </div>
      <p class="note">Sources: ${ext("https://www.weather.gov/lwx/", "National Weather Service")} observations at the Inner Harbor (KDMH) and BWI Airport (KBWI) and alerts; ${ext("https://open-meteo.com/", "Open-Meteo")} hourly forecast and recent hours; Baltimore City Health Department Code Red and Code Blue declarations; Baltimore Heat Atlas. Heat index and wind chill use the official NWS formulas.</p>`;
  }
  function heatDraw() {
    const wx = F("wx10").value, ob = F("obs").value, AL = F("alerts").value || [], now = Date.now();
    const H = wx ? hours(wx) : [], next = H.filter(h => h.t > now);
    const hNow = H.filter(h => h.t <= now).pop() || next[0];
    const dmh = stationNow(ob?.dmh), bwi = stationNow(ob?.bwi);
    const fresh = dmh && now - dmh.t < 90 * 6e4 ? dmh : null;
    const cur = fresh || (hNow ? { ...hNow, model: true } : null);
    const red = LIVE.cityAlert("red"), blue = LIVE.cityAlert("blue");
    const n24 = next.filter(h => h.t <= now + D1);
    const hot = n24.some(h => h.T >= 80) || LIVE.season() === "summer";
    const ext24 = n24.length ? (hot ? n24.reduce((m, h) => h.fl > m.fl ? h : m) : n24.reduce((m, h) => h.fl < m.fl ? h : m)) : null;

    // ---- status ----
    if (cur) {
      const c = cur.cat || { t: "—", c: "var(--ink-3)", lvl: 0 };
      const head = red ? "Code Red: extreme heat in Baltimore" : blue ? "Code Blue: dangerous cold in Baltimore" :
        ["Comfortable outside", "Mind the weather today", "Take care outside", "Dangerous outside", "Extreme danger outside"][Math.min(4, c.lvl || 0)];
      const tip = red || blue ? `The city has declared ${red ? "Code Red" : "Code Blue"}${(red || blue).until ? " through " + new Date((red || blue).until + "T12:00").toLocaleDateString(LOC(), { weekday: "long", month: "long", day: "numeric" }) : ""}. ${red ? "Cooling centers are open; check on older neighbors." : "Warming centers and extra shelter beds are open. Shelter hotline: 443-984-9540."}` :
        c.kind === "heat" ? ["", "Warm and humid. Drink water.", "Hot. Rest in the shade and drink water often.", "Dangerous heat. Stay somewhere cool between 11 am and 6 pm.", "Extreme heat. Stay indoors somewhere cool."][c.lvl] || "Comfortable." :
        c.kind === "cold" ? ["Cool. A light jacket helps.", "Cold. Wear a warm coat.", "Freezing. Cover hands, ears and face.", "Dangerous cold. Limit time outside."][c.lvl] || "" : "Comfortable temperatures.";
      U.$("#hxStatus").innerHTML = `<div class="card dash-hero" style="--tone:${red || blue ? (red ? "var(--s5)" : "var(--cold)") : c.c}">
        <div class="dash-big"><b>${U.tF(cur.T)}</b><span>feels like ${U.tF(cur.fl)}</span></div>
        <div class="dash-msg"><div class="label"><span class="livedot"></span>${cur.model ? "Forecast model, central Baltimore" : "Inner Harbor weather station · " + ago(cur.t)}</div><h2>${esc(head)}</h2><p>${esc(tip)}</p>
        <p class="dash-pills">${pill((c.label || "Feels like") + ": " + c.t, c.c)}${red ? pill("Code Red in effect", "var(--s5)") : ""}${blue ? pill("Code Blue in effect", "var(--cold)") : ""}</p></div></div>`;
    } else if (F("wx10").err && F("obs").err) U.$("#hxStatus").innerHTML = `<div class="card"><h3>Reconnecting to the weather service</h3><p class="muted">This page tries again on its own.</p></div>`;

    const ha = AL.filter(a => HEATY.test(a.event || ""));
    U.$("#hxAlerts").innerHTML = ha.map(a => `<div class="card alert dash-alert"><div class="label">${I("alert", 18)}National Weather Service · until ${a.ends || a.expires ? when(Date.parse(a.ends || a.expires)) : "further notice"}</div><h3>${esc(a.event)}</h3><p>${esc(a.headline || "")}</p>${a.instruction ? `<details><summary>What to do</summary><p>${esc(a.instruction)}</p></details>` : ""}</div>`).join("");

    // ---- KPIs ----
    const today = wx ? wx.daily.time.findIndex((t, i) => t * 1000 <= now && (wx.daily.time[i + 1] ?? Infinity) * 1000 > now) : -1;
    const gap = dmh && bwi && Math.abs(dmh.t - bwi.t) < 75 * 6e4 ? dmh.T - bwi.T : null;
    const deg = d => !fin(d) ? "—" : (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(isC() ? d * 5 / 9 : d).toFixed(1) + "°";
    U.$("#hxKpis").innerHTML =
      kpi(dmh ? U.tF(dmh.T) : "—", "Inner Harbor now", dmh ? `Feels like ${U.tF(dmh.fl)} · ${ago(dmh.t)}` : "Station not reporting") +
      kpi(bwi ? U.tF(bwi.T) : "—", "BWI Airport now", bwi ? `Feels like ${U.tF(bwi.fl)} · ${ago(bwi.t)}` : "Station not reporting") +
      kpi(deg(gap), "Downtown vs. airport", fin(gap) ? (gap > .5 ? "Downtown is warmer: the urban heat island" : gap < -.5 ? "Downtown is cooler right now" : "About the same") : "Waiting for readings from the same hour") +
      kpi(today >= 0 ? `${U.tF(wx.daily.temperature_2m_max[today])} / ${U.tF(wx.daily.temperature_2m_min[today])}` : "—", "Today's high / low", "Forecast") +
      kpi(ext24 ? U.tF(ext24.fl) : "—", hot ? "Highest heat index, next 24 h" : "Lowest wind chill, next 24 h", ext24 ? when(ext24.t) + " · " + ext24.cat.t : "Waiting for the forecast") +
      kpi(today >= 0 && fin(wx.daily.uv_index_max[today]) ? Math.round(wx.daily.uv_index_max[today]) : "—", "UV index peak today", today >= 0 ? LIVE.uvCat(wx.daily.uv_index_max[today]).t : "");

    // ---- main chart + numbers ----
    if (H.length) {
      const min = now - 3 * D1, max = H[H.length - 1].t, cv = (a, k) => a.map(h => [h.t, tU(h[k])]);
      const ds = [line("Temperature", cv(H, "T"), U.cssVar("--link")), line("Feels like (NWS)", cv(H, "fl"), U.cssVar("--accent"), { borderDash: [6, 3] })];
      const st = (ob?.dmh || []).filter(o => o.t >= min).map(o => [o.t, tU(U.cToF(o.c))]);
      if (st.length) ds.push(line("Inner Harbor station", st, U.cssVar("--ink"), { showLine: false, pointRadius: 2.5, pointHoverRadius: 5 }));
      const lines = [], fl = H.map(h => h.fl), add = (y, v, t) => lines.push({ y: tU(y), color: U.cssVar(v), text: t });
      const fmax = Math.max(...fl), fmin = Math.min(...fl);
      if (fmax >= 85) add(90, "--s2", `Heat index ${U.tF(90)}: extreme caution`); if (fmax >= 96) add(103, "--s4", `Heat index ${U.tF(103)}: danger`);
      if (fmin <= 40) add(32, "--cold", `Wind chill ${U.tF(32)}: freezing`); if (fmin <= 24) add(13, "--s5", `Wind chill ${U.tF(13)}: Code Blue level`);
      const vals = ds.flatMap(d => d.data.map(p => p.y)), lo = Math.min(...vals, ...lines.map(l => l.y + 4)), hi = Math.max(...vals, ...lines.map(l => l.y - 4));
      chart("hxChart", "line", ds, { min, max, lines, yTitle: isC() ? "°C" : "°F", fmt: v => Math.round(v) + "°", yMin: Math.floor((lo - 3) / 5) * 5, yMax: Math.ceil((hi + 3) / 5) * 5 });
      U.$("#hxTable").innerHTML = `<thead><tr><th>Time</th><th>Temperature</th><th>Feels like</th><th>Humidity</th><th>Wind</th><th>Rain chance</th></tr></thead><tbody>${H.filter(h => h.t > now - D1 && hourOf(h.t) % 3 === 0).map(h => `<tr><td>${when(h.t)}</td><td>${U.tF(h.T)}</td><td>${U.tF(h.fl)}</td><td>${fin(h.RH) ? Math.round(h.RH) + "%" : "—"}</td><td>${fin(h.V) ? (isC() ? Math.round(h.V * 1.609) + " km/h" : Math.round(h.V) + " mph") : "—"}</td><td>${h.t > now && fin(h.pp) ? h.pp + "%" : ""}</td></tr>`).join("")}</tbody>`;

      // ---- risky spans ----
      const spans = []; let cur2 = null;
      next.filter(h => h.t <= now + 3 * D1).forEach(h => {
        const risky = (h.cat?.lvl || 0) >= 2;
        if (risky && cur2 && cur2.kind === h.cat.kind && h.t - cur2.end <= 36e5) { cur2.end = h.t; if (cur2.kind === "heat" ? h.fl > cur2.ext.fl : h.fl < cur2.ext.fl) cur2.ext = h; if (h.cat.lvl > cur2.cat.lvl) cur2.cat = h.cat; }
        else if (risky) { cur2 = { kind: h.cat.kind, start: h.t, end: h.t, ext: h, cat: h.cat }; spans.push(cur2); }
        else cur2 = null;
      });
      U.$("#hxRisk").innerHTML = spans.length ? `<ul class="risk">${spans.slice(0, 6).map(s => `<li><span class="rdot" style="background:${s.cat.c}"></span><div><b>${esc(when(s.start))} – ${esc(s.end - s.start < D1 && dateKey(s.start) === dateKey(s.end) ? T(s.end + 36e5, { hour: "numeric" }) : when(s.end + 36e5))}</b><span>${s.kind === "heat" ? "Heat index up to" : "Wind chill down to"} ${U.tF(s.ext.fl)} · ${esc(s.cat.t)}</span></div></li>`).join("")}</ul>` :
        `<p class="ok-line">${I("check", 18)} No dangerous heat or cold in the next 3 days.</p>`;

      // ---- week table ----
      const d = wx.daily, rows = d.time.map((t, i) => ({ t: t * 1000, i })).filter(r => r.t + D1 > now).slice(0, 7);
      U.$("#hxWeek").innerHTML = `<thead><tr><th>Day</th><th>Sky</th><th>High</th><th>Low</th><th>Feels like</th><th>UV</th><th>Rain</th><th>Risk</th></tr></thead><tbody>${rows.map(({ t, i }) => {
        const dh = H.filter(h => dateKey(h.t) === dateKey(t + 12 * 36e5)); if (!dh.length) return "";
        const worst = dh.reduce((m, h) => (h.cat?.lvl || 0) > (m.cat?.lvl || 0) ? h : m, dh[0]);
        const mx = Math.max(...dh.map(h => h.fl)), mn = Math.min(...dh.map(h => h.fl));
        return `<tr><td><b>${esc(i === today ? "Today" : T(t + 12 * 36e5, { weekday: "long" }))}</b><br><small class="muted">${esc(T(t + 12 * 36e5, { month: "short", day: "numeric" }))}</small></td><td>${esc(LIVE.WMO[d.weather_code[i]] || "—")}</td><td class="num">${U.tF(d.temperature_2m_max[i])}</td><td class="num">${U.tF(d.temperature_2m_min[i])}</td>
          <td class="num">${U.tF(mn)} to ${U.tF(mx)}</td><td class="num">${fin(d.uv_index_max[i]) ? Math.round(d.uv_index_max[i]) : "—"}</td><td class="num">${fin(d.precipitation_probability_max[i]) ? d.precipitation_probability_max[i] + "%" : "—"}${d.precipitation_sum[i] >= .01 ? `<br><small class="muted">${rain(d.precipitation_sum[i])}</small>` : ""}</td>
          <td>${worst.cat ? pill(worst.cat.t.replace(/ \(.*\)$/, "").replace(/\. .*$/, ""), worst.cat.c) : ""}</td></tr>`; }).join("")}</tbody>`;
    }

    // ---- downtown vs airport ----
    if (ob && (ob.dmh.length || ob.bwi.length)) {
      const min = now - 36 * 36e5, max = now, cv = a => a.filter(o => o.t >= min).map(o => [o.t, tU(U.cToF(o.c))]);
      chart("hxIsland", "line", [line("Inner Harbor (downtown)", cv(ob.dmh), U.cssVar("--accent"), { pointRadius: 2 }), line("BWI Airport", cv(ob.bwi), U.cssVar("--link"))],
        { min, max, yTitle: isC() ? "°C" : "°F", fmt: v => v.toFixed(1) + "°", now: false });
      const pairs = ob.dmh.filter(o => o.t >= min).map(o => { const b = ob.bwi.reduce((m, x) => !m || Math.abs(x.t - o.t) < Math.abs(m.t - o.t) ? x : m, null); return b && Math.abs(b.t - o.t) < 45 * 6e4 ? (o.c - b.c) * 9 / 5 : null; }).filter(fin);
      const avg = pairs.length ? pairs.reduce((s, v) => s + v, 0) / pairs.length : null, mx = pairs.length ? Math.max(...pairs) : null;
      U.$("#hxIslandNote").textContent = fin(avg) ? `Over the last 36 hours downtown averaged ${deg(avg)} ${avg >= 0 ? "warmer" : "cooler"} than the airport${mx > .5 ? `, and up to ${deg(mx)} warmer at times` : ""}. Pavement, brick and fewer trees keep the city hotter, especially at night.` : "Pavement, brick and fewer trees keep the city hotter than the airport, especially at night.";
    }

    // ---- neighborhoods ----
    const A = APP.data;
    if (A && A.csa) {
      const top = A.csa.filter(c => fin(c.lst_popw_c)).sort((a, b) => b.lst_popw_c - a.lst_popw_c).slice(0, 10);
      U.$("#hxHot").innerHTML = `<thead><tr><th>#</th><th>Neighborhood</th><th>Summer ground temperature</th><th>Tree cover</th><th>Nearest cooling center</th><th>Residents</th></tr></thead><tbody>${top.map((c, i) => `<tr><td class="num">${i + 1}</td><td><a href="#nb/${encodeURIComponent(c.name)}">${esc(c.name)}</a></td><td class="num">${U.tC(c.lst_popw_c)}</td><td class="num">${fin(c.pct_tree) ? Math.round(c.pct_tree) + "%" : "—"}</td><td class="num">${fin(c.dist_cool_km) ? U.dist(c.dist_cool_km) : "—"}</td><td class="num">${fin(c.pop2020) ? Math.round(c.pop2020).toLocaleString() : "—"}</td></tr>`).join("")}</tbody>`;
      const cen = A.centers || {}, win = LIVE.season() === "winter";
      const nC = (win ? cen.winter?.sites : cen.cooling)?.length || 0;
      U.$("#hxCenters").textContent = !nC ? "Call 311 to find an open cooling or warming center." : win ? `${nC} warming centers and shelters are in the city's plan for this winter. They open when the city activates winter shelter; call 311 or the shelter hotline, 443-984-9540, to check.` : `${nC} cooling centers are listed for this summer: libraries, senior centers and rec centers. Extra hours apply on Code Red days; call 311 to confirm.`;
    }
    const coldTips = ["Dress in layers and cover your head, hands and face.", "Never heat your home with a stove, oven or grill. Carbon monoxide kills.", "No heat at home? From October 1 to April 30 rented homes must stay at least 70°F in main rooms. Tell your landlord in writing and call 311.", "Check on older neighbors and bring pets inside."];
    const heatTips = ["Drink water before you feel thirsty; skip alcohol and sugary drinks.", "Do outdoor work and exercise before 10 am or after 6 pm.", "Never leave children or pets in a parked car, even for a minute.", "Check on older neighbors twice a day on Code Red days."];
    U.$("#hxTips").innerHTML = (hot ? heatTips : coldTips).map(t => `<li>${esc(t)}</li>`).join("") + `<li>Signs of ${hot ? "heat stroke (hot skin, confusion, fainting)" : "hypothermia (shivering stops, confusion, slurred speech)"}: call <a href="tel:911">911</a>.</li>`;
  }

  const startHarbor = wire("harbor", ["tide", "nwps", "streams", "wx10", "alerts"], harborDraw);
  const startHeat = wire("heat", ["wx10", "obs", "alerts", "city"], heatDraw);
  return {
    h: { T, when, day, hourOf, dateKey, fin, esc, pill, ago, skel, ext, kpi, chart, line, wire, isC, lv, catOf, FCAT, feels },
    views: {
      harbor: { init() { harborShell(); }, show() { startHarbor(); setTimeout(() => hbMap && hbMap.invalidateSize(), 120); }, unit() { harborDraw(); }, reload() { harborDraw(); } },
      heat: { init() { heatShell(); }, show() { startHeat(); }, unit() { heatDraw(); }, reload() { heatDraw(); } },
    },
  };
})();
