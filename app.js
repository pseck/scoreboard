"use strict";
/* ---------- helpers ---------- */
const main = document.getElementById("main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fromYmd = s => new Date(+String(s).slice(0, 4), +String(s).slice(4, 6) - 1, +String(s).slice(6, 8));
const longDate = n => fromYmd(n).toLocaleDateString(loc(), {month: "short", day: "numeric", year: "numeric"});
const num = n => n.toLocaleString(loc());
const own = s => s + (/s$/.test(s) ? "'" : "'s");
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
  s.src = `data/${name}.js${name.startsWith("lang/") ? "?v=5" : ""}`;
  s.onload = () => ok(files[name]);
  s.onerror = () => { delete waiting[name]; s.remove(); no(new Error(name)); };
  document.head.append(s);
});

/* ---------- languages ---------- */
/* The English text is the key. Each other language is a file in data/lang; anything it lacks stays in English. */
const LANGS = {en: "English", es: "Español", fr: "Français", pt: "Português", de: "Deutsch", it: "Italiano", ru: "Русский", ar: "العربية", hi: "हिन्दी", zh: "中文", ja: "日本語", id: "Bahasa Indonesia", sw: "Kiswahili"};
const RTL = new Set(["ar"]);
let lang = "en", dict = {}, regions;
const missing = new Set();
const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m) : s;
const T = (key, v) => { if (!(key in dict) && lang !== "en") missing.add(key); return fill(dict[key] ?? key, v); };
/* For names that come with the data: translate the ones we know, leave the rest alone */
const known = s => dict[s] ?? s;
const plural = (n, one, many = one + "s") => T("{n} " + (new Intl.PluralRules(lang).select(n) === "one" ? one : many), {n: num(n)});
/* The reader's own regional format if it is in the chosen language, so times follow their 12 or 24 hour habit */
const loc = () => {
  const l = (navigator.languages || []).find(x => x.split("-")[0] === lang) || {en: "en-US", zh: "zh-CN"}[lang] || lang;
  // Some regions default to other digits or calendars; scores and seasons here use 0 to 9 and Gregorian years
  return l.includes("-u-") ? l : l + "-u-ca-gregory-nu-latn";
};

const CODES = {"Ivory Coast": "CI", "DR Congo": "CD", "Congo DR": "CD", "Congo": "CG", "Turkey": "TR", "Czech Republic": "CZ", "USA": "US", "Republic of Ireland": "IE", "China PR": "CN",
  "Great Britain": "GB", "Macau": "MO", "Hong Kong": "HK", "Hong Kong, China": "HK", "Palestine": "PS", "Myanmar": "MM", "Bosnia-Herzegovina": "BA", "United States Virgin Islands": "VI", "Chinese Taipei": "TW", "Korea Republic": "KR", "Falkland Islands": "FK", "Saint Vincent and the Grenadines": "VC", "Micronesia": "FM", "Sint Maarten": "SX"};
/* Country names come from the browser, which knows them in every language */
function nation(name) {
  if (lang === "en" || !name) return name;
  if (name in dict) return dict[name];
  if (!regions) {
    regions = new Map(Object.entries(CODES));
    const en = new Intl.DisplayNames(["en"], {type: "region", fallback: "none"}), abc = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    for (const a of abc) for (const b of abc) { const n = en.of(a + b); if (n && !regions.has(n)) { regions.set(n, a + b); regions.set(n.replace("St.", "Saint").replace("&", "and"), a + b); } }
  }
  const code = regions.get(name);
  return code ? new Intl.DisplayNames([lang], {type: "region", style: ["HK", "MO", "PS", "MM"].includes(code) ? "short" : "long"}).of(code) : name;
}
const NATIONAL = new Set("wc wwc fr frw unl afcon wcqe fiba wbc omh rwc six rtest".split(" "));
const teamName = (g, name) => name === "TBD" ? T("TBD") : g.league.sport === "Cricket" || NATIONAL.has(g.league.id) ? nation(name) : name;

/* Game status arrives in English in a few fixed shapes */
const nth = s => { const m = /^(\d+)(st|nd|rd|th)$/.exec(s); return m ? T("{n}th", {n: m[1]}) : known(s); };
function inWords(s) {
  if (lang === "en" || !s) return s;
  if (s in dict) return dict[s];
  let m;
  if ((m = /^([\d:.]+) - (\w+)$/.exec(s))) return `${m[1]} - ${nth(m[2])}`;
  if ((m = /^End of (\w+)$/.exec(s))) return T("End of {p}", {p: nth(m[1])});
  if ((m = /^(Top|Bot|Bottom|Mid|Middle|End) (\w+)$/.exec(s))) return `${T(m[1])} ${nth(m[2])}`;
  if ((m = /^Final\/(.+)$/.exec(s))) return `${T("Final")}/${known(m[1])}`;
  if ((m = /^(Qualifying )?(\d+)(?:st|nd|rd|th) Round$/.exec(s))) return T(m[1] ? "Qualifying round {n}" : "Round {n}", {n: m[2]});
  if ((m = /^(Round|Round of|Group|Day) (\w+)$/.exec(s))) return T(`${m[1]} {n}`, {n: m[2]});
  if ((m = /^(\d+)(?:st|nd|rd|th) (Test|T20I|T20|ODI|Match)$/.exec(s))) return `${T(m[2])} ${m[1]}`;
  if ((m = /^(.+) \(DLS method\)$/.exec(s))) return `${inWords(m[1])} (DLS)`;
  if ((m = /^(.+) won by an innings and (\d+) runs?$/.exec(s))) return T("{a} won by an innings and {n} runs", {a: nation(m[1]), n: m[2]});
  if ((m = /^Match (drawn|tied) \((.+) won (?:on|the) (1st innings|Super Over)\)$/.exec(s))) return `${T("Match " + m[1])} (${T(m[3] === "Super Over" ? "{a} won the Super Over" : "{a} led on first innings", {a: nation(m[2])})})`;
  if ((m = /^(.+) won by (\d+) (run|wicket)s?(?: \(with (\d+) balls? remaining\))?$/.exec(s))) return T(`{a} won by {n} ${m[3]}s`, {a: nation(m[1]), n: m[2]}) + (m[4] ? T(" ({n} balls left)", {n: m[4]}) : "");
  if ((m = /^(.+) won the toss and elected to (field|bat)/.exec(s))) return T(`{a} won the toss and chose to ${m[2]}`, {a: nation(m[1])});
  if ((m = /^W (.+)$/.exec(s))) return T("Women: {x}", {x: known(m[1])});
  return s;
}

async function setLang(l) {
  if (l !== "en") try { dict = await need("lang/" + l); } catch { l = "en"; }
  if (l === "en") dict = {};
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL.has(l) ? "rtl" : "ltr";
  document.querySelectorAll("[data-t]").forEach(e => { e.textContent = T(e.dataset.t); });
  const box = document.getElementById("lang");
  if (!box) return; // an older cached page without the menu
  box.innerHTML = Object.entries(LANGS).map(([k, n]) => `<option value="${k}" lang="${k}" ${k === l ? "selected" : ""}>${n}</option>`).join("");
  box.setAttribute("aria-label", T("Language"));
}

