"use strict";
/* ---------- helpers ---------- */
const main = document.getElementById("main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fromYmd = s => new Date(+String(s).slice(0, 4), +String(s).slice(4, 6) - 1, +String(s).slice(6, 8));
const longDate = n => fromYmd(n).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"});
const num = n => n.toLocaleString("en-US");
const own = s => s + (/s$/.test(s) ? "'" : "'s");
const plural = (n, one, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
const color = c => /^[0-9a-f]{6}$/i.test(c || "") ? `style="--c:#${c}"` : "";
const store = {
  get(k, or) { try { return JSON.parse(localStorage.getItem("scorebook." + k)) ?? or; } catch { return or; } },
  set(k, v) { try { localStorage.setItem("scorebook." + k, JSON.stringify(v)); } catch { /* private window: keep it for this visit only */ } },
};

/* History files are small scripts that call SB(name, value), so they load from a folder too. */
const files = {}, waiting = {};
window.SB = (name, value) => { files[name] = value; };
const need = name => files[name] ? Promise.resolve(files[name]) : waiting[name] ??= new Promise((ok, no) => {
  const s = document.createElement("script");
  s.src = `data/${name}.js`;
  s.onload = () => ok(files[name]);
  s.onerror = () => { delete waiting[name]; s.remove(); no(new Error(name)); };
  document.head.append(s);
});

/* ---------- live feed ---------- */
const API = "https://site.api.espn.com/apis/";
const LEAGUES = [
  ["nfl", "NFL", "football/nfl", "Football"], ["cfb", "College football", "football/college-football", "Football"],
  ["nba", "NBA", "basketball/nba", "Basketball"], ["wnba", "WNBA", "basketball/wnba", "Basketball"],
  ["mcb", "Men's college basketball", "basketball/mens-college-basketball", "Basketball"],
  ["wcb", "Women's college basketball", "basketball/womens-college-basketball", "Basketball"],
  ["mlb", "MLB", "baseball/mlb", "Baseball"], ["nhl", "NHL", "hockey/nhl", "Hockey"],
  ["epl", "Premier League", "soccer/eng.1", "Soccer"], ["ucl", "Champions League", "soccer/uefa.champions", "Soccer"],
  ["liga", "La Liga", "soccer/esp.1", "Soccer"], ["seriea", "Serie A", "soccer/ita.1", "Soccer"],
  ["bund", "Bundesliga", "soccer/ger.1", "Soccer"], ["ligue1", "Ligue 1", "soccer/fra.1", "Soccer"],
  ["mls", "MLS", "soccer/usa.1", "Soccer"], ["f1", "Formula 1", "racing/f1", "Racing"], ["ufc", "UFC", "mma/ufc", "Fighting"],
].map(([id, name, path, sport]) => ({id, name, path, sport}));

async function getJson(url) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
  try {
    const r = await fetch(url, {signal: stop.signal});
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* Turns one league's feed into the few fields the page shows */
function readFeed(json, league) {
  const solo = league.id === "f1" || league.id === "ufc";
  return (json.events || []).map(e => {
    const parts = e.competitions || [];
    const c = solo ? parts.find(p => p.status?.type?.state === "in") || parts.at(-1) : parts[0];
    if (!c) return null;
    const type = (c.status || e.status || {}).type || {};
    const g = {id: league.id + e.id, league, at: new Date(c.date || e.date), state: type.state || "pre",
      detail: type.shortDetail || "", tbd: /TBD/.test(type.shortDetail || ""), off: /postpon|cancel|suspend/i.test(type.description || ""),
      tv: c.broadcast || (c.broadcasts || []).flatMap(b => b.names || []).join(", ") || e.competitions[0].broadcast || "",
      venue: c.venue?.fullName || "", name: e.name || ""};
    if (solo) {
      g.bouts = parts.map(p => ({label: p.type?.abbreviation || "", state: p.status?.type?.state, at: new Date(p.date),
        who: [...(p.competitors || [])].sort((a, b) => a.order - b.order).map(x => ({name: x.athlete?.displayName || "TBD", won: !!x.winner}))}));
      return g;
    }
    g.teams = ["away", "home"].map(side => {
      const t = (c.competitors || []).find(x => x.homeAway === side) || {};
      const rank = t.curatedRank?.current;
      return {id: t.team?.id, name: t.team?.shortDisplayName || t.team?.displayName || "TBD", full: t.team?.displayName || "TBD",
        abbr: t.team?.abbreviation || "", color: t.team?.color, score: t.score, won: !!t.winner, rank: rank > 0 && rank <= 25 ? rank : 0,
        record: (t.records || [])[0]?.summary || "", line: (t.linescores || []).map(l => l.displayValue ?? l.value)};
    });
    g.last = c.situation?.lastPlay?.text || "";
    return g;
  }).filter(Boolean);
}

/* ---------- scores ---------- */
const view = {date: ymd(new Date()), filter: "All", open: new Set(), games: {}, failed: new Set(), pending: new Set(), checked: null};
let timer, run = 0;
const mine = new Set(store.get("teams", []));
const teamKey = (g, t) => `${g.league.id}:${t.id}`;
const isMine = g => g.teams?.some(t => mine.has(teamKey(g, t)));

async function loadLeague(league, me) {
  view.pending.add(league.id);
  try {
    const j = await getJson(`${API}site/v2/sports/${league.path}/scoreboard?dates=${view.date}`);
    if (me !== run) return;
    view.games[league.id] = readFeed(j, league);
    view.failed.delete(league.id);
    view.checked = new Date();
  } catch { if (me === run) view.failed.add(league.id); }
  if (me === run) { view.pending.delete(league.id); drawGames(); }
}

function refresh(all) {
  clearTimeout(timer);
  const me = all ? ++run : run;
  if (all) { view.pending.clear(); }
  const soon = g => g.state === "in" || (g.state === "pre" && !g.off && g.at - Date.now() < 6e5);
  const list = LEAGUES.filter(l => all || view.failed.has(l.id) || (view.games[l.id] || []).some(soon));
  Promise.all(list.map(l => loadLeague(l, me))).then(() => {
    if (me !== run || !onScores()) return;
    const live = Object.values(view.games).flat().some(soon);
    timer = setTimeout(() => refresh(false), live ? 30000 : 300000);
  });
}
const onScores = () => location.hash === "" || location.hash.startsWith("#/scores");
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearTimeout(timer); else if (onScores()) refresh(false);
});

function status(g) {
  const time = g.at.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
  const top = g.off ? esc(g.detail || "Postponed") : g.state === "in" ? `<b class="live">${esc(g.detail)}</b>`
    : g.state === "post" ? esc(g.detail) : g.tbd ? "Time TBD" : ymd(g.at) === view.date ? time
    : `${g.at.toLocaleDateString([], {weekday: "short"})} ${time}`;
  return `<span class="st" style="color:inherit"><div>${top}</div>${g.tv && g.state !== "post" ? `<span>${esc(g.tv)}</span>` : ""}</span>`;
}

function gameHtml(g) {
  const open = view.open.has(g.id), id = "d" + g.id;
  if (g.bouts) return eventHtml(g, open, id);
  const over = g.state === "post", draw = over && !g.teams.some(t => t.won);
  const rows = g.teams.map(t => `<div class="tm ${over && !draw ? (t.won ? "won" : "lost") : ""}"><i ${color(t.color)}></i>
    <span class="nm">${t.rank ? `<small style="margin:0 4px 0 0">${t.rank}</small>` : ""}${esc(t.name)}${t.record && g.state !== "in" ? `<small>${esc(t.record)}</small>` : ""}</span>
    <span class="pt">${g.state === "pre" ? "" : esc(t.score)}</span></div>`).join("");
  return `<div class="game"><button class="row" data-open="${esc(g.id)}" aria-expanded="${open}" aria-controls="${esc(id)}"><div>${rows}</div>${status(g)}</button>
    ${open ? `<div class="more" id="${esc(id)}">${moreHtml(g)}</div>` : ""}</div>`;
}

function moreHtml(g) {
  const n = Math.max(...g.teams.map(t => t.line.length));
  const line = n ? `<div class="scroll"><table class="line"><tr><th>Team</th>${Array.from({length: n}, (_, i) => `<th>${i + 1}</th>`).join("")}<th>Total</th></tr>
    ${g.teams.map(t => `<tr><td>${esc(t.abbr)}</td>${Array.from({length: n}, (_, i) => `<td>${esc(t.line[i] ?? "")}</td>`).join("")}<td><b>${esc(t.score)}</b></td></tr>`).join("")}</table></div>` : "";
  const place = [g.venue, g.tv && `On ${g.tv}`].filter(Boolean).map(esc).join(". ");
  const pair = historyLink(g);
  return `${line}${g.last && g.state === "in" ? `<p><b>Last play:</b> ${esc(g.last)}</p>` : ""}${place ? `<p class="mute">${place}</p>` : ""}
    <div class="acts">${pair ? `<a class="btn" href="${pair}">Every past meeting</a>` : ""}
    ${g.teams.filter(t => t.id).map(t => { const k = teamKey(g, t), on = mine.has(k);
      return `<button class="star" data-star="${esc(k)}" aria-pressed="${on}">${on ? "Following" : "Follow"} ${esc(t.name)}</button>`; }).join("")}</div>`;
}

function eventHtml(g, open, id) {
  const race = g.league.id === "f1", fights = [...g.bouts].reverse();
  const main = race ? g.bouts.at(-1) : fights[0];
  const lead = race ? (main?.state === "post" ? `Won by ${esc(main.who[0]?.name)}` : `Race ${main ? main.at.toLocaleDateString([], {weekday: "short", month: "short", day: "numeric"}) : ""}`)
    : main ? main.who.map(w => w.won ? `<b>${esc(w.name)}</b>` : esc(w.name)).join(" vs. ") : "";
  const detail = race
    ? `<table class="line">${g.bouts.map(b => `<tr><td>${esc(b.label)}</td><td class="l">${b.state === "post" ? b.who.slice(0, 3).map(w => esc(w.name)).join(", ")
        : b.at.toLocaleString([], {weekday: "short", hour: "numeric", minute: "2-digit"})}</td></tr>`).join("")}</table>`
    : `<table class="line">${fights.map(b => `<tr><td>${esc(b.label)}</td><td class="l">${b.who.map(w => w.won ? `<b>${esc(w.name)}</b>` : esc(w.name)).join(" vs. ")}</td></tr>`).join("")}</table><p class="mute">Winners in bold.</p>`;
  return `<div class="game"><button class="row" data-open="${esc(g.id)}" aria-expanded="${open}" aria-controls="${esc(id)}"><div><div class="nm"><b>${esc(g.name)}</b></div><div class="nm">${lead}</div></div>${status(g)}</button>
    ${open ? `<div class="more" id="${esc(id)}"><div class="scroll">${detail}</div></div>` : ""}</div>`;
}

const FILTERS = ["All", "Live now", "Football", "Basketball", "Baseball", "Hockey", "Soccer", "Racing", "Fighting"];
const rank = g => g.state === "in" ? 0 : g.state === "pre" ? 1 : 2;

function drawScores() {
  const d = fromYmd(view.date), today = ymd(new Date());
  const title = view.date === today ? "Today's scores" : d.toLocaleDateString("en-US", {weekday: "long", month: "long", day: "numeric"});
  main.innerHTML = `<h1>${title}</h1>
    <div class="days" role="group" aria-label="Pick a day"><button data-day="${ymd(addDays(d, -7))}" aria-label="A week earlier">&lsaquo;</button>
    ${[-3, -2, -1, 0, 1, 2, 3].map(i => { const x = addDays(d, i), k = ymd(x);
      return `<button data-day="${k}" class="${Math.abs(i) > 2 ? "far" : ""}" aria-pressed="${!i}">${k === today ? "Today" : x.toLocaleDateString("en-US", {weekday: "short"})}<b>${x.getDate()}</b></button>`; }).join("")}
    <button data-day="${ymd(addDays(d, 7))}" aria-label="A week later">&rsaquo;</button></div>
    <div class="chips" role="group" aria-label="Filter by sport">${FILTERS.map(f => `<button data-filter="${f}" aria-pressed="${f === view.filter}">${f}</button>`).join("")}</div>
    <div id="games"></div>`;
  drawGames();
}

function drawGames() {
  const box = document.getElementById("games");
  if (!box) return;
  const focus = document.activeElement?.dataset, key = focus?.open ? `[data-open="${focus.open}"]` : focus?.star ? `[data-star="${focus.star}"]` : "";
  const fits = l => view.filter === "All" || view.filter === "Live now" || l.sport === view.filter;
  const shown = LEAGUES.filter(fits);
  const pick = l => (view.games[l.id] || []).filter(g => view.filter !== "Live now" || g.state === "in").sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const starred = shown.flatMap(pick).filter(isMine);
  const block = (name, games) => games.length ? `<section><h2>${name}</h2><div class="games">${games.map(gameHtml).join("")}</div></section>` : "";
  const some = shown.some(l => pick(l).length), busy = shown.some(l => view.pending.has(l.id) && !view.games[l.id]);
  const failed = shown.filter(l => view.failed.has(l.id)), none = shown.filter(l => view.games[l.id] && !view.games[l.id].length);
  box.innerHTML = block("Teams you follow", starred) + shown.map(l => block(esc(l.name), pick(l).filter(g => !isMine(g)))).join("")
    + (!some && !busy && failed.length < shown.length ? `<p>${view.filter === "Live now" ? "Nothing is being played right now. Pick All to see the day's schedule." : "No games on this day. Try another day or sport."}</p>` : "")
    + (busy ? `<p class="mute">Loading scores…</p>` : "")
    + (failed.length ? `<p class="note">The score feed didn't answer for ${failed.map(l => esc(l.name)).join(", ")}. ${failed.some(l => view.games[l.id]) ? "Scores shown for these may be old. " : ""}<button data-retry>Try again</button></p>` : "")
    + (some && none.length && view.filter !== "Live now" ? `<p class="mute">No games today in ${none.map(l => esc(l.name)).join(", ")}.</p>`.replace("today", view.date === ymd(new Date()) ? "today" : "this day") : "")
    + (view.checked ? `<p class="mute">Last checked ${view.checked.toLocaleTimeString([], {hour: "numeric", minute: "2-digit", second: "2-digit"})}. College lists show featured games. Times are in your time zone.</p>` : "");
  if (key) box.querySelector(key)?.focus();
}

function goDay(k) { view.date = k; view.games = {}; view.failed.clear(); view.open.clear(); drawScores(); refresh(true); }

/* ---------- standings ---------- */
const TABLES = {
  Football: [["W", "wins"], ["L", "losses"], ["T", "ties"], ["Pct", "winPercent"], ["PF", "pointsFor"], ["PA", "pointsAgainst"], ["Diff", "pointDifferential"], ["Streak", "streak"]],
  Basketball: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"], ["GB", "gamesBehind"], ["Diff", "differential"], ["Last 10", "Last Ten Games"], ["Streak", "streak"]],
  Baseball: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"], ["GB", "gamesBehind"], ["Diff", "pointDifferential"], ["Last 10", "Last Ten Games"], ["Streak", "streak"]],
  Hockey: [["GP", "gamesPlayed"], ["W", "wins"], ["L", "losses"], ["OTL", "otLosses"], ["Pts", "points"], ["GF", "pointsFor"], ["GA", "pointsAgainst"], ["Diff", "pointDifferential"], ["Streak", "streak"]],
  Soccer: [["P", "gamesPlayed"], ["W", "wins"], ["D", "ties"], ["L", "losses"], ["GF", "pointsFor"], ["GA", "pointsAgainst"], ["GD", "pointDifferential"], ["Pts", "points"]],
  Racing: [["Pts", "championshipPts"]],
};
/* College tables repeat stat names for splits such as conference games: the overall figure comes first */
function readStats(list) {
  const stat = {};
  for (const s of list) stat[s.name] ??= s.displayValue ?? s.summary ?? "";
  const m = /^(\d+)-(\d+)$/.exec(stat.overall || "");
  if (m) { stat.wins = m[1]; stat.losses = m[2]; if (+m[1] + +m[2]) stat.winPercent = (m[1] / (+m[1] + +m[2])).toFixed(3).replace(/^0/, ""); }
  return stat;
}
function readTables(json) {
  const out = [];
  (function walk(n) {
    const list = n.standings?.entries;
    if (list?.length) out.push({name: n.name, rows: list.map(e => ({name: (e.team || e.athlete || {}).displayName || "",
      stat: readStats(e.stats || [])}))});
    (n.children || []).forEach(walk);
  })(json);
  return out;
}
async function drawStandings(id) {
  const lg = LEAGUES.find(l => l.id === id && TABLES[l.sport]) || LEAGUES[0];
  main.innerHTML = `<h1>Standings</h1><div class="pick"><label>League<select id="league">${LEAGUES.filter(l => TABLES[l.sport]).map(l => `<option value="${l.id}" ${l === lg ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label></div><div id="tables"><p class="mute">Loading standings…</p></div>`;
  const here = location.hash;
  let html;
  try {
    const n = s => parseFloat(s) || 0, by = {Hockey: "points", Soccer: "points", Racing: "championshipPts"}[lg.sport] || "winPercent";
    const tables = readTables(await getJson(`${API}v2/sports/${lg.path}/standings`));
    html = tables.map(t => {
      t.rows.sort((a, b) => lg.sport === "Soccer" ? n(a.stat.rank) - n(b.stat.rank) : n(b.stat[by]) - n(a.stat[by]) || n(b.stat.wins) - n(a.stat.wins) || n(b.stat.pointDifferential) - n(a.stat.pointDifferential));
      const cols = TABLES[lg.sport].filter(([, k]) => t.rows.some(r => (r.stat[k] ?? "") !== "") || (k === "championshipPts" && t.rows.some(r => r.stat.points)));
      return `<section><h2>${esc(t.name)}</h2><div class="scroll"><table><tr><th>${lg.sport === "Racing" ? "Name" : "Team"}</th>${cols.map(([h]) => `<th>${h}</th>`).join("")}</tr>
        ${t.rows.map((r, i) => `<tr><td>${i + 1}. ${esc(r.name)}</td>${cols.map(([, k]) => `<td>${esc((r.stat[k] ?? (k === "championshipPts" ? r.stat.points : "")) || "")}</td>`).join("")}</tr>`).join("")}</table></div></section>`;
    }).join("");
    html = html ? `<div class="two">${html}</div><p class="mute">Ordered by record. Leagues break ties by their own rules, so tied teams may be placed differently in the official table.</p>` : "<p>The feed has no standings for this league right now.</p>";
  } catch { html = `<p class="note">The standings feed didn't answer. <button data-again>Try again</button></p>`; }
  if (location.hash === here) document.getElementById("tables").innerHTML = html;
}

/* ---------- every meeting ---------- */
const SPORTS = {soccer: {name: "International soccer", unit: "goals", since: "1872", level: "draw", levelled: "Drew"}, mlb: {name: "Baseball (MLB)", unit: "runs", since: "1876", level: "tie", levelled: "Tied"}, nfl: {name: "Football (NFL)", unit: "points", since: "1999", level: "tie", levelled: "Tied"}};
const START = {soccer: ["Brazil", "Argentina"], mlb: ["New York Yankees", "Boston Red Sox"], nfl: ["Dallas Cowboys", "Philadelphia Eagles"]};
const ESPN_MLB = {CHC: "CHN", CHW: "CHA", KC: "KCA", LAA: "ANA", LAD: "LAN", NYM: "NYN", NYY: "NYA", OAK: "ATH", SD: "SDN", SF: "SFN", STL: "SLN", TB: "TBA", WSH: "WAS"};
const ESPN_NFL = {WSH: "WAS", LAR: "LA"};
function historyLink(g) {
  const map = {nfl: ESPN_NFL, mlb: ESPN_MLB}[g.league.id];
  return map && g.teams.every(t => t.abbr) ? `#/meetings/${g.league.id}/${g.teams.map(t => encodeURIComponent(map[t.abbr] || t.abbr)).join("/")}` : "";
}

/* Every game of team a as {date, opp, home, neutral, us, them, note, so}; so is 1 for a shootout win, 2 for a loss */
async function gamesOf(sport, db, a) {
  if (sport === "mlb") return (await need("mlb/" + db.codes[a])).map(([date, opp, home, us, them, note]) => ({date, opp, home, us, them, note, neutral: 0, so: 0}));
  return db.games.filter(g => g[1] === a || g[2] === a).map(([date, h, w, hs, ws, note, neutral, so]) => h === a
    ? {date, opp: w, home: 1, us: hs, them: ws, note, neutral, so} : {date, opp: h, home: 0, us: ws, them: hs, note, neutral, so: so ? 3 - so : 0});
}
const count = list => list.reduce((r, g) => (r[g.us > g.them ? "w" : g.us < g.them ? "l" : "d"]++, r), {w: 0, l: 0, d: 0});

async function drawMeetings(sport, ka, kb) {
  if (!SPORTS[sport]) sport = "soccer";
  const here = location.hash, S = SPORTS[sport];
  main.innerHTML = `<h1>Every meeting</h1><p class="mute">Loading the record book…</p>`;
  try {
    const db = await need(sport);
    const find = k => k == null ? -1 : Math.max(db.codes ? db.codes.indexOf(k) : -1, db.teams.indexOf(k));
    let a = find(ka), b = kb === "all" ? null : find(kb);
    if (a < 0) { a = db.teams.indexOf(START[sport][0]); b = db.teams.indexOf(START[sport][1]); }
    if (b === -1 || b === a) b = null;
    const all = await gamesOf(sport, db, a);
    if (location.hash !== here) return;
    const names = db.teams.map((n, i) => [n, i]).sort((x, y) => x[0].localeCompare(y[0]));
    const opts = (sel, skip) => names.filter(n => n[1] !== skip).map(([n, i]) => `<option value="${esc(n)}" ${i === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
    const top = `<h1>Every meeting</h1><div class="pick"><label>Sport<select id="sport">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${k === sport ? "selected" : ""}>${v.name}</option>`).join("")}</select></label>
      <label>Team<select id="ta">${opts(a, -1)}</select></label><label>Opponent<select id="tb"><option value="all">All opponents</option>${opts(b, a)}</select></label></div>`;
    main.innerHTML = top + (b == null ? opponentsHtml(db, S, sport, a, all) : pairHtml(db, S, sport, a, b, all.filter(g => g.opp === b)));
    ribbonEvents();
  } catch { if (location.hash === here) main.innerHTML = `<h1>Every meeting</h1><p class="note">The history file didn't load. Reload the page to try again.</p>`; }
}

function opponentsHtml(db, S, sport, a, all) {
  const by = new Map();
  for (const g of all) (by.get(g.opp) || by.set(g.opp, []).get(g.opp)).push(g);
  const t = count(all), list = [...by].sort((x, y) => y[1].length - x[1].length);
  return `<h2>${esc(db.teams[a])} against everyone</h2><p>${plural(all.length, "game")} since ${all.length ? fromYmd(all[0].date).getFullYear() : S.since}: ${plural(t.w, "win")}, ${plural(t.l, "loss", "losses")}, ${plural(t.d, S.level)}.</p>
    <div class="scroll"><table><tr><th>Opponent</th><th>Played</th><th>Won</th><th>Lost</th><th>${S.level === "tie" ? "Tied" : "Drawn"}</th><th>Won %</th><th class="l">Last met</th></tr>${list.map(([o, gs]) => { const c = count(gs), l = gs.at(-1);
      return `<tr><td><a href="#/meetings/${sport}/${encodeURIComponent(db.teams[a])}/${encodeURIComponent(db.teams[o])}">${esc(db.teams[o])}</a></td><td>${num(gs.length)}</td><td>${num(c.w)}</td><td>${num(c.l)}</td><td>${num(c.d)}</td><td>${Math.round(100 * c.w / gs.length)}</td><td class="l">${longDate(l.date)}</td></tr>`; }).join("")}</table></div>`;
}

function pairHtml(db, S, sport, a, b, gs) {
  const A = esc(db.teams[a]), B = esc(db.teams[b]);
  if (!gs.length) return `<h2>${A} and ${B} have never met</h2><p>The records here go back to ${S.since}. Choose All opponents to see who ${A} has played.</p>`;
  const c = count(gs), last = gs.at(-1), best = (k, l) => gs.filter(g => g[k] > g[l]).sort((x, y) => (y[k] - y[l]) - (x[k] - x[l]) || y[k] - x[k])[0];
  const score = g => `${Math.max(g.us, g.them)}\u2013${Math.min(g.us, g.them)}`;
  const say = g => `${g.us === g.them ? `${S.levelled} ${score(g)}` : `${g.us > g.them ? A : B} won ${score(g)}`}${g.so ? `, ${g.so === 1 ? A : B} on penalties` : ""}, ${longDate(g.date)}`;
  const side = g => g.us > g.them ? 1 : g.us < g.them ? -1 : 0;
  let n = 0; for (let i = gs.length - 1; i >= 0 && side(gs[i]) === side(last); i--) n++;
  const streak = side(last) ? `${side(last) > 0 ? A : B} ${n === 1 ? "won the last one" : `won the last ${n}`}` : n === 1 ? `The last one was a ${S.level}` : `The last ${n} were ${S.level}s`;
  const sum = k => gs.reduce((s, g) => s + g[k], 0), w1 = best("us", "them"), w2 = best("them", "us");
  const rows = list => list.map(g => `<tr><td>${longDate(g.date)}</td><td class="${side(g) > 0 ? "ca" : ""}">${side(g) > 0 ? `<b>${g.us}</b>` : g.us}</td><td class="${side(g) < 0 ? "cb" : ""}">${side(g) < 0 ? `<b>${g.them}</b>` : g.them}</td><td class="l">${esc(db.notes[g.note])}${g.so ? ` (${g.so === 1 ? A : B} on penalties)` : ""}</td><td class="l">${g.neutral ? "Neutral" : g.home ? A : B}</td></tr>`).join("");
  const rev = [...gs].reverse(), head = `<tr><th>Date</th><th>${A}</th><th>${B}</th><th class="l">Game</th><th class="l">Home side</th></tr>`;
  return `<div class="tally"><div class="a"><b>${num(c.w)}</b>${A} wins</div><div class="d"><b>${num(c.d)}</b>${S.level}${c.d === 1 ? "" : "s"}</div><div class="b"><b>${num(c.l)}</b>${B} wins</div></div>
    ${ribbon(gs, A, B, S, say)}
    <dl class="facts"><div><dt>Last meeting</dt><dd>${say(last)}</dd></div><div><dt>Current run</dt><dd>${streak}</dd></div>
    ${w1 ? `<div><dt>${own(A)} biggest win</dt><dd>${score(w1)}, ${longDate(w1.date)}</dd></div>` : ""}${w2 ? `<div><dt>${own(B)} biggest win</dt><dd>${score(w2)}, ${longDate(w2.date)}</dd></div>` : ""}
    <div><dt>Total ${S.unit}</dt><dd>${num(sum("us"))} to ${num(sum("them"))}</dd></div><div><dt>First meeting on record</dt><dd>${say(gs[0])}</dd></div></dl>
    <h2>${gs.length > 50 ? "Latest 50 games" : gs.length === 1 ? "The one game" : `All ${gs.length} games`}</h2><div class="scroll"><table id="list">${head}${rows(rev.slice(0, 50))}</table></div>
    ${gs.length > 50 ? `<p><button data-all>Show all ${num(gs.length)} games</button></p>` : ""}<template id="rest">${rows(rev.slice(50))}</template>`;
}

/* One bar per game (margin), or per season (wins) once there are too many games to tell apart. Up is a win for A, down for B. */
function ribbon(gs, A, B, S, say) {
  const wide = innerWidth > 640, bySeason = gs.length > (wide ? 170 : 90);
  let bars;
  if (bySeason) {
    const m = new Map();
    for (const g of gs) { const y = fromYmd(g.date).getFullYear(); (m.get(y) || m.set(y, []).get(y)).push(g); }
    bars = [...m].map(([y, l]) => { const c = count(l); return {up: c.w, down: c.l, tip: `${y}: ${A} ${c.w}, ${B} ${c.l}${c.d ? `, ${plural(c.d, S.level)}` : ""}`}; });
  } else bars = gs.map(g => ({up: Math.max(0, g.us - g.them), down: Math.max(0, g.them - g.us), tip: say(g)}));
  const max = Math.max(1, ...bars.flatMap(x => [x.up, x.down])), W = 1000, H = 200, step = W / bars.length, w = Math.min(26, step * .76);
  const body = bars.map((x, i) => { const cx = (i + .5) * step, h = v => v / max * 92;
    return `<g data-tip="${x.tip}"><rect class="hit" x="${(i * step).toFixed(1)}" width="${step.toFixed(1)}" height="${H}" fill="transparent"/>${x.up ? `<rect class="p" x="${(cx - w / 2).toFixed(1)}" width="${w.toFixed(1)}" y="${(100 - h(x.up)).toFixed(1)}" height="${h(x.up).toFixed(1)}"/>` : ""}${x.down ? `<rect class="q" x="${(cx - w / 2).toFixed(1)}" width="${w.toFixed(1)}" y="100" height="${h(x.down).toFixed(1)}"/>` : ""}${!x.up && !x.down ? `<rect class="z" x="${(cx - w / 2).toFixed(1)}" width="${w.toFixed(1)}" y="96" height="8"/>` : ""}</g>`; }).join("");
  const unit = bySeason ? "Each bar is one season; its height is games won." : `Each bar is one game; its height is the winning margin in ${S.unit}.`;
  return `<svg class="rib" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${unit} ${A} wins point up, ${B} wins point down. The games are listed below.">${body}<line x1="0" x2="${W}" y1="100" y2="100" vector-effect="non-scaling-stroke"/></svg>
    <div class="axis"><span>${fromYmd(gs[0].date).getFullYear()}</span><span>${fromYmd(gs.at(-1).date).getFullYear()}</span></div>
    <p class="tip" id="tip" data-rest="Point at or tap a bar for the ${bySeason ? "season" : "game"}.">Point at or tap a bar for the ${bySeason ? "season" : "game"}.</p><p class="mute"><span class="ca">Up: ${A} won.</span> <span class="cb">Down: ${B} won.</span> ${unit}</p>`;
}
function ribbonEvents() {
  const svg = main.querySelector(".rib"), tip = document.getElementById("tip");
  if (!svg) return;
  svg.addEventListener("pointermove", e => pick(e)); svg.addEventListener("pointerdown", e => pick(e));
  svg.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { svg.querySelector(".on")?.classList.remove("on"); tip.textContent = tip.dataset.rest; } });
  function pick(e) { const g = e.target.closest("g"); if (!g) return; svg.querySelector(".on")?.classList.remove("on"); g.classList.add("on"); tip.textContent = g.dataset.tip; }
}

/* ---------- Formula 1 ---------- */
async function drawF1(year) {
  const here = location.hash;
  main.innerHTML = `<h1>Formula 1</h1><p class="mute">Loading every season…</p>`;
  let db;
  try { db = await need("f1"); } catch { main.innerHTML = `<h1>Formula 1</h1><p class="note">The history file didn't load. Reload the page to try again.</p>`; return; }
  if (location.hash !== here) return;
  const years = Object.keys(db.seasons).filter(y => db.seasons[y].races.length).reverse();
  if (!years.includes(year)) year = years[0];
  const s = db.seasons[year], done = s.races.length === s.planned, champ = s.drivers[0];
  const table = (name, rows) => rows.length ? `<section><h2>${name}</h2><div class="scroll"><table><tr><th>${name.slice(0, -1)}</th><th>Points</th></tr>${rows.map(r => `<tr><td>${esc(r[0] ?? "")}${r[0] ? ". " : ""}${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</table></div></section>` : "";
  const top = (name, col, rows) => `<section><h2>${name}</h2><div class="scroll"><table><tr><th>Driver</th><th>${col}</th></tr>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${r[1]}</td></tr>`).join("")}</table></div></section>`;
  main.innerHTML = `<h1>${champ ? `${esc(champ[1])} ${done ? "won" : "leads"} ${year}` : `The ${year} season`}</h1>
    <div class="pick"><label>Season<select id="season">${years.map(y => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></label></div>
    <h2>${done ? plural(s.races.length, "race") : `${s.races.length} of ${s.planned} races run`}</h2><div class="scroll"><table><tr><th>Grand Prix</th><th class="l">Date</th><th class="l">Winner</th><th class="l">Car</th><th class="l">Second</th><th class="l">Third</th></tr>
    ${s.races.map(r => `<tr><td>${r[0]}. ${esc(r[2])}</td><td class="l">${longDate(r[1])}</td><td class="l"><b>${esc(r[3][0])}</b></td><td class="l">${esc(r[4])}</td><td class="l">${esc(r[3][1])}</td><td class="l">${esc(r[3][2])}</td></tr>`).join("")}</table></div>
    <div class="two">${table("Drivers", s.drivers)}${table("Constructors", s.teams)}${top("Most race wins, all time", "Wins", db.wins)}${top("Most championships, all time", "Titles", db.titles.slice(0, 25))}</div>`;
}

/* ---------- about ---------- */
async function drawAbout() {
  let r = {};
  try { r = await need("about"); } catch { /* the page still reads well without counts */ }
  const upTo = k => r[k] ? ` ${num(r[k].count)} ${k === "f1" ? "races" : "games"}, up to ${longDate(r[k].last)}.` : "";
  const a = (u, t) => `<a href="${u}">${t}</a>`;
  if (location.hash !== "#/about") return;
  main.innerHTML = `<h1>About the data</h1>
    <p>Scorebook is a personal, non-commercial project. It has no ads, tracking or accounts. The teams you follow are saved only in this browser.</p>
    <h2>Live scores and standings</h2><p>These come straight from ESPN's public web feed to your browser. ESPN doesn't document or guarantee that feed, so it can change or stop without notice. Scorebook is not connected to ESPN or any league.</p>
    <h2>International soccer</h2><p>${a("https://github.com/martj42/international_results", "International football results")} by Mart Jürisoo, public domain (CC0). Men's full internationals since 1872.${upTo("soccer")} Shootouts count as draws, with the winner noted.</p>
    <h2>NFL</h2><p>${a("https://github.com/nflverse/nflverse-data", "nflverse")}, ${a("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Games since the 1999 season, playoffs included.${upTo("nfl")} Moved teams keep their history: the Raiders, Chargers and Rams are counted under their current cities.</p>
    <h2>Baseball</h2><p>${a("https://github.com/chadwickbureau/retrosheet", "Chadwick Bureau's copy")} of Retrosheet. Today's 30 clubs, with the games they played under earlier names and cities, postseason included.${upTo("mlb")} New games arrive when Retrosheet publishes a release.</p>
    <p class="note">The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at ${a("https://www.retrosheet.org", "www.retrosheet.org")}.</p>
    <h2>Formula 1</h2><p>${a("https://github.com/f1db/f1db", "F1DB")}, ${a("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Every championship race since 1950.${upTo("f1")} When drivers shared a winning car, each is credited with the win.</p>
    <p class="mute">Scorebook reshaped these datasets to fit the site. Team names belong to their owners.</p>`;
}

/* ---------- routing ---------- */
function route(moved) {
  const [, page = "scores", ...rest] = location.hash.split("/");
  const args = rest.map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  clearTimeout(timer);
  document.querySelectorAll("nav a").forEach(l => l.getAttribute("href") === "#/" + page ? l.setAttribute("aria-current", "page") : l.removeAttribute("aria-current"));
  document.title = ({standings: "Standings", meetings: "Every meeting", f1: "Formula 1", about: "About the data"}[page] || "Live scores") + " | Scorebook";
  if (page === "standings") drawStandings(args[0]);
  else if (page === "meetings") drawMeetings(...args);
  else if (page === "f1") drawF1(args[0]);
  else if (page === "about") drawAbout();
  else { drawScores(); refresh(true); }
  if (moved === "page") { scrollTo(0, 0); main.focus({preventScroll: true}); }
}
let was = location.hash.split("/")[1];
addEventListener("hashchange", () => {
  if (location.hash === "#main") { history.replaceState(null, "", "#/" + (was || "scores")); main.focus(); return; }
  const now = location.hash.split("/")[1]; route(now !== was || now === "meetings" ? "page" : ""); was = now;
});
main.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  const d = t.dataset;
  if (d.day) goDay(d.day);
  else if (d.filter) { view.filter = d.filter; drawScores(); main.querySelector(`[data-filter="${d.filter}"]`).focus(); }
  else if (d.open) { view.open.has(d.open) ? view.open.delete(d.open) : view.open.add(d.open); drawGames(); }
  else if (d.star) { mine.has(d.star) ? mine.delete(d.star) : mine.add(d.star); store.set("teams", [...mine]); drawGames(); }
  else if ("retry" in d) refresh(false);
  else if ("again" in d) route();
  else if ("all" in d) { document.getElementById("list").tBodies[0].append(document.getElementById("rest").content); t.parentElement.remove(); }
});
main.addEventListener("change", e => {
  const v = id => encodeURIComponent(document.getElementById(id).value), id = e.target.id;
  if (id === "league") location.hash = "#/standings/" + v(id);
  if (id === "season") location.hash = "#/f1/" + v(id);
  if (id === "sport") location.hash = "#/meetings/" + v(id);
  if (id === "ta" || id === "tb") location.hash = `#/meetings/${v("sport")}/${v("ta")}/${v("tb")}`;
});
route();
