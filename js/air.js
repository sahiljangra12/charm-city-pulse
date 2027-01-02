/* AIR: the people's version of Baltimore Air (https://sahiljangra12.github.io/Baltimore-air/).
   Plain words for residents: is the air OK, who should take it easy, the best time to go out,
   the next 5 days, the monitors near you and what to do on bad-air days.
   Monitors: Baltimore Air's hourly EPA AirNow archive (falls back to this site's AirNow feed).
   Forecast: CAMS via Open-Meteo, for the saved address or central Baltimore. */
const AIR = (() => {
  const F = id => LIVE.feeds[id];
  const TZ = "America/New_York";
  const BA = "https://sahiljangra12.github.io/Baltimore-air/";
  const S = { model: null, mons: null, at: null, map: null, layer: null, timer: null };
  const tile = (icon, color, size = 22) => `<span class="tile" style="--tc:${color}">${I(icon, size)}</span>`;
  const here = () => { const l = U.store.get("loc", null); return l ? { lat: l.lat, lon: l.lon, label: (l.label || "").split(",")[0], saved: true } : { lat: LIVE.CENTER[0], lon: LIVE.CENTER[1], label: "", saved: false }; };
  const lvlOf = a => a == null ? 0 : a <= 50 ? 0 : a <= 100 ? 1 : a <= 150 ? 2 : a <= 200 ? 3 : a <= 300 ? 4 : 5;
  const fmtH = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric" });
  const hourOf = ms => +new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(ms) % 24;
  const dayKey = ms => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(ms);
  const H = ms => new Date(ms).toLocaleTimeString(LOC(), { hour: "numeric", timeZone: TZ });
  const dayName = (ms, i) => i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(ms).toLocaleDateString(LOC(), { weekday: "long", timeZone: TZ });

  const ANSWER = [
    ["The air is clean", "A great time to be outside."],
    ["The air is OK", "Fine for most people. If you are very sensitive to air pollution, take it a little easier."],
    ["Take it easy if you are sensitive", "Kids, older adults, and people with asthma, lung or heart disease should cut back on long or hard activity outside."],
    ["The air is unhealthy", "Everyone should take it easy outside. Sensitive groups should move activities indoors."],
    ["The air is very unhealthy", "Limit time outside. Sensitive groups should stay inside."],
    ["Hazardous air: stay inside", "Everyone should avoid going outside. Keep windows closed."],
  ];
  // who, icon, sensitivity (0 everyone, 1 sensitive, 2 most sensitive), extra advice when air is not good
  const PEOPLE = [
    ["Everyone", "users", 0, ""],
    ["Kids and teens", "ball", 1, "Kids breathe faster and play hard. Swap long games outside for shorter ones."],
    ["Older adults", "walk", 1, "Take walks in the morning, when air is usually cleaner."],
    ["Asthma or lung disease", "wind", 2, "Keep your rescue inhaler with you and follow your asthma action plan."],
    ["Heart disease", "heart", 2, "Watch for chest pain, a racing heart, shortness of breath or unusual tiredness."],
    ["Pregnant", "hands", 1, "Fine particles can affect pregnancy. Take it easier outside."],
    ["Outdoor workers", "shovel", 1, "Take more breaks, and ask about an N95 mask on smoky days."],
    ["Runners and athletes", "run", 1, "Run early in the morning or move your workout indoors."],
  ];
  const STEP = [[0, 0, 0, 1, 2, 3], [0, 0, 1, 2, 3, 3], [0, 1, 2, 2, 3, 3]];
  const DO = [["Go ahead", "var(--s0)", "check"], ["Take it easy", "var(--s2)", "clock"], ["Limit time outside", "var(--s3)", "alert"], ["Stay inside", "var(--s4)", "home"]];
  const POLS = [
    ["us_aqi_pm2_5", "pm25", "Tiny particles (PM2.5)", "Smoke, soot and exhaust so small they reach deep into your lungs and blood.", "droplet"],
    ["us_aqi_ozone", "o3", "Ozone (smog)", "Forms when sunlight cooks car and factory fumes. Worst on hot, sunny afternoons.", "sun"],
    ["us_aqi_nitrogen_dioxide", "no2", "Nitrogen dioxide (NO₂)", "Comes mostly from traffic. Highest next to highways and busy roads.", "car"],
  ];
  const word3 = a => a == null ? ["No reading", "var(--ink-3)"] : a <= 50 ? ["Low", "var(--s0)"] : a <= 100 ? ["Medium", "var(--s2)"] : ["High", "var(--s4)"];
  const TIPS = [
    ["home", "var(--link)", "Close windows and doors", "If you have air conditioning, run it on recirculate."],
    ["wind", "var(--s0)", "Clean the air inside", "A HEPA air purifier, or a low-cost box fan with a MERV-13 filter taped to the back, takes out most particles."],
    ["run", "var(--accent)", "Exercise early or indoors", "Ozone is lowest in the early morning. Smoke can last all day, so move workouts inside."],
    ["car", "var(--s3)", "Stay away from busy roads", "Walk and play on side streets and in parks, not next to highways like I-83, I-95 or I-695."],
    ["alert", "var(--s4)", "Wildfire smoke? Wear an N95", "Cloth and surgical masks don't stop smoke particles. A well-fitted N95 does."],
    ["users", "#6b4c9a", "Check on neighbors", "Older neighbors and people with asthma or heart disease may need help or a ride."],
  ];

  // ---------- data ----------
  async function loadModel() {
    const p = here(), tz = encodeURIComponent(TZ), v = "us_aqi,us_aqi_pm2_5,us_aqi_ozone,us_aqi_nitrogen_dioxide";
    const j = await U.getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat}&longitude=${p.lon}&current=${v}&hourly=${v}&forecast_days=5&timeformat=unixtime&timezone=${tz}`);
    j.t = j.hourly.time.map(x => x * 1000); return j;
  }
  async function loadMons() {
    try {
      const m = await U.getJSON(BA + "data/stations_7d.json?v=" + Math.floor(Date.now() / 300000), { cache: "no-store" });
      const t = m.hours.map(h => Date.parse(h.replace("Z", ":00Z")));
      let li = -1; m.stations.forEach(s => ["pm25_aqi", "o3_aqi", "no2_aqi"].forEach(k => { const a = s.series[k]; if (a) for (let i = a.length - 1; i > li; i--) if (a[i] != null) { li = i; break; } }));
      if (li < 0) throw new Error("empty");
      const out = m.stations.map(s => {
        for (let i = li; i >= Math.max(0, li - 3); i--) {
          const r = {}; [["pm25", "PM2.5"], ["o3", "Ozone"], ["no2", "NO₂"], ["pm10", "PM10"]].forEach(([k, lab]) => { const v = s.series[k + "_aqi"]?.[i]; if (v != null) r[lab] = v; });
          if (Object.keys(r).length) return { name: s.name, lat: s.lat, lon: s.lon, agency: s.agency, readings: r, aqi: Math.max(...Object.values(r)), time: t[i] + 3600e3 };
        }
        return null;
      }).filter(Boolean);
      return { list: out, src: "ba" };
    } catch (e) {
      const a = await F("airnow").get().catch(() => []);
      return { list: (a || []).map(s => ({ name: s.name, lat: s.lat, lon: s.lon, readings: Object.fromEntries(Object.entries(s.readings).map(([k, r]) => [k, r.aqi])), aqi: s.aqi, time: s.time ? +new Date(s.time) : null })), src: "airnow" };
    }
  }
  const locKey = () => { const p = here(); return p.lat.toFixed(3) + "," + p.lon.toFixed(3); };
  async function refresh() {
    S.key = locKey();
    const [m, mons] = await Promise.allSettled([loadModel(), loadMons()]);
    if (m.status === "fulfilled") S.model = m.value;
    if (mons.status === "fulfilled") S.mons = mons.value;
    S.at = Date.now();
    draw();
  }

  // ---------- helpers ----------
  function nowReading() {
    const p = here(), list = (S.mons?.list || []).map(s => ({ ...s, km: U.km([p.lon, p.lat], [s.lon, s.lat]) })).sort((a, b) => a.km - b.km);
    const near = list.find(s => s.km < 25);
    if (near) { const dom = Object.entries(near.readings).sort((a, b) => b[1] - a[1])[0][0]; return { aqi: Math.round(near.aqi), mon: near, dom, list }; }
    const c = S.model?.current; if (!c) return { aqi: null, list };
    const d = POLS.map(([k, , n]) => [n, c[k] ?? -1]).sort((a, b) => b[1] - a[1])[0][0];
    return { aqi: c.us_aqi, mon: null, dom: d, list };
  }
  function i0() { const t = S.model.t, n = Date.now(); let i = t.findIndex(x => x > n); return Math.max(0, (i < 0 ? t.length : i) - 1); }
  function bestWindow(day) {
    const W = F("weather").value, rain = {}; if (W) W.hourly.time.forEach((t, k) => rain[+new Date(t)] = W.hourly.precipitation_probability[k] ?? 0);
    const t = S.model.t, a = S.model.hourly.us_aqi, now = Date.now(), cand = [];
    for (let k = 0; k < t.length - 1; k++) {
      if (dayKey(t[k]) !== day || t[k] < now - 3.6e6) continue;
      const h = hourOf(t[k]); if (h < 7 || h > 19) continue;
      if (a[k] == null || a[k + 1] == null) continue;
      const r = Math.max(rain[t[k]] ?? 0, rain[t[k + 1]] ?? 0);
      cand.push({ k, aqi: (a[k] + a[k + 1]) / 2, score: (a[k] + a[k + 1]) / 2 + (r >= 50 ? 40 : r * .2), rain: r });
    }
    if (!cand.length) return null;
    cand.sort((x, y) => x.score - y.score);
    const best = cand[0], worst = Math.max(...cand.map(c => c.aqi));
    return { ...best, start: t[best.k], end: t[best.k] + 2 * 3.6e6, allGood: worst <= 50 };
  }

  // ---------- drawing ----------
  function draw() {
    const el = U.$("#airBody"); if (!el) return;
    const p = here(), R = nowReading(), L = lvlOf(R.aqi), ac = LIVE.aqiCat(R.aqi), [title, sub] = R.aqi == null ? ["Checking the air", ""] : ANSWER[L];
    haze(R.aqi);
    const where = p.saved ? `<span>Near </span><b>${U.esc(p.label || "your address")}</b>` : `<span>Central Baltimore</span>`;
    const src = R.mon ? `<span>Measured by the EPA monitor at </span><b>${U.esc(R.mon.name)}</b><span>, </span><b>${U.dist(R.mon.km)}</b><span> away</span>${R.mon.time ? `<span>, </span><b>${H(R.mon.time)}</b>` : ""}<span>.</span>`
      : `<span>Estimated by a forecast model (no EPA monitor reporting nearby).</span>`;
    const parts = [];
    // 1 — the answer
    parts.push(`<div class="air-answer card" style="--ac:${ac.c}">
      <div class="air-gauge" id="airGauge"></div>
      <div class="air-say"><div class="air-where">${I("pin", 16)} ${where} <a href="#place">Change</a></div>
        <h2>${title}</h2><p class="air-sub">${sub}</p>
        <div class="air-tags"><span class="pill"><span class="dot" style="background:${ac.c}"></span>${U.esc(ac.t)}</span>${R.dom ? `<span class="pill"><span>Main pollutant:</span> <span>${U.esc(R.dom)}</span></span>` : ""}</div>
        <p class="note">${src}</p>
        <div class="cta"><a class="xbtn solid" href="#air/sec-air-who"><span>Is it OK for me?</span></a><a class="xbtn" href="#alerts"><span>Get bad-air alerts</span></a></div></div></div>`);
    // 2 — who
    parts.push(`<div class="section-h" id="sec-air-who"><div><h2>Is it OK for me?</h2><p class="sub">What the air means right now for different people.</p></div></div>
      <div class="air-people">${PEOPLE.map(([who, ic, s, extra]) => { const d = STEP[s][L], [w, c, dic] = DO[d];
        return `<div class="air-person" style="--pc:${c}">${tile(ic, c)}<div><b>${who}</b><span class="air-do">${I(dic, 15)}<span>${w}</span></span>${d > 0 && extra ? `<small>${extra}</small>` : ""}</div></div>`; }).join("")}</div>`);
    if (S.model) {
      const M = S.model, k0 = i0();
      // 3 — best time
      const today = dayKey(Date.now()), tom = dayKey(Date.now() + 864e5), bt = bestWindow(today), bm = bestWindow(tom);
      const line = (lab, b) => !b ? `<div class="air-best"><b>${lab}</b><span class="muted">Not enough daytime hours left to compare.</span></div>`
        : `<div class="air-best">${tile(b.allGood ? "check" : "clock", LIVE.aqiCat(b.aqi).c)}<div><b>${lab}</b>${b.allGood ? `<span>The air stays good all day. Any time is fine.</span>` : `<span>Best time:</span> <b class="air-time">${H(b.start)} – ${H(b.end)}</b> <span class="pill"><span class="dot" style="background:${LIVE.aqiCat(b.aqi).c}"></span>${LIVE.aqiCat(b.aqi).t}</span>`}</div></div>`;
      const oz = M.hourly.us_aqi_ozone.slice(k0, k0 + 24), ozPeak = Math.max(...oz.filter(v => v != null));
      parts.push(`<div class="section-h"><div><h2>Best time to be outside</h2><p class="sub">From the air forecast between 7 AM and 9 PM, avoiding rainy hours.</p></div><a href="#plan">Plan my day</a></div>
        <div class="grid g2">${line("Today", bt)}${line("Tomorrow", bm)}</div>
        ${ozPeak > 50 ? `<p class="note" style="display:flex;gap:8px;align-items:center">${I("sun", 16)}<span>Ozone builds up on sunny afternoons, so mornings are usually cleaner.</span></p>` : ""}`);
      // 4 — next 24 hours
      const seg = M.hourly.us_aqi.slice(k0, k0 + 24), ts = M.t.slice(k0, k0 + 24);
      parts.push(`<div class="section-h"><div><h2>Next 24 hours</h2><p class="sub">Each bar is one hour. Taller and redder means worse air.</p></div></div>
        <div class="card"><div class="air-strip">${seg.map((v, k) => `<i title="${H(ts[k])}: ${LIVE.aqiCat(v).t}" style="--h:${Math.max(10, Math.min(100, (v ?? 0) / 1.5))}%;--c:${LIVE.aqiCat(v).c};--d:${k * 30}ms"></i>`).join("")}</div>
        <div class="air-axis">${ts.map((t, k) => `<span>${k % 4 === 0 ? H(t) : ""}</span>`).join("")}</div>
        <div class="tl-legend"><span><span class="dot" style="background:#1e9e5a"></span>Good</span><span><span class="dot" style="background:#e3a900"></span>OK</span><span><span class="dot" style="background:#ef7d16"></span>Sensitive groups take it easy</span><span><span class="dot" style="background:#d6283b"></span>Unhealthy</span></div></div>`);
      // 5 — next 5 days
      const days = new Map();
      M.t.forEach((t, k) => { if (t < Date.now() - 3.6e6) return; const d = dayKey(t), v = M.hourly.us_aqi[k]; if (v == null) return; const o = days.get(d) || { a: -1 }; if (v > o.a) { o.a = v; o.t = t; o.dom = POLS.map(([pk, , n]) => [n, M.hourly[pk][k] ?? -1]).sort((x, y) => y[1] - x[1])[0][0]; } days.set(d, o); });
      const when = t => { const h = hourOf(t); return h < 5 ? "overnight" : h < 12 ? "in the morning" : h < 18 ? "in the afternoon" : "in the evening"; };
      parts.push(`<div class="section-h"><div><h2>Next 5 days</h2><p class="sub">The worst hour of each day, from the air forecast.</p></div></div>
        <div class="air-days">${[...days.values()].slice(0, 5).map((o, i) => { const c = LIVE.aqiCat(o.a); return `<div class="air-day" style="--dc:${c.c}"><span class="air-dname">${dayName(o.t, i)}</span><span class="air-dot"></span><b>${c.t}</b><small>${lvlOf(o.a) === 0 ? "Good all day" : `<span>${o.dom}</span> · <span>${when(o.t)}</span>`}</small></div>`; }).join("")}</div>`);
      // 6 — what's in the air
      const cur = M.current;
      const domK = POLS.map(([k]) => [k, cur[k] ?? -1]).sort((a, b) => b[1] - a[1])[0][0];
      parts.push(`<div class="section-h"><div><h2>What's in the air</h2><p class="sub">The three pollutants that matter most in Baltimore, right now.</p></div></div>
        <div class="grid g3">${POLS.map(([k, , n, d, ic]) => { const [w, c] = word3(cur[k]); return `<div class="card air-pol${k === domK && cur[k] > 0 ? " main" : ""}" style="--pc:${c}">${k === domK && cur[k] > 0 ? `<span class="air-main">Today's main one</span>` : ""}<div class="air-polh">${tile(ic, c)}<b>${n}</b></div><div class="air-level"><span class="dot" style="background:${c}"></span>${w}</div><p class="muted">${d}</p></div>`; }).join("")}</div>`);
    }
    // 7 — monitors near you
    const mons = R.list.slice(0, 6);
    parts.push(`<div class="section-h"><div><h2>Air monitors near you</h2><p class="sub">Official EPA and Maryland monitors, closest first. Updated every hour.</p></div><a href="#map">Open the map</a></div>
      <div class="grid air-mons"><div class="place-list">${mons.length ? mons.map(s => { const c = LIVE.aqiCat(s.aqi); return `<div class="place"><span class="air-num" style="--c:${c.c}">${Math.round(s.aqi)}</span><div><b>${U.esc(s.name)}</b><small><span class="dot" style="background:${c.c}"></span> ${U.esc(c.t)}</small></div><span class="go"><span>${U.dist(s.km)}</span></span></div>`; }).join("") : `<div class="skeleton" style="height:70px"></div>`}</div>
      <div class="mapbox short" id="airMap"></div></div>`);
    // 8 — what to do
    parts.push(`<div class="section-h"><div><h2>Protect yourself on bad-air days</h2><p class="sub">Simple steps that make a real difference.</p></div></div>
      <div class="place-list air-tips">${TIPS.map(([ic, c, t, d]) => `<div class="place">${tile(ic, c)}<div><b>${t}</b><small>${d}</small></div></div>`).join("")}
      <div class="callrow urgent">${tile("phone", "var(--red)")}<div><b>Trouble breathing or chest pain?</b><small>Call 911 right away.</small></div><a class="btn small" href="tel:911">Call 911</a></div></div>`);
    // 9 — more
    parts.push(`<div class="card air-more"><div>${tile("chart", "var(--accent)")}</div><div><h3>Want every number?</h3><p class="muted">Baltimore Air, the research version of this page, has all six pollutants, a live monitor map you can replay, three months of patterns and a check of how accurate the forecast is.</p></div>
      <a class="btn" href="${BA}" target="_blank" rel="noopener">Open Baltimore Air ${I("ext", 14)}</a></div>
      <p class="note">Sources: U.S. EPA AirNow (monitors, hourly), Copernicus Atmosphere Monitoring Service via Open-Meteo (forecast). Advice follows the EPA Air Quality Index guide. <span class="air-upd"><span>Updated</span> <span>${U.timeAgo(S.at)}</span></span></p>`);
    el.innerHTML = parts.join("");
    if (R.aqi != null) { const g = FX.gauge({ min: 0, max: 300, segs: [[50, "#1e9e5a"], [100, "#e3a900"], [150, "#ef7d16"], [200, "#d6283b"], [300, "#8f1d4a"]], label: "US AQI" }); U.$("#airGauge").appendChild(g); setTimeout(() => g.set(R.aqi), 120); }
    drawMap(R);
    U.$$(".air-people, .air-days, .air-tips, .grid.g3, .grid.g2", el).forEach(x => { x.classList.remove("stagger"); void x.offsetWidth; x.classList.add("stagger"); });
  }
  function drawMap(R) {
    const box = U.$("#airMap"); if (!box || typeof L === "undefined") return;
    if (S.map) { S.map.remove(); APP.maps.splice(APP.maps.indexOf(S.map), 1); S.map = null; }
    const m = APP.makeMap("airMap", { zoom: 10, scroll: false }); S.map = m;
    const p = here();
    L.circleMarker([p.lat, p.lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#3d7fb2", fillOpacity: 1 }).addTo(m).bindTooltip(p.saved ? "Your address" : "Central Baltimore");
    const pts = [[p.lat, p.lon]];
    R.list.slice(0, 15).forEach(s => {
      const c = LIVE.aqiCat(s.aqi);
      L.marker([s.lat, s.lon], { icon: L.divIcon({ className: "", html: `<span class="air-mk" style="--c:${c.c}">${Math.round(s.aqi)}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
        .addTo(m).bindPopup(`<b>${U.esc(s.name)}</b><br>${U.esc(c.t)} · ${U.dist(s.km)} away<br>${Object.entries(s.readings).map(([k, v]) => `${U.esc(k)} ${Math.round(v)}`).join(", ")}`);
      if (s.km < 30) pts.push([s.lat, s.lon]);
    });
    if (pts.length > 1) m.fitBounds(pts, { padding: [24, 24], maxZoom: 11 });
    setTimeout(() => m.invalidateSize(), 120);
  }
  function haze(a) {
    const ph = U.$("#v-air .pagehead"); if (!ph) return;
    let h = ph.querySelector(".air-haze"); if (!h) { h = document.createElement("div"); h.className = "air-haze"; const bg = ph.querySelector(".banner-bg"); if (bg) bg.after(h); else ph.prepend(h); }
    const L = lvlOf(a); h.style.setProperty("--haze", ["#9fc7ff", "#f1dc8a", "#f0a24e", "#d7653c", "#9b3b55", "#6b2034"][L]);
    h.style.opacity = a == null ? 0 : Math.min(.7, .08 + Math.max(0, a - 25) / 220).toFixed(2);
  }

  const views = {
    air: {
      init() {
        refresh();
        F("weather").on(() => { if (APP.view === "air" && S.model) draw(); });
        S.timer = setInterval(() => { if (APP.view === "air" && !document.hidden) refresh(); }, 15 * 60000);
      },
      show() { if (S.at && (Date.now() - S.at > 10 * 60000 || S.key !== locKey())) refresh(); else if (S.at) draw(); },
      unit() { draw(); },
    },
  };
  return { views, refresh };
})();