/* ---------- live feed ---------- */
const API = "https://site.api.espn.com/apis/";
/* id, name, path in the feed, and "-" where the feed has no standings */
const FEED = {
  Football: `nfl|NFL|football/nfl
    cfb|College football|football/college-football
    ufl|UFL|football/ufl`,
  Basketball: `nba|NBA|basketball/nba
    wnba|WNBA|basketball/wnba
    mcb|Men's college basketball|basketball/mens-college-basketball
    wcb|Women's college basketball|basketball/womens-college-basketball
    gleague|NBA G League|basketball/nba-development
    nbl|Australian NBL|basketball/nbl
    fiba|FIBA World Cup|basketball/fiba|-`,
  Baseball: `mlb|MLB|baseball/mlb
    cbase|College baseball|baseball/college-baseball
    csoft|College softball|baseball/college-softball|-
    wbc|World Baseball Classic|baseball/world-baseball-classic|-
    carib|Caribbean Series|baseball/caribbean-series|-`,
  Hockey: `nhl|NHL|hockey/nhl
    pwhl|PWHL|hockey/pwhl
    mch|Men's college hockey|hockey/mens-college-hockey
    wch|Women's college hockey|hockey/womens-college-hockey|-
    omh|Olympic men's hockey|hockey/olympics-mens-ice-hockey|-`,
  Soccer: `wc|Men's World Cup|soccer/fifa.world|-
    wwc|Women's World Cup|soccer/fifa.wwc|-
    ucl|Champions League|soccer/uefa.champions
    uwcl|Women's Champions League|soccer/uefa.wchampions|-
    epl|Premier League|soccer/eng.1
    wsl|Women's Super League|soccer/eng.w.1
    liga|La Liga|soccer/esp.1
    seriea|Serie A|soccer/ita.1
    bund|Bundesliga|soccer/ger.1
    ligue1|Ligue 1|soccer/fra.1
    mls|MLS|soccer/usa.1
    nwsl|NWSL|soccer/usa.nwsl
    mx|Liga MX|soccer/mex.1
    fr|Men's internationals|soccer/fifa.friendly|-
    frw|Women's internationals|soccer/fifa.friendly.w|-
    unl|UEFA Nations League|soccer/uefa.nations
    afcon|Africa Cup of Nations|soccer/caf.nations
    wcqe|World Cup qualifying, Europe|soccer/fifa.worldq.uefa|-
    uel|Europa League|soccer/uefa.europa
    uecl|Conference League|soccer/uefa.europa.conf|-
    lib|Copa Libertadores|soccer/conmebol.libertadores
    suda|Copa Sudamericana|soccer/conmebol.sudamericana|-
    cafcl|CAF Champions League|soccer/caf.champions|-
    acl|AFC Champions League|soccer/afc.champions|-
    ccc|Concacaf Champions Cup|soccer/concacaf.champions|-
    fa|FA Cup|soccer/eng.fa|-
    efl|Carabao Cup|soccer/eng.league_cup|-
    eng2|Championship|soccer/eng.2
    eng3|League One|soccer/eng.3|-
    eng4|League Two|soccer/eng.4|-
    sco|Scottish Premiership|soccer/sco.1|-
    ned|Eredivisie|soccer/ned.1|-
    por|Portuguese Primeira Liga|soccer/por.1|-
    bel|Belgian Pro League|soccer/bel.1|-
    tur|Turkish Super Lig|soccer/tur.1|-
    gre|Greek Super League|soccer/gre.1|-
    bra|Brazilian Serie A|soccer/bra.1
    arg|Argentine Primera|soccer/arg.1|-
    col|Colombian Primera A|soccer/col.1|-
    chi|Chilean Primera|soccer/chi.1|-
    rsa|South African Premiership|soccer/rsa.1
    nga|Nigerian Professional League|soccer/nga.1
    gha|Ghanaian Premier League|soccer/gha.1|-
    ken|Kenyan Premier League|soccer/ken.1|-
    uga|Ugandan Premier League|soccer/uga.1|-
    ksa|Saudi Pro League|soccer/ksa.1
    jpn|J.League|soccer/jpn.1
    chn|Chinese Super League|soccer/chn.1|-
    ind|Indian Super League|soccer/ind.1
    idn|Indonesian Super League|soccer/idn.1|-
    aus|A-League Men|soccer/aus.1|-
    usl|USL Championship|soccer/usa.usl.1|-
    csm|Men's college soccer|soccer/usa.ncaa.m.1|-
    csw|Women's college soccer|soccer/usa.ncaa.w.1|-`,
  Cricket: `cricket|Cricket||-`,
  Tennis: `wta|Women's tennis|tennis/wta|-
    atp|Men's tennis|tennis/atp|-`,
  Golf: `lpga|LPGA Tour|golf/lpga|-
    pga|PGA Tour|golf/pga|-
    dpwt|DP World Tour|golf/eur|-
    champ|PGA Tour Champions|golf/champions-tour|-
    liv|LIV Golf|golf/liv|-`,
  Racing: `f1|Formula 1|racing/f1
    nascar|NASCAR Cup|racing/nascar-premier
    nascar2|NASCAR O'Reilly Series|racing/nascar-secondary|-
    nascar3|NASCAR Trucks|racing/nascar-truck|-
    indy|IndyCar|racing/irl`,
  Rugby: `rwc|Rugby World Cup|rugby/164205|-
    six|Six Nations|rugby/180659
    rtest|Rugby internationals|rugby/289234|-
    rchamp|Rugby Champions Cup|rugby/271937|-
    urc|United Rugby Championship|rugby/270557
    prem|English Prem Rugby|rugby/267979
    top14|French Top 14|rugby/270559
    super|Super Rugby Pacific|rugby/242041|-
    mlr|Major League Rugby|rugby/289262|-
    nrl|Rugby league|rugby-league/3`,
  Fighting: `ufc|UFC|mma/ufc|-
    pfl|PFL|mma/pfl|-`,
  Volleyball: `wvb|Women's college volleyball|volleyball/womens-college-volleyball
    mvb|Men's college volleyball|volleyball/mens-college-volleyball|-`,
  Lacrosse: `pll|Premier Lacrosse League|lacrosse/pll
    nll|National Lacrosse League|lacrosse/nll
    wlax|Women's college lacrosse|lacrosse/womens-college-lacrosse|-
    mlax|Men's college lacrosse|lacrosse/mens-college-lacrosse|-`,
  "More sports": `afl|Australian football (AFL)|australian-football/afl
    fh|Women's college field hockey|field-hockey/womens-college-field-hockey|-
    wwp|Women's college water polo|water-polo/womens-college-water-polo|-
    mwp|Men's college water polo|water-polo/mens-college-water-polo|-`,
};
const LEAGUES = Object.entries(FEED).flatMap(([sport, list]) => list.split("\n").map(line => {
  const [id, name, path, none] = line.trim().split("|");
  return {id, name, path, sport, table: !none};
}));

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
  if (league.sport === "Cricket") return readCricket(json, league);
  if (league.sport === "Tennis") return readTennis(json, league);
  if (league.sport === "Golf") return readGolf(json, league);
  const solo = league.sport === "Racing" || league.sport === "Fighting";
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
        who: [...(p.competitors || [])].sort((a, b) => a.order - b.order).map(x => ({name: x.athlete?.displayName || T("TBD"), won: !!x.winner}))}));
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

