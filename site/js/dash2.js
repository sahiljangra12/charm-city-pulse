/* Live dashboards, part 2: the Live dashboards hub (#dashboards), Respiratory illness (#illness),
   City services / 311 (#cityservices) and Public safety (#safety). Shared chart and layout helpers come from js/dash.js;
   feeds (resp, sr311, safety) are defined in js/live.js. Every table here can be downloaded as CSV. */
const DASH2 = (() => {
  const { when, fin, esc, pill, ago, skel, ext, kpi, chart, line, wire } = DASH.h;
  const F = id => LIVE.feeds[id];
  const D1 = 864e5;
  const num = v => fin(v) ? Math.round(v).toLocaleString(LOC()) : "—";
  const pct = (v, d = 0) => fin(v) ? (v * 100).toFixed(d) + "%" : "—";
  const chg = (a, b) => fin(a) && fin(b) && b > 0 ? (a - b) / b : null;
  const chgTxt = c => !fin(c) ? "—" : (Math.abs(c) < .005 ? "" : c > 0 ? "+" : "−") + Math.abs(c * 100).toFixed(0) + "%";
  const days = d => !fin(d) ? "—" : d < 1 / 24 ? "under an hour" : d < 1 ? Math.round(d * 24) + " h" : d.toFixed(1) + " days";
  const utcDay = ms => new Date(ms).toLocaleDateString(LOC(), { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  const utcDate = ms => new Date(ms).toLocaleDateString(LOC(), { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
  const localDate = ms => new Date(ms).toLocaleDateString(LOC(), { timeZone: LIVE.TZ, month: "long", day: "numeric", year: "numeric" });
  const dayFmt = v => new Date(v).toLocaleDateString(LOC(), { timeZone: "UTC", month: "short", day: "numeric" });
  const monFmt = v => new Date(v).toLocaleDateString(LOC(), { timeZone: "UTC", month: "short" });
  const everyN = n => (min, max) => { const out = []; for (let t = min; t <= max + 1; t += n * D1) out.push(t); return out; };
  const monthTicks = (min, max) => { const out = [], d = new Date(min); d.setUTCDate(1); d.setUTCHours(12, 0, 0, 0); d.setUTCMonth(d.getUTCMonth() + 1); while (d.getTime() <= max) { out.push(d.getTime()); d.setUTCMonth(d.getUTCMonth() + 1); } return out; };
  const grp = r => { const k = Object.keys(r).find(k => k !== "n"); return { t: r[k], n: r.n }; };   // the CAST(... AS DATE) column is named by ArcGIS
  const trimA = a => (a || "").trim() || "Not assigned";
  const srName = t => String(t || "Other").replace(/^[A-Z]{2,4}-/, "");
  const cssv = v => U.cssVar(v);

  // ---------- tables with inline bars, and CSV downloads ----------
  const barCell = (v, max, txt, color = "var(--link)") => `<td class="barcell"><div class="hbar"><i style="width:${max > 0 && fin(v) ? Math.max(1.5, v / max * 100).toFixed(1) : 0}%;background:${color}"></i></div><span>${txt}</span></td>`;
  const table = (id, headers, rows) => { const el = U.$("#" + id); if (el) el.innerHTML = `<thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${headers.length}" class="muted">No records in this period.</td></tr>`}</tbody>`; };
  const CSV = {};
  const csvOf = (cols, rows) => [cols.map(c => U.csvCell(c[0])).join(","), ...rows.map(r => cols.map(c => U.csvCell(c[1](r))).join(","))].join("\n");
  const dl = (key, label = "Download CSV") => `<button class="btn small alt" data-dl2="${key}">${I("doc", 16)}<span>${label}</span></button>`;
  document.addEventListener("click", e => { const b = e.target.closest("[data-dl2]"); if (!b) return; const k = b.dataset.dl2; if (CSV[k]) U.download(`baltimore-${k}-${new Date().toISOString().slice(0, 10)}.csv`, CSV[k]()); });
  const sec = (title, sub, right = "") => `<div class="section-h"><div><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}</div>${right}</div>`;
  const errCard = (what) => `<div class="card"><h3>Reconnecting to ${what}</h3><p class="muted">The source isn't answering right now. This page tries again on its own.</p></div>`;

  // ---------- the list of dashboards (hub, Today strip, sub-navigation) ----------
  const LIST = [
    ["Environment", [
      ["heat", "thermo", "Heat and weather", "Heat index, wind chill, risky hours, downtown vs. the airport", "Every 5 to 15 minutes"],
      ["air", "wind", "Air quality", "Is the air OK, who should take it easy, the 5-day outlook", "Every 10 to 15 minutes"],
      ["harbor", "waves", "Harbor and flooding", "Harbor water level, flood forecast, stream gauges, rain", "Every 6 to 15 minutes"]]],
    ["Health", [
      ["illness", "hospital", "Respiratory illness", "Flu, COVID-19 and RSV in emergency rooms and wastewater", "Weekly, from CDC"]]],
    ["City", [
      ["cityservices", "building", "City services (311)", "What people report, where, and how fast the city closes requests", "Daily, from Open Baltimore"],
      ["safety", "alert", "Public safety", "Reported crime and 911 calls, compared with last year", "Daily, from Open Baltimore"]]],
  ];
  const ALLD = LIST.flatMap(g => g[1]);
  const KEYS = ALLD.map(d => d[0]);
  function subnav() {
    U.$$("[data-dash]").forEach(n => n.innerHTML = `<a href="#dashboards" data-s="dashboards">All dashboards</a>` + ALLD.map(([k, , t]) => `<a href="#${k}" data-s="${k}">${t}</a>`).join(""));
    const strip = U.$("#hDash"); if (strip) strip.innerHTML = ALLD.map(d => pvCard(d, false)).join("");
  }
  document.addEventListener("DOMContentLoaded", subnav);

  // =====================================================================================
  // HUB
  // =====================================================================================
  // ---------- live preview cards (Today strip and the Live hub share them) ----------
  const pvCard = ([k, ic, t, d, every], desc) => `<a class="pv" href="#${k}" data-pv="${k}"><div class="pv-h"><span class="tile">${I(ic)}</span><b>${t}</b><span class="livedot"></span></div>
    ${desc ? `<p class="pv-d">${d}</p>` : ""}<div class="pv-num"><span class="skeleton" style="display:inline-block;width:90px;height:30px"></span></div><div class="pv-sub">&nbsp;</div>
    <div class="pv-sp"></div><div class="pv-f"><span class="pv-lab"></span><span>${every}</span></div></a>`;
  function sparkSvg(vals, { color = "var(--link)", nowAt = null, lines = [] } = {}) {
    const v = vals.map(Number).filter(fin); if (v.length < 2) return "";
    const W = 300, H = 56, lo = Math.min(...v, ...lines), hi = Math.max(...v, ...lines, lo + 1e-9), pad = 4;
    const X = i => (i / (vals.length - 1) * W).toFixed(1), Y = y => (H - pad - (y - lo) / (hi - lo) * (H - 2 * pad)).toFixed(1);
    const pts = vals.map((y, i) => fin(+y) ? `${X(i)},${Y(+y)}` : null).filter(Boolean);
    const lastI = vals.map(Number).map(fin).lastIndexOf(true), dot = nowAt != null ? nowAt : lastI;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      ${lines.map(y => `<line x1="0" x2="${W}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--s3)" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`).join("")}
      <polygon points="0,${H} ${pts.join(" ")} ${W},${H}" fill="${color}" opacity=".13"/>
      <polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      ${nowAt != null ? `<line x1="${X(nowAt)}" x2="${X(nowAt)}" y1="0" y2="${H}" stroke="var(--ink-3)" stroke-width="1" vector-effect="non-scaling-stroke"/>` : ""}
      ${fin(+vals[dot]) ? `<circle cx="${X(dot)}" cy="${Y(+vals[dot])}" r="3.5" fill="${color}" stroke="var(--surface)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>` : ""}</svg>`;
  }
  const hourKey = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: LIVE.TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:00`; };
  function previews() {
    const P = {}, now = Date.now(), W = F("weather").value, A = F("air").value, Td = F("tide").value, R = F("resp").value, S = F("sr311lite").value, Sf = F("safetylite").value;
    if (W?.current) {
      const c = W.current, fc = LIVE.feelsCat(c.temperature_2m, c.relative_humidity_2m, c.wind_speed_10m), i0 = Math.max(0, W.hourly.time.findIndex(t => t >= hourKey(now)));
      P.heat = { num: U.tF(c.temperature_2m), sub: `Feels like ${U.tF(fc?.index)} · ${String(fc?.t || "").replace(/\. .*$/, "").replace(/ \(.*\)$/, "")}`, tone: fc?.c,
        sp: sparkSvg(W.hourly.temperature_2m.slice(i0, i0 + 25), { color: "var(--accent)", nowAt: 0 }), lab: "Next 24 hours" };
    }
    if (A?.current) {
      const a = A.current.us_aqi, c = LIVE.aqiCat(a), h = A.hourly || {}, i0 = Math.max(0, (h.time || []).findIndex(t => t >= hourKey(now)));
      P.air = { num: num(a), sub: `Air quality index · ${c.t}`, tone: c.c, sp: sparkSvg((h.us_aqi || []).slice(i0, i0 + 25), { color: c.c, nowAt: 0 }), lab: "Next 24 hours" };
    }
    if (Td?.obs?.length) {
      const l = Td.obs[Td.obs.length - 1], past = Td.obs.filter(p => p[0] >= now - D1 && p[0] % (30 * 6e4) < 6e4 * 6).map(p => p[1]);
      const fut = (Td.pred || []).filter(p => p[0] > l[0] && p[0] <= now + D1 && p[0] % (30 * 6e4) < 6e4 * 6).map(p => p[1]);
      P.harbor = { num: DASH.h.lv(l[1]), sub: l[1] >= 3.4 ? "Harbor level · minor flooding" : l[1] >= 2.5 ? "Harbor level · near flood stage" : "Harbor level · no flooding", tone: l[1] >= 3.4 ? "var(--s3)" : l[1] >= 2.5 ? "var(--s2)" : "var(--s0)",
        sp: sparkSvg([...past, ...fut], { nowAt: past.length - 1 }), lab: "Last 24 h and the tide ahead" };
    }
    if (R?.city?.length) {
      const c = R.city, r = c[c.length - 1], lv = r.ed_flu_level || "";
      P.illness = { num: (+r.percent_visits_influenza).toFixed(1) + "%", sub: `of ER visits were for flu · ${lv.toLowerCase()}${r.ed_trends_influenza ? ", " + r.ed_trends_influenza.toLowerCase() : ""}`, tone: LCOL[lv],
        sp: sparkSvg(c.slice(-16).map(x => +x.percent_visits_influenza), { color: "var(--accent)" }), lab: "Flu, last 16 weeks" };
    }
    if (S?.daily?.length) {
      const dd = S.daily.map(grp).filter(r => fin(r.t)).sort((a, b) => a.t - b.t), lt = S.latest ? new Date(S.latest) : null;
      const lastDay = lt ? Date.UTC(lt.getUTCFullYear(), lt.getUTCMonth(), lt.getUTCDate()) : Infinity, full = dd.filter(r => r.t < lastDay);
      const s1 = full.slice(-7).reduce((a, r) => a + r.n, 0), s0 = full.slice(-14, -7).reduce((a, r) => a + r.n, 0), c = chg(s1, s0);
      P.cityservices = { num: num(s1), sub: `311 requests in 7 days · ${chgTxt(c)} vs. week before`, tone: "var(--link)", sp: sparkSvg(full.map(r => r.n)), lab: "Requests per day, 30 days" };
    }
    if (Sf?.daily) {
      const L = Sf.latest, dayL = Date.UTC(new Date(L).getUTCFullYear(), new Date(L).getUTCMonth(), new Date(L).getUTCDate()), wk = Array(12).fill(0);
      Sf.daily.map(grp).forEach(r => { const i = Math.floor((dayL - r.t) / (7 * D1)); if (i >= 0 && i < 12) wk[11 - i] += r.n; });
      const c = chg(Sf.hom, Sf.homLY);
      P.safety = { num: num(Sf.hom), sub: `homicides this year · ${chgTxt(c)} vs. last year`, tone: fin(c) ? (c <= -.05 ? "var(--s0)" : c >= .05 ? "var(--s4)" : "var(--s2)") : "var(--line)", sp: sparkSvg(wk), lab: "Reported crimes per week, 12 weeks" };
    }
    return P;
  }
  function pvDraw() {
    const P = previews();
    U.$$("[data-pv]").forEach(el => { const p = P[el.dataset.pv]; if (!p) return;
      el.style.setProperty("--tone", p.tone || "var(--line)");
      el.querySelector(".pv-num").textContent = p.num; el.querySelector(".pv-sub").textContent = p.sub;
      el.querySelector(".pv-sp").innerHTML = p.sp; el.querySelector(".pv-lab").textContent = p.lab; });
  }
  const PVFEEDS = ["weather", "air", "tide", "resp", "sr311lite", "safetylite"];

  // =====================================================================================
  // HUB
  // =====================================================================================
  function hubShell() {
    U.$("#dbBody").innerHTML = LIST.map(([g, items]) => `${sec(g, "")}<div class="pvgrid hub">${items.map(d => pvCard(d, true)).join("")}</div>`).join("") + `
      <div class="grid g2" style="margin-top:26px">
        <div class="card"><h3>For residents</h3><p>Each dashboard opens with a plain answer: is it safe, what's coming, what to do. Numbers and charts follow for anyone who wants more. In an emergency, call <a href="tel:911">911</a>; for city services, call <a href="tel:311">311</a>.</p></div>
        <div class="card"><h3>For researchers and officials</h3><p>Every chart has a <b>See the numbers</b> table and most tables download as CSV. Each dashboard names its sources, and the <a href="#live">Live feeds</a> page shows whether every source is answering right now. Neighborhood indicators are under <a href="#explore">Explore</a> and <a href="#download">Download</a>.</p></div>
      </div>`;
  }

  // =====================================================================================
  // RESPIRATORY ILLNESS
  // =====================================================================================
  const LEVELS = ["Very Low", "Low", "Moderate", "High", "Very High"];
  const LCOL = { "Very Low": "var(--s0)", "Low": "var(--s1)", "Moderate": "var(--s2)", "High": "var(--s3)", "Very High": "var(--s4)" };
  const PATH = [["influenza", "flu", "Flu", "--accent"], ["covid", "covid", "COVID-19", "--link"], ["rsv", "rsv", "RSV", "--s0"]];
  const lvIdx = l => LEVELS.indexOf(l);
  function illShell() {
    U.$("#ilBody").innerHTML = `
      <div class="dash-status" id="ilStatus">${skel(150)}</div>
      <div class="kpis" id="ilKpis">${skel(90)}</div>
      ${sec("Emergency room visits in Baltimore City", "Share of all emergency department visits that were for flu, COVID-19 or RSV, week by week for the past year.", `<span class="livetag"><span class="livedot"></span>Weekly</span>`)}
      <div class="card"><div class="chartbox tall"><canvas id="ilChart" role="img" aria-label="Chart of the weekly share of emergency visits for flu, COVID-19 and RSV in Baltimore City"></canvas></div>
        <details class="howto"><summary>See the numbers</summary><div class="tablewrap"><table id="ilTable"></table></div><p>${dl("respiratory-ed-visits")}</p></details></div>
      ${sec("Virus levels in Maryland wastewater", "Wastewater shows infections early, including people who never see a doctor. Median virus level across Maryland's reporting treatment plants (CDC's wastewater viral activity level).", `<span class="livetag"><span class="livedot"></span>Weekly</span>`)}
      <div class="card"><div class="chartbox"><canvas id="ilWW" role="img" aria-label="Chart of median wastewater viral activity level in Maryland"></canvas></div>
        <div class="tablewrap" style="margin-top:12px;box-shadow:none"><table id="ilWWTable" class="dash-table"></table></div><p class="note" id="ilWWNote"></p></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">Protect yourself and others</div><ul>
          <li>Flu and COVID-19 shots are free with most insurance and at city clinics: see <a href="#health/sec-shots">Free shots</a>.</li>
          <li>Older adults and pregnant people can ask about the RSV vaccine; babies can get RSV protection too.</li>
          <li>Sick? Stay home if you can, wash your hands, and cover coughs.</li>
          <li>Trouble breathing, chest pain or confusion: call <a href="tel:911">911</a>.</li></ul></div>
        <div class="card"><div class="label">How to read this</div><ul>
          <li><b>Levels</b> (very low to very high) and <b>trends</b> are CDC's, comparing each virus with its own past seasons.</li>
          <li>Emergency visit trends are for the Baltimore area (Baltimore City and the five surrounding counties).</li>
          <li>Baltimore City's own treatment plants are not in CDC's public wastewater data right now, so the wastewater chart uses Maryland's reporting plants.</li></ul></div>
      </div>
      <p class="note">Sources: ${ext("https://www.cdc.gov/nssp/", "CDC National Syndromic Surveillance Program")} (emergency department visits, dataset rdmq-nq56); ${ext("https://www.cdc.gov/nwss/", "CDC National Wastewater Surveillance System")} (viral activity levels, dataset atcp-73re). CDC updates both weekly; numbers for recent weeks can be revised.</p>`;
  }
  function illDraw() {
    const R = F("resp").value;
    if (!R) { if (F("resp").err) U.$("#ilStatus").innerHTML = errCard("CDC"); return; }
    const c = R.city, last = c[c.length - 1], st = R.state[R.state.length - 1];
    const lv = p => last["ed_" + p + "_level"], tr = p => last["ed_trends_" + (p === "flu" ? "influenza" : p)];
    const pctv = (r, k) => r ? +r["percent_visits_" + k] : null;
    const worst = PATH.reduce((m, p) => lvIdx(lv(p[1])) > lvIdx(lv(m[1])) ? p : m, PATH[0]);
    const low = n => n === "Flu" ? "flu" : n;
    const rising = PATH.filter(p => /increas/i.test(tr(p[1]) || "")).map(p => low(p[2]));
    const head = lvIdx(lv(worst[1])) <= 1 ? "Respiratory illness is low in Baltimore" : `${worst[2]} is ${lv(worst[1]).toLowerCase()} in Baltimore`;
    const why = (rising.length ? `Emergency visits for ${rising.join(", ").replace(/, ([^,]*)$/, " and $1")} ${rising.length > 1 ? "are" : "is"} rising. ` : "No virus is rising right now. ") + `In the week ending ${utcDate(Date.parse(last.week_end + "Z"))}, ${pct(pctv(last, "influenza") / 100, 1)} of emergency visits in Baltimore City were for flu, ${pct(pctv(last, "covid") / 100, 1)} for COVID-19 and ${pct(pctv(last, "rsv") / 100, 1)} for RSV.`;
    const wwLast = R.ww.length ? R.ww.reduce((m, r) => r.week_end > m ? r.week_end : m, "") : "";
    const wwHot = [["SARS-CoV-2", "COVID-19"], ["Influenza A virus", "flu"], ["RSV", "RSV"]].map(([p, n]) => { const rows = R.ww.filter(r => r.week_end === wwLast && r.pathogen_target === p); const hi = rows.filter(r => /High/.test(r.site_wval_category || "")).length; return { n, hi, all: rows.length }; }).filter(x => x.all && x.hi / x.all >= .5);
    const wwNote = wwHot.length ? ` In Maryland wastewater, though, ${wwHot.map(x => `${x.n} is high or very high at ${x.hi} of ${x.all} plants`).join(" and ")}; wastewater often rises before people get sick.` : "";
    U.$("#ilStatus").innerHTML = `<div class="card dash-hero" style="--tone:${LCOL[lv(worst[1])] || "var(--line)"}"><div class="dash-big"><b>${pct(pctv(last, worst[0]) / 100, 1)}</b><span>of ER visits were for ${low(worst[2])}</span></div>
      <div class="dash-msg"><div class="label"><span class="livedot"></span>CDC, week ending ${esc(utcDay(Date.parse(last.week_end + "Z")))}</div><h2>${esc(head)}</h2><p>${esc(why + wwNote)}</p>
      <p class="dash-pills">${PATH.map(p => pill(`${p[2]}: ${lv(p[1]) || "No data"}${tr(p[1]) ? ", " + tr(p[1]).toLowerCase() : ""}`, LCOL[lv(p[1])] || "var(--ink-3)")).join("")}</p></div></div>`;
    U.$("#ilKpis").innerHTML = PATH.map(p => kpi(pct(pctv(last, p[0]) / 100, 2), `${p[2]}: share of ER visits`, `Maryland ${pct(pctv(st, p[0]) / 100, 2)} · ${esc(lv(p[1]) || "")}, ${esc((tr(p[1]) || "").toLowerCase())}`)).join("") +
      kpi(esc(utcDay(Date.parse(last.week_end + "Z")).replace(/^\w+, /, "")), "Latest week", "CDC updates weekly");
    const xs = r => Date.parse(r.week_end + "Z");
    chart("ilChart", "line", PATH.map(p => line(p[2], c.map(r => [xs(r), +r["percent_visits_" + p[0]]]).filter(v => fin(v[1])), cssv(p[3]), { pointRadius: 2, tension: .3 })),
      { min: xs(c[0]), max: xs(last), now: false, xticks: monthTicks, tickFmt: monFmt, titleFmt: v => "Week ending " + utcDay(v), yTitle: "% of emergency visits", fmt: v => v.toFixed(2) + "%", yMin: 0 });
    table("ilTable", ["Week ending", "Flu", "COVID-19", "RSV", "Flu level", "COVID-19 level", "RSV level"], [...c].reverse().map(r => `<tr><td>${esc(utcDay(xs(r)))}</td><td class="num">${r.percent_visits_influenza}%</td><td class="num">${r.percent_visits_covid}%</td><td class="num">${r.percent_visits_rsv}%</td><td>${esc(r.ed_flu_level || "")}</td><td>${esc(r.ed_covid_level || "")}</td><td>${esc(r.ed_rsv_level || "")}</td></tr>`));
    CSV["respiratory-ed-visits"] = () => csvOf([["week_end", r => r.week_end.slice(0, 10)], ["pct_ed_visits_flu", r => r.percent_visits_influenza], ["pct_ed_visits_covid", r => r.percent_visits_covid], ["pct_ed_visits_rsv", r => r.percent_visits_rsv], ["flu_level", r => r.ed_flu_level], ["covid_level", r => r.ed_covid_level], ["rsv_level", r => r.ed_rsv_level], ["geography", () => "Baltimore City"]], c);
    // wastewater
    const WWP = [["Influenza A virus", "Flu A", "--accent"], ["SARS-CoV-2", "COVID-19", "--link"], ["RSV", "RSV", "--s0"]];
    const med = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
    const series = WWP.map(([p, lab, col]) => {
      const by = {}; R.ww.filter(r => r.pathogen_target === p && fin(+r.site_wval)).forEach(r => (by[r.week_end.slice(0, 10)] = by[r.week_end.slice(0, 10)] || []).push(+r.site_wval));
      return { p, lab, col, pts: Object.entries(by).sort().map(([w, v]) => [Date.parse(w + "T00:00:00Z"), med(v), v.length]) };
    });
    if (series.some(s => s.pts.length)) {
      const all = series.flatMap(s => s.pts.map(p => p[0])), mn = Math.min(...all), mx = Math.max(...all);
      chart("ilWW", "line", series.map(s => line(s.lab, s.pts.map(p => [p[0], p[1]]), cssv(s.col), { pointRadius: 2, tension: .3 })),
        { min: mn, max: mx, now: false, xticks: monthTicks, tickFmt: monFmt, titleFmt: v => "Week ending " + utcDay(v), yTitle: "Median viral activity level", fmt: v => v.toFixed(2), yMin: 0 });
      const latestWeek = series.flatMap(s => s.pts.map(p => p[0])).reduce((a, b) => Math.max(a, b), 0);
      table("ilWWTable", ["Virus", "Plants reporting", "Median level", ...LEVELS], series.map(s => {
        const rows = R.ww.filter(r => r.pathogen_target === s.p && Date.parse(r.week_end.slice(0, 10) + "T00:00:00Z") === latestWeek);
        const cnt = l => rows.filter(r => r.site_wval_category === l).length; const p = s.pts.find(x => x[0] === latestWeek);
        return `<tr><td><b>${s.lab}</b></td><td class="num">${rows.length}</td><td class="num">${p ? p[1].toFixed(2) : "—"}</td>${LEVELS.map(l => `<td class="num">${cnt(l) || ""}</td>`).join("")}</tr>`; }));
      const counties = [...new Set(R.ww.filter(r => Date.parse(r.week_end.slice(0, 10) + "T00:00:00Z") === latestWeek).map(r => r.counties_served))].filter(Boolean).sort();
      U.$("#ilWWNote").textContent = `Week ending ${utcDate(latestWeek)}. Plants reporting serve: ${counties.join("; ") || "none listed"}. The level compares each plant with its own history; higher means more virus.`;
    } else U.$("#ilWWNote").textContent = "No Maryland wastewater results in the last few months.";
  }

  // =====================================================================================
  // CITY SERVICES (311)
  // =====================================================================================
  let srMap, srLayer, srType = null;
  function srShell() {
    U.$("#csBody").innerHTML = `
      <div class="dash-status" id="csStatus">${skel(150)}</div>
      <div class="kpis" id="csKpis">${skel(90)}</div>
      ${sec("Requests per day", "Problems reported to 311 each day over the last 60 days. Information calls and duplicate reports are left out.", `<span class="livetag"><span class="livedot"></span>Daily</span>`)}
      <div class="card"><div class="chartbox"><canvas id="csDaily" role="img" aria-label="Chart of 311 requests per day"></canvas></div></div>
      ${sec("What people report", "The most common requests in the last 30 days, how many are closed, and how long closed ones took.", dl("311-request-types"))}
      <div class="tablewrap"><table class="dash-table" id="csTypes"><tbody><tr><td>${skel(200)}</td></tr></tbody></table></div>
      ${sec("Still open", "Requests from the last 6 months that are not closed yet, by type.")}
      <div class="tablewrap"><table class="dash-table" id="csOpen"></table></div>
      ${sec("Map", "Where one type of request came from in the last 30 days (up to 2,000 points). Gold dots are still open.")}
      <div class="controls"><label for="csPick" class="muted" style="font-weight:600">Request type</label><select id="csPick"></select><span class="muted" id="csPickN"></span></div>
      <div class="mapbox short" id="csMap"></div>
      <div class="grid g2" style="margin-top:16px">
        <div><div class="section-h" style="margin-top:6px"><div><h3>By city agency</h3></div>${dl("311-agencies")}</div><div class="tablewrap"><table class="dash-table" id="csAgency"></table></div></div>
        <div><div class="section-h" style="margin-top:6px"><div><h3>By council district</h3></div>${dl("311-council-districts")}</div><div class="tablewrap"><table class="dash-table" id="csCouncil"></table></div></div>
      </div>
      ${sec("Neighborhoods with the most requests", "Last 30 days. Busy and populous neighborhoods report more, so compare with care.", dl("311-neighborhoods", "Download all neighborhoods"))}
      <div class="tablewrap"><table class="dash-table" id="csNbhd"></table></div>
      <div class="card" style="margin-top:16px"><div class="label">How to report a problem</div><p>Call <a href="tel:311">311</a>, use the Baltimore 311 app, or go to ${ext("https://311.baltimorecity.gov", "311.baltimorecity.gov")}. Keep your service request number to follow up.</p></div>
      <p class="note">Source: ${ext("https://data.baltimorecity.gov/", "Open Baltimore")}, 311 Customer Service Requests (current year), queried live. The city updates it about once a day. "Time to close" is the average time from report to closure for requests closed so far, so recent months look faster than they will once slow cases close. "App or online" counts requests that came through the 311 app, website and connected systems.</p>`;
    U.$("#csPick").onchange = e => { srType = e.target.value; srPoints(); };
  }
  function srDraw() {
    const v = F("sr311").value;
    if (!v) { if (F("sr311").err) U.$("#csStatus").innerHTML = errCard("Open Baltimore"); return; }
    const dd = v.daily.map(grp).filter(r => fin(r.t)).sort((a, b) => a.t - b.t);
    const lastDay = v.latest ? Date.UTC(new Date(v.latest).getUTCFullYear(), new Date(v.latest).getUTCMonth(), new Date(v.latest).getUTCDate()) : dd[dd.length - 1]?.t;
    const full = dd.filter(r => r.t < lastDay), w1 = full.slice(-7), w0 = full.slice(-14, -7);
    const s1 = w1.reduce((s, r) => s + r.n, 0), s0 = w0.reduce((s, r) => s + r.n, 0);
    const tot30 = v.types.reduce((s, r) => s + r.n, 0) || v.agency.reduce((s, r) => s + r.n, 0);
    const all30 = v.agency.reduce((s, r) => s + r.n, 0), closed30 = v.agencyClosed.reduce((s, r) => s + r.n, 0);
    const avgClose = closed30 ? v.agencyClosed.reduce((s, r) => s + r.n * (r.days || 0), 0) / closed30 : null;
    const open30 = v.councilOpen.reduce((s, r) => s + r.n, 0);
    const M = {}; v.method.forEach(r => M[r.MethodReceived] = r.n); const mAll = v.method.reduce((s, r) => s + r.n, 0);
    const phone = (M.Phone || 0) / mAll, app = ((M.API || 0) + (M.Web || 0) + (M.Email || 0)) / mAll;
    const c = chg(s1, s0);
    U.$("#csStatus").innerHTML = `<div class="card dash-hero" style="--tone:var(--link)"><div class="dash-big"><b>${num(s1)}</b><span>problems reported in 7 days</span></div>
      <div class="dash-msg"><div class="label"><span class="livedot"></span>Open Baltimore · newest request ${ago(v.latest)}</div><h2>${fin(c) ? (Math.abs(c) < .05 ? "About the same as the week before" : c > 0 ? `${chgTxt(c)} more than the week before` : `${chgTxt(c).replace("−", "")} fewer than the week before`) : "311 this week"}</h2>
      <p>In the 7 full days to ${esc(utcDate(w1[w1.length - 1]?.t || lastDay))}, residents and city crews logged ${num(s1)} requests. Of last month's ${num(all30)} requests, ${pct(closed30 / all30)} are closed, taking ${esc(days(avgClose))} on average.</p></div></div>`;
    U.$("#csKpis").innerHTML = kpi(num(s1), "Requests, last 7 days", `${chgTxt(c)} vs. the 7 days before`) + kpi(num(open30), "Still open", "From the last 30 days") +
      kpi(esc(days(avgClose)), "Average time to close", "Requests closed, last 30 days") + kpi(pct(closed30 / all30), "Closed so far", "Of the last 30 days' requests") +
      kpi(pct(phone), "Reported by phone", `${pct(app)} by app or online`) + kpi(num(all30), "Requests, last 30 days", `${v.types.length >= 40 ? "40+" : v.types.length} request types`);
    // daily chart
    const bar = (label, d, color) => ({ label, data: d.map(r => ({ x: r.t + 12 * 36e5, y: r.n })), backgroundColor: color, borderWidth: 0, borderRadius: 2, barPercentage: 1, categoryPercentage: .85 });
    if (dd.length) chart("csDaily", "bar", [bar("Requests", full, cssv("--link")), bar("Today so far (partial)", dd.filter(r => r.t >= lastDay), cssv("--ink-3"))].filter(d => d.data.length),
      { min: dd[0].t, max: lastDay + D1, now: false, xticks: everyN(7), tickFmt: dayFmt, titleFmt: v => utcDay(v), fmt: v => num(v) + " requests" });
    // types
    const TC = {}; v.typesClosed.forEach(r => TC[r.SRType] = r);
    const tmax = Math.max(...v.types.map(r => r.n));
    table("csTypes", ["Request", "Last 30 days", "Closed", "Average time to close"], v.types.slice(0, 25).map(r => { const k = TC[r.SRType];
      return `<tr><td title="${esc(r.SRType)}"><b>${esc(srName(r.SRType))}</b></td>${barCell(r.n, tmax, num(r.n))}<td class="num">${k ? pct(k.n / r.n) : "0%"}</td><td class="num">${esc(days(k?.days))}</td></tr>`; }));
    CSV["311-request-types"] = () => csvOf([["request_type", r => r.SRType], ["requests_30d", r => r.n], ["closed_30d", r => TC[r.SRType]?.n || 0], ["avg_days_to_close", r => TC[r.SRType]?.days?.toFixed(2) ?? ""]], v.types);
    const omax = Math.max(...v.openTypes.map(r => r.n), 1);
    table("csOpen", ["Request", "Open requests"], v.openTypes.slice(0, 10).map(r => `<tr><td title="${esc(r.SRType)}">${esc(srName(r.SRType))}</td>${barCell(r.n, omax, num(r.n), "var(--accent)")}</tr>`));
    // agencies
    const AC = {}; v.agencyClosed.forEach(r => AC[trimA(r.Agency)] = r);
    const ag = v.agency.map(r => ({ a: trimA(r.Agency), n: r.n })).sort((a, b) => b.n - a.n), amax = Math.max(...ag.map(r => r.n));
    table("csAgency", ["Agency", "Requests", "Closed", "Avg. to close"], ag.map(r => `<tr><td>${esc(r.a)}</td>${barCell(r.n, amax, num(r.n))}<td class="num">${pct((AC[r.a]?.n || 0) / r.n)}</td><td class="num">${esc(days(AC[r.a]?.days))}</td></tr>`));
    CSV["311-agencies"] = () => csvOf([["agency", r => r.a], ["requests_30d", r => r.n], ["closed_30d", r => AC[r.a]?.n || 0], ["avg_days_to_close", r => AC[r.a]?.days?.toFixed(2) ?? ""]], ag);
    // council
    const CC = {}, CO = {}; v.councilClosed.forEach(r => CC[r.CouncilDistrict] = r); v.councilOpen.forEach(r => CO[r.CouncilDistrict] = r.n);
    const cd = v.council.filter(r => r.CouncilDistrict && /^\d+$/.test(r.CouncilDistrict)).sort((a, b) => +a.CouncilDistrict - +b.CouncilDistrict), cmax = Math.max(...cd.map(r => r.n));
    table("csCouncil", ["District", "Requests", "Open", "Avg. to close"], cd.map(r => `<tr><td>District ${esc(r.CouncilDistrict)}</td>${barCell(r.n, cmax, num(r.n))}<td class="num">${num(CO[r.CouncilDistrict] || 0)}</td><td class="num">${esc(days(CC[r.CouncilDistrict]?.days))}</td></tr>`));
    CSV["311-council-districts"] = () => csvOf([["council_district", r => r.CouncilDistrict], ["requests_30d", r => r.n], ["open", r => CO[r.CouncilDistrict] || 0], ["avg_days_to_close", r => CC[r.CouncilDistrict]?.days?.toFixed(2) ?? ""]], cd);
    // neighborhoods
    const nb = v.nbhd.filter(r => r.Neighborhood), nmax = Math.max(...nb.map(r => r.n), 1);
    table("csNbhd", ["#", "Neighborhood", "Requests, last 30 days"], nb.slice(0, 15).map((r, i) => `<tr><td class="num">${i + 1}</td><td>${esc(r.Neighborhood)}</td>${barCell(r.n, nmax, num(r.n))}</tr>`));
    CSV["311-neighborhoods"] = () => csvOf([["neighborhood", r => r.Neighborhood], ["requests_30d", r => r.n]], nb);
    // type picker for the map: skip city-initiated proactive sweeps by default
    const pick = U.$("#csPick");
    if (pick && !pick.options.length) {
      pick.innerHTML = v.types.slice(0, 30).map(r => `<option value="${esc(r.SRType)}">${esc(srName(r.SRType))} (${num(r.n)})</option>`).join("");
      srType = (v.types.find(r => !/Proactive/i.test(r.SRType)) || v.types[0])?.SRType; if (srType) { pick.value = srType; srPoints(); }
    }
  }
  async function srPoints() {
    if (!srType || typeof L === "undefined" || !U.$("#csMap")) return;
    if (!srMap) srMap = APP.makeMap("csMap", { zoom: 12, scroll: false });
    U.$("#csPickN").textContent = "Loading";
    try {
      const pts = await LIVE.sr311Points(srType, 30);
      if (srLayer) srLayer.remove(); srLayer = L.layerGroup().addTo(srMap);
      let open = 0;
      pts.forEach(p => { const lat = +p.Latitude, lon = +p.Longitude; if (!fin(lat) || !fin(lon)) return; const o = !p.CloseDate; if (o) open++;
        L.circleMarker([lat, lon], { radius: 4, weight: 1, color: cssv("--surface"), fillColor: o ? cssv("--accent") : cssv("--link"), fillOpacity: .85 })
          .bindPopup(`<b>${esc(srName(p.SRType))}</b><br>${esc(p.Neighborhood || "")}<br>Reported ${esc(new Date(p.CreatedDate).toLocaleDateString(LOC(), { timeZone: LIVE.TZ, month: "short", day: "numeric" }))} · ${o ? "open" : "closed " + esc(new Date(p.CloseDate).toLocaleDateString(LOC(), { timeZone: LIVE.TZ, month: "short", day: "numeric" }))}`).addTo(srLayer); });
      U.$("#csPickN").textContent = `${num(pts.length)} requests, ${num(open)} open`;
      APP.legend(srMap, "311 requests", [[cssv("--accent"), "Open"], [cssv("--link"), "Closed"]]);
      setTimeout(() => srMap.invalidateSize(), 60);
    } catch (e) { U.$("#csPickN").textContent = "The map couldn't load. Try again in a minute."; }
  }

  // =====================================================================================
  // PUBLIC SAFETY
  // =====================================================================================
  function sfShell() {
    U.$("#sfBody").innerHTML = `
      <div class="card note-card"><p><b>About these numbers.</b> These are incidents and calls recorded by the Baltimore Police Department, not convictions. Recent weeks are preliminary and change as reports are updated, and crime data runs about a week behind. In an emergency, call <a href="tel:911">911</a>; for non-emergencies, call <a href="tel:311">311</a>.</p></div>
      <div class="dash-status" id="sfStatus">${skel(150)}</div>
      <div class="kpis" id="sfKpis">${skel(90)}</div>
      ${sec("Reported crime, week by week", "All NIBRS Group A offenses recorded in the last 26 weeks.", `<span class="livetag"><span class="livedot"></span>Daily</span>`)}
      <div class="card"><div class="chartbox"><canvas id="sfWeekly" role="img" aria-label="Chart of reported crimes per week"></canvas></div></div>
      ${sec("By type of crime", "The last 28 days compared with the 28 days before, and this year so far compared with the same point last year.", dl("crime-by-type"))}
      <div class="tablewrap"><table class="dash-table" id="sfTypes"><tbody><tr><td>${skel(200)}</td></tr></tbody></table></div>
      <div class="grid g2" style="margin-top:16px">
        <div><div class="section-h" style="margin-top:6px"><div><h3>Reported crime by police district</h3><p class="sub">Last 28 days</p></div>${dl("crime-by-district")}</div><div class="tablewrap"><table class="dash-table" id="sfDist"></table></div></div>
        <div><div class="section-h" style="margin-top:6px"><div><h3>911 calls by priority</h3><p class="sub">Last 7 days</p></div></div><div class="tablewrap"><table class="dash-table" id="sfPri"></table></div></div>
      </div>
      ${sec("911 and police calls per day", "All calls for service in the last 30 days, including officer-started activity such as business checks and foot patrols.", `<span class="livetag"><span class="livedot"></span>Daily</span>`)}
      <div class="card"><div class="chartbox"><canvas id="sfCalls" role="img" aria-label="Chart of police calls for service per day"></canvas></div></div>
      ${sec("Most common calls", "Last 7 days.", dl("911-call-types"))}
      <div class="tablewrap"><table class="dash-table" id="sfTop"></table></div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><div class="label">Help and prevention</div><ul>
          <li>Crime victims can get free help: the ${ext("https://monse.baltimorecity.gov", "Mayor's Office of Neighborhood Safety and Engagement")} and the Maryland Crime Victims' Resource Center, 1-877-842-8461.</li>
          <li>Safe Streets violence interrupters work in many neighborhoods; ask at your local site.</li>
          <li>Anonymous tips: Metro Crime Stoppers, 1-866-7LOCKUP.</li></ul></div>
        <div class="card"><div class="label">Reading this carefully</div><ul>
          <li>More reports can mean more crime, or more people reporting it. Busy areas downtown have more of both.</li>
          <li>One incident can include several offenses. Shootings are incidents the police marked as involving a shooting.</li>
          <li>This page shows counts only. It does not show anything about the people involved.</li></ul></div>
      </div>
      <p class="note">Sources: ${ext("https://data.baltimorecity.gov/", "Open Baltimore")}, Baltimore Police Department NIBRS Group A Crime Data and Calls for Service (current year), queried live. Same-point comparisons use the latest date in the data for both years.</p>`;
  }
  function sfDraw() {
    const v = F("safety").value;
    if (!v) { if (F("safety").err) U.$("#sfStatus").innerHTML = errCard("Open Baltimore"); return; }
    const by = a => { const m = {}; a.forEach(r => m[r.Description] = r.n); return m; };
    const cur = by(v.cur), prev = by(v.prev), ytd = by(v.ytd), ly = by(v.ytdLY);
    const sum = m => Object.values(m).reduce((s, n) => s + n, 0);
    const hom = ytd.HOMICIDE || 0, homLY = ly.HOMICIDE || 0, hc = chg(hom, homLY), sc = chg(v.shootYTD, v.shootLY);
    const through = localDate(v.crimeLatest);
    const tone = fin(hc) ? (hc <= -.05 ? "var(--s0)" : hc >= .05 ? "var(--s4)" : "var(--s2)") : "var(--line)";
    U.$("#sfStatus").innerHTML = `<div class="card dash-hero" style="--tone:${tone}"><div class="dash-big"><b>${num(hom)}</b><span>homicides this year</span></div>
      <div class="dash-msg"><div class="label"><span class="livedot"></span>Baltimore Police data through ${esc(through)}</div>
      <h2>${fin(hc) ? (Math.abs(hc) < .05 ? "About the same as last year" : hc < 0 ? `${num(homLY - hom)} fewer than at this point last year` : `${num(hom - homLY)} more than at this point last year`) : "Homicides this year"}</h2>
      <p>Through ${esc(through)}, police recorded ${num(hom)} homicides (${num(homLY)} by the same date last year) and ${num(v.shootYTD)} shootings (${num(v.shootLY)} last year).</p>
      <p class="dash-pills">${fin(hc) ? pill(`Homicides ${chgTxt(hc)} vs. last year`, hc <= 0 ? "var(--s0)" : "var(--s4)") : ""}${fin(sc) ? pill(`Shootings ${chgTxt(sc)} vs. last year`, sc <= 0 ? "var(--s0)" : "var(--s4)") : ""}</p></div></div>`;
    const callsAll = v.callsPri.reduce((s, r) => s + r.n, 0), urgent = v.callsPri.filter(r => /Emergency|High/i.test(r.priority) && !/Non/i.test(r.priority)).reduce((s, r) => s + r.n, 0);
    const c28 = chg(sum(cur), sum(prev));
    U.$("#sfKpis").innerHTML = kpi(num(hom), "Homicides this year", `${chgTxt(hc)} vs. same point last year`) + kpi(num(v.shootYTD), "Shootings this year", `${chgTxt(sc)} vs. same point last year`) +
      kpi(num(sum(cur)), "Reported crimes, last 28 days", `${chgTxt(c28)} vs. the 28 days before`) + kpi(num(sum(ytd)), "Reported crimes this year", `${chgTxt(chg(sum(ytd), sum(ly)))} vs. same point last year`) +
      kpi(num(callsAll), "Police calls, last 7 days", `${num(urgent)} high or emergency priority`) + kpi(esc(ago(v.callsLatest)), "Newest 911 record", "Open Baltimore updates daily");
    // weekly crime
    const L = v.crimeLatest, dayL = Date.UTC(new Date(L).getUTCFullYear(), new Date(L).getUTCMonth(), new Date(L).getUTCDate());
    const wk = {}; v.crimeDaily.map(grp).forEach(r => { const i = Math.floor((dayL - r.t) / (7 * D1)); if (i >= 0 && i < 26) wk[i] = (wk[i] || 0) + r.n; });
    const weeks = Object.entries(wk).map(([i, n]) => [dayL - (+i) * 7 * D1 - 3 * D1, n]).sort((a, b) => a[0] - b[0]);
    if (weeks.length) chart("sfWeekly", "bar", [{ label: "Reported crimes", data: weeks.map(([x, y]) => ({ x, y })), backgroundColor: cssv("--link"), borderWidth: 0, borderRadius: 3, barPercentage: 1, categoryPercentage: .8 }],
      { min: weeks[0][0] - 3.5 * D1, max: weeks[weeks.length - 1][0] + 3.5 * D1, now: false, xticks: monthTicks, tickFmt: monFmt, titleFmt: x => "Week ending " + utcDay(x + 3 * D1), fmt: v => num(v) + " crimes" });
    // types
    const names = [...new Set([...Object.keys(cur), ...Object.keys(ytd)])].filter(Boolean).sort((a, b) => (ytd[b] || 0) - (ytd[a] || 0));
    const nice = s => s.toLowerCase().replace(/\b(\w)/g, m => m.toUpperCase()).replace(/\bAgg\.\s*/, "Aggravated ").replace(/\bOr\b/g, "or").replace(/\bOf\b/g, "of");
    const arrow = c => !fin(c) ? "" : `<span class="dtrend ${c > .05 ? "up" : c < -.05 ? "down" : "flat"}">${chgTxt(c)}</span>`;
    const tmax = Math.max(...names.map(n => ytd[n] || 0), 1);
    table("sfTypes", ["Crime", "Last 28 days", "28 days before", "Change", "This year", "Same point last year", "Change"], names.map(n => `<tr><td><b>${esc(nice(n))}</b></td><td class="num">${num(cur[n] || 0)}</td><td class="num">${num(prev[n] || 0)}</td><td class="num">${arrow(chg(cur[n] || 0, prev[n] || 0))}</td>${barCell(ytd[n] || 0, tmax, num(ytd[n] || 0))}<td class="num">${num(ly[n] || 0)}</td><td class="num">${arrow(chg(ytd[n] || 0, ly[n] || 0))}</td></tr>`));
    CSV["crime-by-type"] = () => csvOf([["offense", n => n], ["last_28_days", n => cur[n] || 0], ["previous_28_days", n => prev[n] || 0], ["year_to_date", n => ytd[n] || 0], ["same_point_last_year", n => ly[n] || 0], ["data_through", () => new Date(L).toISOString().slice(0, 10)]], names);
    const ds = v.dist.filter(r => r.New_District).sort((a, b) => b.n - a.n), dmax = Math.max(...ds.map(r => r.n), 1);
    table("sfDist", ["District", "Reported crimes"], ds.map(r => `<tr><td>${esc(nice(r.New_District))}</td>${barCell(r.n, dmax, num(r.n))}</tr>`));
    CSV["crime-by-district"] = () => csvOf([["police_district", r => r.New_District], ["crimes_last_28_days", r => r.n]], ds);
    const order = ["Emergency", "High", "Medium", "Low", "Non-Emergency"], pr = [...v.callsPri].sort((a, b) => (order.indexOf(a.priority) + 99) % 99 - (order.indexOf(b.priority) + 99) % 99), pmax = Math.max(...pr.map(r => r.n), 1);
    table("sfPri", ["Priority", "Calls"], pr.map(r => `<tr><td>${esc(r.priority || "Unknown")}</td>${barCell(r.n, pmax, num(r.n), /Emergency|High/.test(r.priority) && !/Non/.test(r.priority) ? "var(--s4)" : "var(--link)")}</tr>`));
    // calls per day
    const cd = v.callsDaily.map(grp).filter(r => fin(r.t)).sort((a, b) => a.t - b.t);
    const cLast = Date.UTC(new Date(v.callsLatest).getUTCFullYear(), new Date(v.callsLatest).getUTCMonth(), new Date(v.callsLatest).getUTCDate());
    const cfull = cd.filter(r => r.t < cLast);
    if (cfull.length) chart("sfCalls", "bar", [{ label: "Calls", data: cfull.map(r => ({ x: r.t + 12 * 36e5, y: r.n })), backgroundColor: cssv("--link"), borderWidth: 0, borderRadius: 2, barPercentage: 1, categoryPercentage: .85 }],
      { min: cfull[0].t, max: cLast, now: false, xticks: everyN(7), tickFmt: dayFmt, titleFmt: x => utcDay(x), fmt: v => num(v) + " calls" });
    const tc = v.callsTop.filter(r => r.description), cmax = Math.max(...tc.map(r => r.n), 1);
    table("sfTop", ["Call type", "Calls, last 7 days"], tc.map(r => `<tr><td>${esc(nice(r.description.replace(/\s+/g, " ")))}</td>${barCell(r.n, cmax, num(r.n))}</tr>`));
    CSV["911-call-types"] = () => csvOf([["call_type", r => r.description], ["calls_last_7_days", r => r.n]], tc);
  }

  const startHub = wire("dashboards", PVFEEDS, pvDraw);
  const startToday = wire("today", PVFEEDS, pvDraw);
  const viewNow = () => (location.hash.slice(1) || "today").split("/")[0];
  addEventListener("hashchange", () => { if (viewNow() === "today") startToday(); });
  document.addEventListener("DOMContentLoaded", () => { if (viewNow() === "today") setTimeout(startToday, 50); });
  const startIll = wire("illness", ["resp"], illDraw);
  const startSr = wire("cityservices", ["sr311"], srDraw);
  const startSf = wire("safety", ["safety"], sfDraw);
  return {
    KEYS, LIST,
    views: {
      dashboards: { init() { hubShell(); }, show() { startHub(); } },
      illness: { init() { illShell(); }, show() { startIll(); }, unit() { illDraw(); } },
      cityservices: { init() { srShell(); }, show() { startSr(); setTimeout(() => srMap && srMap.invalidateSize(), 120); }, unit() { srDraw(); } },
      safety: { init() { sfShell(); }, show() { startSf(); }, unit() { sfDraw(); } },
    },
  };
})();