const stateOf = type => ({state: type?.state || "pre", detail: type?.shortDetail || type?.detail || "", tbd: /TBD/.test(type?.shortDetail || ""),
  off: /postpon|cancel|suspend|abandon|walkover/i.test(type?.description || "")});
const noTeam = {color: "", rank: 0, record: "", line: [], abbr: ""};

function readCricket(json, league) {
  return (json.sports?.[0]?.leagues || []).flatMap(l => (l.events || []).map(e => {
    const f = e.fullStatus || {};
    return {id: league.id + e.id, league, at: new Date(e.date), ...stateOf(f.type), detail: f.type?.state === "in" ? "Live" : f.type?.shortDetail || "",
      group: l.name, sub: f.type?.state === "pre" ? e.title || "" : f.longSummary || e.summary || "", tv: e.broadcast || "", venue: e.location || "", name: e.name, last: "", wide: true,
      teams: [...(e.competitors || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(c => ({...noTeam, id: c.id, name: c.displayName, full: c.displayName, abbr: c.abbreviation || "",
        color: (c.color || "").replace("#", ""), score: c.score || "", won: !!c.winner}))};
  }));
}

/* Both tours list every event of a Grand Slam, so each keeps its own draws */
function readTennis(json, league) {
  const own = league.id === "atp" ? /^men|^boys/i : /^women|^mixed|^girls/i;
  return (json.events || []).flatMap(e => (e.groupings || []).filter(g => own.test(g.grouping?.displayName || "")).flatMap(g => (g.competitions || [])
    .filter(c => ymd(new Date(c.date)) === view.date && c.competitors?.length === 2).map(c => ({
      id: league.id + e.id + "-" + c.id, league, at: new Date(c.date), ...stateOf(c.status?.type), group: `${e.name}, ${T(g.grouping.displayName.toLowerCase())}`,
      sub: c.round?.displayName === "Final" ? "The final" : c.round?.displayName || "", tv: c.broadcast || "", venue: c.venue?.court || c.venue?.fullName || "", name: e.name, last: "",
      teams: c.competitors.map((p, i) => ({...noTeam, id: p.id, name: p.athlete?.displayName || p.roster?.displayName || p.roster?.shortDisplayName || "TBD", full: "",
        abbr: p.athlete?.shortName || p.roster?.shortDisplayName || "", record: p.athlete?.flag?.alt || "", won: !!p.winner, line: (p.linescores || []).map(l => l.value),
        score: (p.linescores || []).filter((l, n) => l.winner ?? l.value > (c.competitors[1 - i].linescores?.[n]?.value ?? 99)).length}))}))));
}

function readGolf(json, league) {
  return (json.events || []).map(e => {
    const c = e.competitions?.[0] || {}, day = d => d ? new Date(d).toLocaleDateString(loc(), {month: "short", day: "numeric", timeZone: "UTC"}) : "";
    return {id: league.id + e.id, league, at: new Date(e.date), ...stateOf(c.status?.type || e.status?.type), name: e.name, tv: c.broadcast || "", venue: "",
      dates: T("{a} to {b}", {a: day(e.date), b: day(e.endDate)}), board: [...(c.competitors || [])].sort((a, b) => a.order - b.order).slice(0, 15)
        .map(p => ({name: p.athlete?.displayName || p.team?.displayName || "TBD", score: typeof p.score === "object" ? p.score?.displayValue : p.score}))};
  });
}

/* ---------- scores ---------- */
const view = {date: ymd(new Date()), filter: "All", find: "", long: new Set(), open: new Set(), games: {}, failed: new Set(), pending: new Set(), checked: null};
let timer, run = 0;
const mine = new Set(store.get("teams", []));
const teamKey = (g, t) => `${g.league.id}:${t.id}`;
const isMine = g => g.teams?.some(t => mine.has(teamKey(g, t)));

/* The feed files a match under its date where it is played, so today also needs the current list for ones already under way */
async function loadCricket(league) {
  const url = `${API}v2/scoreboard/header?sport=cricket&region=us&lang=en`, today = view.date === ymd(new Date());
  const [day, now] = await Promise.all([getJson(`${url}&dates=${view.date}`), today ? getJson(url) : {}]);
  const list = readFeed(day, league), ids = new Set(list.map(g => g.id));
  return [...list, ...readFeed(now, league).filter(g => !ids.has(g.id) && (g.state === "in" || ymd(g.at) === view.date))];
}

async function loadLeague(league, me) {
  view.pending.add(league.id);
  try {
    const games = league.sport === "Cricket" ? await loadCricket(league)
      : readFeed(await getJson(`${API}site/v2/sports/${league.path}/scoreboard?dates=${view.date}`), league);
    if (me !== run) return;
    view.games[league.id] = games;
    view.failed.delete(league.id);
    view.checked = new Date();
  } catch (e) {
    if (me !== run) return;
    // Out of season the feed answers 400 or 404 for some competitions: that means no games, not a fault
    if (/^40[04]$/.test(e.message)) { view.games[league.id] = []; view.failed.delete(league.id); } else view.failed.add(league.id);
  }
  if (me === run) { view.pending.delete(league.id); soonDraw(); }
}
/* Many leagues answer at once: draw at most five times a second */
let drawTimer;
const soonDraw = () => { drawTimer ??= setTimeout(() => { drawTimer = undefined; drawGames(); }, 200); };

function refresh(all) {
  clearTimeout(timer);
  const me = all ? ++run : run;
  if (all) { view.pending.clear(); }
  const soon = g => g.state === "in" || (g.state === "pre" && !g.off && g.at - Date.now() < 6e5);
  const list = LEAGUES.filter(l => all || view.failed.has(l.id) || (view.games[l.id] || []).some(soon));
  list.forEach(l => view.pending.add(l.id));
  // Ten requests at a time, so a phone on a slow connection sees the first scores early
  const queue = [...list], worker = async () => { while (queue.length && me === run) await loadLeague(queue.shift(), me); };
  Promise.all(Array.from({length: 10}, worker)).then(() => {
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
  const time = g.at.toLocaleTimeString(loc(), {hour: "numeric", minute: "2-digit"});
  const top = g.off ? esc(inWords(g.detail || "Postponed")) : g.state === "in" ? `<b class="live">${esc(inWords(g.detail))}</b>`
    : g.state === "post" ? esc(inWords(g.detail)) : g.tbd ? T("Time TBD") : ymd(g.at) === view.date ? time
    : `${g.at.toLocaleDateString(loc(), {weekday: "short"})} ${time}`;
  return `<span class="st" style="color:inherit"><div>${top}</div>${g.tv && g.state !== "post" ? `<span>${esc(g.tv)}</span>` : ""}</span>`;
}

function gameHtml(g) {
  const open = view.open.has(g.id), id = "d" + g.id;
  if (g.bouts) return eventHtml(g, open, id);
  if (g.board) return golfHtml(g, open, id);
  const over = g.state === "post", draw = over && !g.teams.some(t => t.won);
  const rows = g.teams.map(t => `<div class="tm ${over && !draw ? (t.won ? "won" : "lost") : ""}"><i ${color(t.color)}></i>
    <span class="nm">${t.rank ? `<small style="margin:0 4px 0 0">${t.rank}</small>` : ""}${esc(teamName(g, t.name))}${t.record && g.state !== "in" ? `<small>${esc(g.league.sport === "Tennis" ? nation(t.record) : t.record)}</small>` : ""}</span>
    <span class="pt ${g.wide ? "wide" : ""}">${g.state === "pre" ? "" : esc(t.score)}</span></div>`).join("");
  return `<div class="game"><button class="row" data-open="${esc(g.id)}" aria-expanded="${open}" aria-controls="${esc(id)}"><div>${rows}${g.wide && g.sub ? `<div class="sub">${esc(inWords(g.sub))}</div>` : ""}</div>${status(g)}</button>
    ${open ? `<div class="more" id="${esc(id)}">${moreHtml(g)}</div>` : ""}</div>`;
}

function moreHtml(g) {
  const n = Math.max(...g.teams.map(t => t.line.length));
  const line = n ? `<div class="scroll"><table class="line"><tr><th>${T(g.league.sport === "Tennis" ? "Set" : "Team")}</th>${Array.from({length: n}, (_, i) => `<th>${i + 1}</th>`).join("")}<th>${T("Total")}</th></tr>
    ${g.teams.map(t => `<tr><td>${esc(t.abbr)}</td>${Array.from({length: n}, (_, i) => `<td>${esc(t.line[i] ?? "")}</td>`).join("")}<td><b>${esc(t.score)}</b></td></tr>`).join("")}</table></div>` : "";
  const place = [g.sub && !g.wide && inWords(g.sub), g.venue, g.tv && T("On {tv}", {tv: g.tv})].filter(Boolean).map(esc).join(". ");
  const pair = historyLink(g);
  return `${line}${g.last && g.state === "in" ? `<p><b>${T("Last play:")}</b> <span lang="en">${esc(g.last)}</span></p>` : ""}${place ? `<p class="mute">${place}</p>` : ""}
    <div class="acts">${pair ? `<a class="btn" href="${pair}">${T("Every past meeting")}</a>` : ""}
    ${g.teams.filter(t => t.id && t.name !== "TBD").map(t => { const k = teamKey(g, t), on = mine.has(k);
      return `<button class="star" data-star="${esc(k)}" aria-pressed="${on}">${T(on ? "Following {a}" : "Follow {a}", {a: esc(teamName(g, t.name))})}</button>`; }).join("")}</div>`;
}

function golfHtml(g, open, id) {
  const lead = g.board[0], top = lead && g.state !== "pre" ? `${T(g.state === "post" ? "Won by {a}" : "Leader: {a}", {a: `<b>${esc(lead.name)}</b>`})} ${esc(lead.score)}` : g.dates;
  return `<div class="game"><button class="row" data-open="${esc(g.id)}" aria-expanded="${open}" aria-controls="${esc(id)}"><div><div class="nm"><b>${esc(g.name)}</b></div><div class="nm">${top}</div></div>${status(g)}</button>
    ${open ? `<div class="more" id="${esc(id)}"><p class="mute">${g.dates}</p>${g.state !== "pre" && lead ? `<table class="line"><tr><th>${T("Player")}</th><th>${T("To par")}</th></tr>${g.board.map(p => `<tr><td>${esc(p.name)}</td><td><b>${esc(p.score)}</b></td></tr>`).join("")}</table>` : `<p>${T("The leaderboard appears here once play starts.")}</p>`}</div>` : ""}</div>`;
}

function eventHtml(g, open, id) {
  const race = g.league.sport === "Racing", fights = [...g.bouts].reverse();
  const main = race ? g.bouts.at(-1) : fights[0];
  const lead = race ? (main?.state === "post" ? T("Won by {a}", {a: esc(main.who[0]?.name)}) : `${T("Race")} ${main ? main.at.toLocaleDateString(loc(), {weekday: "short", month: "short", day: "numeric"}) : ""}`)
    : main ? main.who.map(w => w.won ? `<b>${esc(w.name)}</b>` : esc(w.name)).join(" vs. ") : "";
  const detail = race
    ? `<table class="line">${g.bouts.map(b => `<tr><td>${esc(inWords(b.label || "Race"))}</td><td class="l">${b.state === "post" ? b.who.slice(0, 3).map(w => esc(w.name)).join(", ")
        : b.at.toLocaleString(loc(), {weekday: "short", hour: "numeric", minute: "2-digit"})}</td></tr>`).join("")}</table>`
    : `<table class="line">${fights.map(b => `<tr><td>${esc(inWords(b.label))}</td><td class="l">${b.who.map(w => w.won ? `<b>${esc(w.name)}</b>` : esc(w.name)).join(" vs. ")}</td></tr>`).join("")}</table><p class="mute">${T("Winners in bold.")}</p>`;
  return `<div class="game"><button class="row" data-open="${esc(g.id)}" aria-expanded="${open}" aria-controls="${esc(id)}"><div><div class="nm"><b>${esc(g.name)}</b></div><div class="nm">${lead}</div></div>${status(g)}</button>
    ${open ? `<div class="more" id="${esc(id)}"><div class="scroll">${detail}</div></div>` : ""}</div>`;
}

const FILTERS = ["All", "Live now", ...Object.keys(FEED)];
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const rank = g => g.state === "in" ? 0 : g.state === "pre" ? 1 : 2;

function drawScores() {
  const d = fromYmd(view.date), today = ymd(new Date());
  const title = view.date === today ? T("Today's scores") : d.toLocaleDateString(loc(), {weekday: "long", month: "long", day: "numeric"});
  main.innerHTML = `<h1>${title}</h1>
    <div class="days" role="group" aria-label="${T("Pick a day")}"><button data-day="${ymd(addDays(d, -7))}" aria-label="${T("A week earlier")}">&lsaquo;</button>
    ${[-3, -2, -1, 0, 1, 2, 3].map(i => { const x = addDays(d, i), k = ymd(x);
      const name = k === today ? T("Today") : x.toLocaleDateString(loc(), {weekday: "short"});
      return `<button data-day="${k}" class="${Math.abs(i) > 2 ? "far" : ""} ${name.length > 5 ? "long" : ""}" aria-pressed="${!i}">${name}<b>${x.getDate()}</b></button>`; }).join("")}
    <button data-day="${ymd(addDays(d, 7))}" aria-label="${T("A week later")}">&rsaquo;</button></div>
    <div class="chips" role="group" aria-label="${T("Filter by sport")}">${FILTERS.map(f => `<button data-filter="${f}" aria-pressed="${f === view.filter}">${T(f)}</button>`).join("")}</div>
    <label class="find">${T("Find a team, player or competition")}<input id="find" type="search" value="${esc(view.find)}" autocomplete="off"></label>
    <div id="games" aria-live="off"></div>`;
  drawGames();
}

function drawGames() {
  const box = document.getElementById("games");
  if (!box) return;
  const focus = document.activeElement?.dataset, key = focus?.open ? `[data-open="${focus.open}"]` : focus?.star ? `[data-star="${focus.star}"]` : "";
  const fits = l => view.filter === "All" || view.filter === "Live now" || l.sport === view.filter;
  const shown = LEAGUES.filter(fits);
  const want = fold(view.find.trim()), hit = g => !want || fold([g.league.name, T(g.league.name), g.group, g.name, ...(g.teams || []).flatMap(t => [t.name, t.full, teamName(g, t.name)]),
    ...(g.bouts || []).flatMap(b => b.who.map(w => w.name)), ...(g.board || []).map(p => p.name)].join(" ")).includes(want);
  const pick = l => (view.games[l.id] || []).filter(g => (view.filter !== "Live now" || g.state === "in") && hit(g)).sort((a, b) => rank(a) - rank(b) || a.at - b.at);
  const starred = shown.flatMap(pick).filter(isMine);
  const LONG = 24;
  const block = (name, games) => {
    if (!games.length) return "";
    const list = view.long.has(name) ? games : games.slice(0, LONG);
    return `<section><h2>${esc(name)}</h2><div class="games">${list.map(gameHtml).join("")}</div>${games.length > list.length ? `<p><button data-long="${esc(name)}">${T("Show all {n} games", {n: num(games.length)})}</button></p>` : ""}</section>`;
  };
  // Cricket and tennis put many tournaments under one heading, so give each its own
  const blocks = l => {
    const list = pick(l).filter(g => !isMine(g)), groups = [...new Set(list.map(g => g.group))];
    return groups.map(n => block(n ? T("{s}: {n}", {s: T(l.sport), n}) : T(l.name), list.filter(g => g.group === n))).join("");
  };
  const some = shown.some(l => pick(l).length), busy = shown.some(l => view.pending.has(l.id) && !view.games[l.id]);
  const failed = shown.filter(l => view.failed.has(l.id)), none = shown.filter(l => view.games[l.id] && !view.games[l.id].length);
  const list = ls => ls.map(l => esc(T(l.name))).join(", ");
  box.innerHTML = block(T("Teams you follow"), starred) + shown.map(blocks).join("")
    + (!some && !busy && failed.length < shown.length ? `<p>${want ? T('Nothing on this day matches "{q}". Try another day or a shorter name.', {q: esc(view.find.trim())}) : view.filter === "Live now" ? T("Nothing is being played right now. Pick All to see the day's schedule.") : T("No games on this day. Try another day or sport.")}</p>` : "")
    + (busy ? `<p class="mute">${T("Loading more competitions…")}</p>` : "")
    + (failed.length && !busy ? `<p class="note">${failed.length > 6 ? T("The score feed didn't answer for {n} competitions.", {n: failed.length}) : T("The score feed didn't answer for: {list}.", {list: list(failed)})} ${failed.some(l => view.games[l.id]) ? T("Scores shown for these may be old.") : ""} <button data-retry>${T("Try again")}</button></p>` : "")
    + (some && none.length && view.filter !== "Live now" && !want && !busy ? `<p class="mute">${none.length > 8 ? T("Nothing scheduled on this day in {n} other competitions.", {n: none.length}) : T("Nothing scheduled on this day in: {list}.", {list: list(none)})}</p>` : "")
    + (view.checked ? `<p class="mute">${T("Last checked {time}.", {time: view.checked.toLocaleTimeString(loc(), {hour: "numeric", minute: "2-digit", second: "2-digit"})})} ${T("College lists show featured games. Times are in your time zone.")}</p>` : "");
  if (key) box.querySelector(key)?.focus();
}

function goDay(k) { view.date = k; view.games = {}; view.failed.clear(); view.open.clear(); view.long.clear(); drawScores(); refresh(true); }

/* ---------- standings ---------- */
const TABLES = {
  Football: [["W", "wins"], ["L", "losses"], ["T", "ties"], ["Pct", "winPercent"], ["PF", "pointsFor"], ["PA", "pointsAgainst"], ["Diff", "pointDifferential"], ["Streak", "streak"]],
  Basketball: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"], ["GB", "gamesBehind"], ["Diff", "differential"], ["Last 10", "Last Ten Games"], ["Streak", "streak"]],
  Baseball: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"], ["GB", "gamesBehind"], ["Diff", "pointDifferential"], ["Last 10", "Last Ten Games"], ["Streak", "streak"]],
  Hockey: [["GP", "gamesPlayed"], ["W", "wins"], ["L", "losses"], ["OTL", "otLosses"], ["Pts", "points"], ["GF", "pointsFor"], ["GA", "pointsAgainst"], ["Diff", "pointDifferential"], ["Streak", "streak"]],
  Soccer: [["P", "gamesPlayed"], ["W", "wins"], ["D", "ties"], ["L", "losses"], ["GF", "pointsFor"], ["GA", "pointsAgainst"], ["GD", "pointDifferential"], ["Pts", "points"]],
  Racing: [["Pts", "championshipPts"], ["Wins", "wins"]],
  Rugby: [["P", "gamesPlayed"], ["W", "gamesWon"], ["D", "gamesDrawn"], ["L", "gamesLost"], ["PF", "pointsFor"], ["PA", "pointsAgainst"], ["Diff", "pointsDifference"], ["Bonus", "bonusPoints"], ["Pts", "points"]],
  Volleyball: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"]],
  Lacrosse: [["W", "wins"], ["L", "losses"], ["Pct", "winPercent"], ["GF", "pointsFor"], ["GA", "pointsAgainst"], ["Diff", "pointDifferential"]],
  "More sports": [["P", "gamesPlayed"], ["W", "wins"], ["D", "ties"], ["L", "losses"], ["PF", "pointsFor"], ["PA", "pointsAgainst"], ["%", "percentage"], ["Pts", "points"]],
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
  const lg = LEAGUES.find(l => l.id === id && l.table) || LEAGUES[0];
  main.innerHTML = `<h1>${T("Standings")}</h1><div class="pick"><label>${T("Competition")}<select id="league">${Object.keys(TABLES).map(k => `<optgroup label="${esc(T(k))}">${LEAGUES.filter(l => l.sport === k && l.table).map(l => `<option value="${l.id}" ${l === lg ? "selected" : ""}>${esc(T(l.name))}</option>`).join("")}</optgroup>`).join("")}</select></label></div><div id="tables"><p class="mute">${T("Loading standings…")}</p></div>`;
  const here = location.hash;
  let html;
  try {
    const n = s => parseFloat(s) || 0, by = {Hockey: "points", Racing: "championshipPts", Rugby: "points", "More sports": "points"}[lg.sport] || "winPercent";
    const tables = readTables(await getJson(`${API}v2/sports/${lg.path}/standings`));
    html = tables.map(t => {
      t.rows.sort((a, b) => a.stat.rank && b.stat.rank ? n(a.stat.rank) - n(b.stat.rank) : n(b.stat[by]) - n(a.stat[by]) || n(b.stat.wins) - n(a.stat.wins) || n(b.stat.pointDifferential) - n(a.stat.pointDifferential));
      const cols = TABLES[lg.sport].filter(([, k]) => t.rows.some(r => (r.stat[k] ?? "") !== "") || (k === "championshipPts" && t.rows.some(r => r.stat.points)));
      // Drop columns the feed leaves at zero for everyone, unless the season simply hasn't started
      const some = cols.filter(([, k]) => t.rows.some(r => /[1-9]/.test(r.stat[k] ?? ""))), started = some.length > 0;
      if (started) cols.splice(0, cols.length, ...cols.filter(c => some.includes(c) || ["wins", "losses", "ties", "gamesWon", "gamesLost", "gamesDrawn", "championshipPts"].includes(c[1])));
      return `<section><h2>${esc(inWords(t.name))}</h2><div class="scroll"><table><tr><th>${T(lg.sport === "Racing" ? "Name" : "Team")}</th>${cols.map(([h]) => `<th>${T(h)}</th>`).join("")}</tr>
        ${t.rows.map((r, i) => `<tr><td>${i + 1}. ${esc(NATIONAL.has(lg.id) ? nation(r.name) : r.name)}</td>${cols.map(([, k]) => `<td>${esc(String((r.stat[k] ?? (k === "championshipPts" ? r.stat.points : "")) || "").replace(/^[WLTD](?=\d+$)/, c => T(c)))}</td>`).join("")}</tr>`).join("")}</table></div></section>`;
    }).join("");
    html = html ? `<div class="two">${html}</div><p class="mute">${T("Ordered by record. Leagues break ties by their own rules, so tied teams may be placed differently in the official table. Between seasons, the feed shows the last final table.")}</p>` : `<p>${T("The feed has no standings for this competition right now.")}</p>`;
  } catch { html = `<p class="note">${T("The standings feed didn't answer.")} <button data-again>${T("Try again")}</button></p>`; }
  if (location.hash === here) document.getElementById("tables").innerHTML = html;
}

/* ---------- every meeting ---------- */
const draws = {level: "draw", levelled: "Drew"}, ties = {level: "tie", levelled: "Tied"};
const SPORTS = {
  soccer: {name: "Soccer: men's national teams", unit: "goals", since: "1872", ...draws}, wsoccer: {name: "Soccer: women's national teams", unit: "goals", since: "1956", ...draws},
  nba: {name: "Basketball: NBA", unit: "points", since: "1946", ...ties}, wnba: {name: "Basketball: WNBA", unit: "points", since: "2002", ...ties},
  mlb: {name: "Baseball: MLB", unit: "runs", since: "1876", ...ties}, nhl: {name: "Hockey: NHL", unit: "goals", since: "1917", ...ties},
  nfl: {name: "Football: NFL", unit: "points", since: "1999", ...ties},
};
const START = {soccer: ["Brazil", "Argentina"], wsoccer: ["United States", "Germany"], nba: ["Boston Celtics", "Los Angeles Lakers"], wnba: ["New York Liberty", "Las Vegas Aces"],
  mlb: ["New York Yankees", "Boston Red Sox"], nhl: ["Montreal Canadiens", "Toronto Maple Leafs"], nfl: ["Dallas Cowboys", "Philadelphia Eagles"]};
/* Which record book a live game belongs to. Names there match the feed's, except these. */
const BOOK = {nfl: "nfl", mlb: "mlb", nba: "nba", wnba: "wnba", nhl: "nhl", wc: "soccer", fr: "soccer", unl: "soccer", afcon: "soccer", wcqe: "soccer", wwc: "wsoccer", frw: "wsoccer"};
const SAME = {"Türkiye": "Turkey", "Czechia": "Czech Republic", "Congo DR": "DR Congo", "Bosnia-Herzegovina": "Bosnia and Herzegovina", "Ireland": "Republic of Ireland", "Côte d'Ivoire": "Ivory Coast", "USA": "United States", "Cabo Verde": "Cape Verde", "St. Martin": "Saint Martin", "St. Vincent and the Grenadines": "Saint Vincent and the Grenadines", "Catalunya": "Catalonia"};
function historyLink(g) {
  const book = BOOK[g.league.id];
  return book && g.teams.every(t => t.full && t.full !== "TBD") ? `#/meetings/${book}/${g.teams.map(t => encodeURIComponent(SAME[t.full] || t.full)).join("/")}` : "";
}

/* Every game of team a as {date, opp, home, neutral, us, them, note, so}; so is 1 for a shootout win, 2 for a loss */
async function gamesOf(sport, db, a) {
  if (sport === "mlb") return (await need("mlb/" + db.codes[a])).map(([date, opp, home, us, them, note]) => ({date, opp, home, us, them, note, neutral: 0, so: 0}));
  return db.games.filter(g => g[1] === a || g[2] === a).map(([date, h, w, hs, ws, note, neutral, so]) => h === a
    ? {date, opp: w, home: 1, us: hs, them: ws, note, neutral, so} : {date, opp: h, home: 0, us: ws, them: hs, note, neutral, so: so ? 3 - so : 0});
}
const labelOf = (sport, n) => /soccer/.test(sport) ? nation(n) : known(n);
const count = list => list.reduce((r, g) => (r[g.us > g.them ? "w" : g.us < g.them ? "l" : "d"]++, r), {w: 0, l: 0, d: 0});

async function drawMeetings(sport, ka, kb) {
  if (!SPORTS[sport]) sport = "soccer";
  const here = location.hash, S = SPORTS[sport];
  main.innerHTML = `<h1>${T("Every meeting")}</h1><p class="mute">${T("Loading the record book…")}</p>`;
  try {
    const db = await need(sport);
    const find = k => k == null ? -1 : Math.max(db.codes ? db.codes.indexOf(k) : -1, db.teams.indexOf(k));
    let a = find(ka), b = kb === "all" ? null : find(kb);
    const lost = [ka, kb === "all" ? null : kb].filter(k => k && find(k) < 0);
    if (a < 0) { a = db.teams.indexOf(START[sport][0]); b = db.teams.indexOf(START[sport][1]); }
    if (b === -1 || b === a) b = null;
    const all = await gamesOf(sport, db, a);
    if (location.hash !== here) return;
    const label = n => labelOf(sport, n), names = db.teams.map((n, i) => [n, i, label(n)]).sort((x, y) => x[2].localeCompare(y[2], loc()));
    const opts = (sel, skip) => names.filter(n => n[1] !== skip).map(([n, i, l]) => `<option value="${esc(n)}" ${i === sel ? "selected" : ""}>${esc(l)}</option>`).join("");
    const top = `<h1>${T("Every meeting")}</h1><div class="pick"><label>${T("Sport")}<select id="sport">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}" ${k === sport ? "selected" : ""}>${T(v.name)}</option>`).join("")}</select></label>
      <label>${T("Team")}<select id="ta">${opts(a, -1)}</select></label><label>${T("Opponent")}<select id="tb"><option value="all">${T("All opponents")}</option>${opts(b, a)}</select></label></div>`;
    main.innerHTML = top + (lost.length ? `<p class="note">${T("These records don't have {list}. Pick a team from the list.", {list: lost.map(esc).join(", ")})}</p>` : "") + (b == null ? opponentsHtml(db, S, sport, a, all) : pairHtml(db, S, sport, a, b, all.filter(g => g.opp === b)));
    ribbonEvents();
  } catch { if (location.hash === here) main.innerHTML = `<h1>${T("Every meeting")}</h1><p class="note">${T("The history file didn't load. Reload the page to try again.")}</p>`; }
}

function opponentsHtml(db, S, sport, a, all) {
  const by = new Map();
  for (const g of all) (by.get(g.opp) || by.set(g.opp, []).get(g.opp)).push(g);
  const t = count(all), list = [...by].sort((x, y) => y[1].length - x[1].length);
  return `<h2>${T("{a} against everyone", {a: esc(labelOf(sport, db.teams[a]))})}</h2><p>${T("{games} since {y}:", {games: plural(all.length, "game"), y: all.length ? fromYmd(all[0].date).getFullYear() : S.since})} ${plural(t.w, "win")}, ${plural(t.l, "loss", "losses")}, ${plural(t.d, S.level)}.</p>
    <div class="scroll"><table><tr>${["Opponent", "Played", "Won", "Lost", S.level === "tie" ? "Tied" : "Drawn", "Won %"].map(h => `<th>${T(h)}</th>`).join("")}<th class="l">${T("Last met")}</th></tr>${list.map(([o, gs]) => { const c = count(gs), l = gs.at(-1);
      return `<tr><td><a href="#/meetings/${sport}/${encodeURIComponent(db.teams[a])}/${encodeURIComponent(db.teams[o])}">${esc(labelOf(sport, db.teams[o]))}</a></td><td>${num(gs.length)}</td><td>${num(c.w)}</td><td>${num(c.l)}</td><td>${num(c.d)}</td><td>${Math.round(100 * c.w / gs.length)}</td><td class="l">${longDate(l.date)}</td></tr>`; }).join("")}</table></div>`;
}

function pairHtml(db, S, sport, a, b, gs) {
  const A = esc(labelOf(sport, db.teams[a])), B = esc(labelOf(sport, db.teams[b]));
  if (!gs.length) return `<h2>${T("{a} and {b} have never met", {a: A, b: B})}</h2><p>${T("The records here go back to {y}. Choose All opponents to see who {a} has played.", {y: S.since, a: A})}</p>`;
  const c = count(gs), last = gs.at(-1), best = (k, l) => gs.filter(g => g[k] > g[l]).sort((x, y) => (y[k] - y[l]) - (x[k] - x[l]) || y[k] - x[k])[0];
  // Isolated, so a score reads the same way inside right-to-left text
  const score = g => `\u2066${Math.max(g.us, g.them)}\u2013${Math.min(g.us, g.them)}\u2069`;
  const say = g => (g.us === g.them ? T(`${S.levelled} {s}`, {s: score(g)}) : T("{a} won {s}", {a: g.us > g.them ? A : B, s: score(g)}))
    + (g.so ? `, ${T("{a} on penalties", {a: g.so === 1 ? A : B})}` : "") + `, ${longDate(g.date)}`;
  const side = g => g.us > g.them ? 1 : g.us < g.them ? -1 : 0;
  let n = 0; for (let i = gs.length - 1; i >= 0 && side(gs[i]) === side(last); i--) n++;
  const streak = side(last) ? T(n === 1 ? "{a} won the last one" : "{a} won the last {n}", {a: side(last) > 0 ? A : B, n}) : T(n === 1 ? `The last one was a ${S.level}` : `The last {n} were ${S.level}s`, {n});
  const sum = k => gs.reduce((s, g) => s + g[k], 0), w1 = best("us", "them"), w2 = best("them", "us");
  const rows = list => list.map(g => `<tr><td>${longDate(g.date)}</td><td class="${side(g) > 0 ? "ca" : ""}">${side(g) > 0 ? `<b>${g.us}</b>` : g.us}</td><td class="${side(g) < 0 ? "cb" : ""}">${side(g) < 0 ? `<b>${g.them}</b>` : g.them}</td><td class="l">${esc(known(db.notes[g.note]))}${g.so ? ` (${T("{a} on penalties", {a: g.so === 1 ? A : B})})` : ""}</td><td class="l">${g.neutral ? T("Neutral") : g.home ? A : B}</td></tr>`).join("");
  const rev = [...gs].reverse(), head = `<tr><th>${T("Date")}</th><th>${A}</th><th>${B}</th><th class="l">${T("Game")}</th><th class="l">${T("Home side")}</th></tr>`;
  return `<div class="tally"><div class="a"><b>${num(c.w)}</b>${T(c.w === 1 ? "{a} win" : "{a} wins", {a: A})}</div><div class="d"><b>${num(c.d)}</b>${T(S.level + (c.d === 1 ? "" : "s"))}</div><div class="b"><b>${num(c.l)}</b>${T(c.l === 1 ? "{a} win" : "{a} wins", {a: B})}</div></div>
    ${ribbon(gs, A, B, S, say)}
    <dl class="facts"><div><dt>${T("Last meeting")}</dt><dd>${say(last)}</dd></div><div><dt>${T("Current run")}</dt><dd>${streak}</dd></div>
    ${w1 ? `<div><dt>${T("{own} biggest win", {own: own(A), a: A})}</dt><dd>${score(w1)}, ${longDate(w1.date)}</dd></div>` : ""}${w2 ? `<div><dt>${T("{own} biggest win", {own: own(B), a: B})}</dt><dd>${score(w2)}, ${longDate(w2.date)}</dd></div>` : ""}
    <div><dt>${T(`Total ${S.unit}`)}</dt><dd>${T("{a} to {b}", {a: num(sum("us")), b: num(sum("them"))})}</dd></div><div><dt>${T("First meeting on record")}</dt><dd>${say(gs[0])}</dd></div></dl>
    <h2>${gs.length > 50 ? T("Latest 50 games") : gs.length === 1 ? T("The only game") : T("All {n} games", {n: gs.length})}</h2><div class="scroll"><table id="list">${head}${rows(rev.slice(0, 50))}</table></div>
    ${gs.length > 50 ? `<p><button data-all>${T("Show all {n} games", {n: num(gs.length)})}</button></p>` : ""}<template id="rest">${rows(rev.slice(50))}</template>`;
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
  const unit = T(bySeason ? "Each bar is one season; its height is games won." : `Each bar is one game; its height is the winning margin in ${S.unit}.`), hint = T(bySeason ? "Point at or tap a bar for the season." : "Point at or tap a bar for the game.");
  return `<svg class="rib" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${unit} ${T("Up: {a} won.", {a: A})} ${T("Down: {a} won.", {a: B})} ${T("The games are listed below.")}">${body}<line x1="0" x2="${W}" y1="100" y2="100" vector-effect="non-scaling-stroke"/></svg>
    <div class="axis"><span>${fromYmd(gs[0].date).getFullYear()}</span><span>${fromYmd(gs.at(-1).date).getFullYear()}</span></div>
    <p class="tip" id="tip" data-rest="${esc(hint)}">${hint}</p><p class="mute"><span class="ca">${T("Up: {a} won.", {a: A})}</span> <span class="cb">${T("Down: {a} won.", {a: B})}</span> ${unit}</p>`;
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
  main.innerHTML = `<h1>${T("Formula 1")}</h1><p class="mute">${T("Loading every season…")}</p>`;
  let db;
  try { db = await need("f1"); } catch { main.innerHTML = `<h1>${T("Formula 1")}</h1><p class="note">${T("The history file didn't load. Reload the page to try again.")}</p>`; return; }
  if (location.hash !== here) return;
  const years = Object.keys(db.seasons).filter(y => db.seasons[y].races.length).reverse();
  if (!years.includes(year)) year = years[0];
  const s = db.seasons[year], done = s.races.length === s.planned, champ = s.drivers[0];
  const table = (name, one, rows) => rows.length ? `<section><h2>${T(name)}</h2><div class="scroll"><table><tr><th>${T(one)}</th><th>${T("Points")}</th></tr>${rows.map(r => `<tr><td>${esc(r[0] ?? "")}${r[0] ? ". " : ""}${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</table></div></section>` : "";
  const top = (name, col, rows) => `<section><h2>${T(name)}</h2><div class="scroll"><table><tr><th>${T("Driver")}</th><th>${T(col)}</th></tr>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${r[1]}</td></tr>`).join("")}</table></div></section>`;
  main.innerHTML = `<h1>${champ ? T(done ? "{a} won {y}" : "{a} leads {y}", {a: esc(champ[1]), y: year}) : T("The {y} season", {y: year})}</h1>
    <div class="pick"><label>${T("Season")}<select id="season">${years.map(y => `<option ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></label></div>
    <h2>${done ? plural(s.races.length, "race") : T("{n} of {all} races run", {n: s.races.length, all: s.planned})}</h2><div class="scroll"><table><tr><th>${T("Grand Prix")}</th>${["Date", "Winner", "Car", "Second", "Third"].map(h => `<th class="l">${T(h)}</th>`).join("")}</tr>
    ${s.races.map(r => `<tr><td>${r[0]}. ${esc(nation(r[2]))}</td><td class="l">${longDate(r[1])}</td><td class="l"><b>${esc(r[3][0])}</b></td><td class="l">${esc(r[4])}</td><td class="l">${esc(r[3][1])}</td><td class="l">${esc(r[3][2])}</td></tr>`).join("")}</table></div>
    <div class="two">${table("Drivers", "Driver", s.drivers)}${table("Constructors", "Constructor", s.teams)}${top("Most race wins, all time", "Wins", db.wins)}${top("Most championships, all time", "Titles", db.titles.slice(0, 25))}</div>`;
}

/* ---------- about ---------- */
async function drawAbout() {
  let r = {};
  try { r = await need("about"); } catch { /* the page still reads well without counts */ }
  if (location.hash !== "#/about") return;
  // Newer languages have the interface but not this page's long texts: those stay fully in English, dates included
  const full = lang === "en" || "What isn't covered" in dict;
  const upTo = k => r[k] ? T(k === "f1" ? "{n} races, up to {d}." : "{n} games, up to {d}.", {n: num(r[k].count), d: full ? longDate(r[k].last) : fromYmd(r[k].last).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"})}) : "";
  const a = (u, t) => `<a href="${u}">${t}</a>`, cc = a("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"), sdv = a("https://github.com/sportsdataverse/sportsdataverse-data", "SportsDataverse");
  const part = (h, text, v) => `<h2>${T(h)}</h2><p dir="auto">${T(text, v)}</p>`;
  main.innerHTML = `<h1>${T("About the data")}</h1>
    <p>${T("Scorebook is a personal, non-commercial project. It has no ads, tracking or accounts. The teams you follow and your language are saved only in this browser.")}</p>${full ? "" : `<p class="note">${T("The details below are in English.")}</p>`}`
    + part("Live scores and standings", "These come straight from ESPN's public web feed to your browser. ESPN doesn't document or guarantee that feed, so it can change or stop without notice. Scorebook is not connected to ESPN or any league.")
    + part("What isn't covered", "No free source covers every sport. Scorebook has no live scores yet for boxing, MotoGP, badminton, table tennis, handball, darts, netball, athletics, swimming, para sport or esports, among others. College lists show the feed's featured games.")
    + part("International soccer", "{men} and {women} by Mart Jürisoo, both public domain. Men: {m} Women: {w} Shootouts count as draws, with the winner noted where the source has it.",
      {men: a("https://github.com/martj42/international_results", T("Men's results")), women: a("https://github.com/martj42/womens-international-results", T("women's results")), m: upTo("soccer"), w: upTo("wsoccer")})
    + part("NBA and WNBA", "NBA games to 2015 from {f}, {cc}. Later NBA games and all WNBA games from {sdv} (sportsdataverse.org), {cc}. NBA: {n} ABA games between today's clubs are included. WNBA: {w} The WNBA's first five seasons, 1997 to 2001, aren't in the source.",
      {f: a("https://github.com/fivethirtyeight/data/tree/master/nba-elo", "FiveThirtyEight"), cc, sdv, n: upTo("nba"), w: upTo("wnba")})
    + part("NHL", "Games to 2009 from {np}, MIT license. Later games from {sdv}, {cc}. {n} The early source misses a few games in some seasons. Utah's record includes the Arizona Coyotes and the first Winnipeg Jets; today's Winnipeg includes the Atlanta Thrashers.",
      {np: a("https://github.com/Neil-Paine-1/NHL-Player-And-Team-Ratings", "Neil Paine"), sdv, cc, n: upTo("nhl")})
    + part("NFL", "{nv}, {cc}. Games since the 1999 season, playoffs included. {n} Moved teams keep their history: the Raiders, Chargers and Rams are counted under their current cities.", {nv: a("https://github.com/nflverse/nflverse-data", "nflverse"), cc, n: upTo("nfl")})
    + part("Baseball", "{cb} of Retrosheet. Today's 30 clubs, with the games they played under earlier names and cities, postseason included. {n} New games arrive when Retrosheet publishes a release.", {cb: a("https://github.com/chadwickbureau/retrosheet", T("Chadwick Bureau's copy")), n: upTo("mlb")})
    + `<p class="note" lang="en" dir="ltr">The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at ${a("https://www.retrosheet.org", "www.retrosheet.org")}.</p>`
    + part("Formula 1", "{f}, {cc}. Every championship race since 1950. {n} When drivers shared a winning car, each is credited with the win.", {f: a("https://github.com/f1db/f1db", "F1DB"), cc, n: upTo("f1")})
    + `<p class="mute" dir="auto">${T("Scorebook reshaped these datasets to fit the site. Team names belong to their owners.")}</p>`;
}

/* ---------- routing ---------- */
function route(moved) {
  const [, page = "scores", ...rest] = location.hash.split("/");
  const args = rest.map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  clearTimeout(timer);
  document.querySelectorAll("nav a").forEach(l => l.getAttribute("href") === "#/" + page ? l.setAttribute("aria-current", "page") : l.removeAttribute("aria-current"));
  document.title = T({standings: "Standings", meetings: "Every meeting", f1: "Formula 1", about: "About the data"}[page] || "Live scores") + " | Scorebook";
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
  else if (d.long) { view.long.add(d.long); drawGames(); }
  else if ("retry" in d) refresh(false);
  else if ("again" in d) route();
  else if ("all" in d) { document.getElementById("list").tBodies[0].append(document.getElementById("rest").content); t.parentElement.remove(); }
});
main.addEventListener("input", e => { if (e.target.id === "find") { view.find = e.target.value; drawGames(); } });
main.addEventListener("change", e => {
  const v = id => encodeURIComponent(document.getElementById(id).value), id = e.target.id;
  if (id === "league") location.hash = "#/standings/" + v(id);
  if (id === "season") location.hash = "#/f1/" + v(id);
  if (id === "sport") location.hash = "#/meetings/" + v(id);
  if (id === "ta" || id === "tb") location.hash = `#/meetings/${v("sport")}/${v("ta")}/${v("tb")}`;
});
document.getElementById("lang")?.addEventListener("change", async e => {
  await setLang(e.target.value);
  store.set("lang", lang);
  view.games = {};
  route();
});
/* A link can carry a language (?lang=fr); then the reader's last choice; then the browser's own languages */
const asked = [new URLSearchParams(location.search).get("lang"), store.get("lang"), ...(navigator.languages || []).map(l => l.split("-")[0])];
setLang(asked.find(l => l in LANGS) || "en").then(() => route());
