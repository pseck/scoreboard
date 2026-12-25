"""Builds the data files the site reads. Usage: python3 scripts/build.py <folder from fetch.sh>

Each data file is a small script that calls SB(name, value), so the site also
works when index.html is opened straight from a folder.
"""
import collections, csv, datetime, json, pathlib, sys
import yaml

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(__file__).resolve().parent.parent / "data"
Loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)

def rows(path, enc="utf-8-sig"):
    with open(path, encoding=enc, newline="") as f:
        yield from csv.DictReader(f)

def load(path):
    with open(path, encoding="utf-8") as f:
        return yaml.load(f, Loader)

def save(name, value):
    path = OUT / f"{name}.js"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = f"SB({json.dumps(name)},{json.dumps(value, ensure_ascii=False, separators=(',', ':'))})\n"
    # A sharp drop in size means a source changed shape or went missing: keep what is there.
    if path.exists() and len(text) < path.stat().st_size * 0.8:
        sys.exit(f"{name} shrank from {path.stat().st_size} to {len(text)} bytes. Nothing more was written.")
    path.write_text(text, encoding="utf-8")

def whole(name, years):
    """Stops the build if a season is missing between the first and the last."""
    gaps = set(range(min(years), max(years) + 1)) - set(years)
    if gaps:
        sys.exit(f"{name} has no games for {sorted(gaps)}")

def day(s):
    return int(s.replace("-", ""))

def soccer():
    shoot = {(r["date"], r["home_team"], r["away_team"]): r["winner"] for r in rows(SRC / "soccer/shootouts.csv")}
    teams, cups, games = {}, {}, []
    for r in rows(SRC / "soccer/results.csv"):
        if not r["home_score"].isdigit() or not r["away_score"].isdigit():
            continue
        h, a = (teams.setdefault(r[k], len(teams)) for k in ("home_team", "away_team"))
        won = shoot.get((r["date"], r["home_team"], r["away_team"]))
        games.append([day(r["date"]), h, a, int(r["home_score"]), int(r["away_score"]),
                      cups.setdefault(r["tournament"], len(cups)), int(r["neutral"] == "TRUE"),
                      1 if won == r["home_team"] else 2 if won == r["away_team"] else 0])
    games.sort(key=lambda g: g[0])
    save("soccer", {"teams": list(teams), "notes": list(cups), "games": games})
    return len(games), games[-1][0]

NFL = {"ARI": "Arizona Cardinals", "ATL": "Atlanta Falcons", "BAL": "Baltimore Ravens", "BUF": "Buffalo Bills",
       "CAR": "Carolina Panthers", "CHI": "Chicago Bears", "CIN": "Cincinnati Bengals", "CLE": "Cleveland Browns",
       "DAL": "Dallas Cowboys", "DEN": "Denver Broncos", "DET": "Detroit Lions", "GB": "Green Bay Packers",
       "HOU": "Houston Texans", "IND": "Indianapolis Colts", "JAX": "Jacksonville Jaguars", "KC": "Kansas City Chiefs",
       "LA": "Los Angeles Rams", "LAC": "Los Angeles Chargers", "LV": "Las Vegas Raiders", "MIA": "Miami Dolphins",
       "MIN": "Minnesota Vikings", "NE": "New England Patriots", "NO": "New Orleans Saints", "NYG": "New York Giants",
       "NYJ": "New York Jets", "PHI": "Philadelphia Eagles", "PIT": "Pittsburgh Steelers", "SEA": "Seattle Seahawks",
       "SF": "San Francisco 49ers", "TB": "Tampa Bay Buccaneers", "TEN": "Tennessee Titans", "WAS": "Washington Commanders"}
NFL_MOVED = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
NFL_ROUNDS = {"REG": 0, "WC": 1, "DIV": 2, "CON": 3, "SB": 4}

def nfl():
    codes = list(NFL)
    games = []
    for r in rows(SRC / "nfl.csv"):
        if not r["home_score"].strip().lstrip("-").replace(".", "").isdigit():
            continue
        h, a = (codes.index(NFL_MOVED.get(r[k], r[k])) for k in ("home_team", "away_team"))
        games.append([day(r["gameday"]), h, a, int(float(r["home_score"])), int(float(r["away_score"])),
                      NFL_ROUNDS[r["game_type"]], int(r["location"] == "Neutral"), 0])
    games.sort(key=lambda g: g[0])
    whole("NFL", [g[0] // 10000 for g in games])
    save("nfl", {"codes": codes, "teams": list(NFL.values()),
                 "notes": ["Regular season", "Wild card", "Divisional round", "Conference championship", "Super Bowl"],
                 "games": games})
    return len(games), games[-1][0]

# Today's 30 clubs, each with the Retrosheet codes the same franchise has played under
MLB = {
    "ANA": ("Los Angeles Angels", "LAA CAL"), "ARI": ("Arizona Diamondbacks", ""), "ATL": ("Atlanta Braves", "BSN MLN"),
    "BAL": ("Baltimore Orioles", "MLA SLA"), "BOS": ("Boston Red Sox", ""), "CHA": ("Chicago White Sox", ""),
    "CHN": ("Chicago Cubs", ""), "CIN": ("Cincinnati Reds", "CN2"), "CLE": ("Cleveland Guardians", ""),
    "COL": ("Colorado Rockies", ""), "DET": ("Detroit Tigers", ""), "HOU": ("Houston Astros", ""),
    "KCA": ("Kansas City Royals", ""), "LAN": ("Los Angeles Dodgers", "BR3 BRO"), "MIA": ("Miami Marlins", "FLO"),
    "MIL": ("Milwaukee Brewers", "SE1"), "MIN": ("Minnesota Twins", "WS1"), "NYA": ("New York Yankees", ""),
    "NYN": ("New York Mets", ""), "ATH": ("Athletics", "PHA KC1 OAK"), "PHI": ("Philadelphia Phillies", ""),
    "PIT": ("Pittsburgh Pirates", "PT1"), "SDN": ("San Diego Padres", ""), "SEA": ("Seattle Mariners", ""),
    "SFN": ("San Francisco Giants", "NY1"), "SLN": ("St. Louis Cardinals", "SL4"), "TBA": ("Tampa Bay Rays", ""),
    "TEX": ("Texas Rangers", "WS2"), "TOR": ("Toronto Blue Jays", ""), "WAS": ("Washington Nationals", "MON")}
MLB_NOTES = {"": "Regular season", "GLWS": "World Series", "GLLC": "League Championship Series",
             "GLDV": "Division Series", "GLWC": "Wild card"}

def mlb():
    code = {old: new for new, (_, olds) in MLB.items() for old in [new, *olds.split()]}
    codes, notes = list(MLB), list(MLB_NOTES)
    by_team, seen, last, unknown = collections.defaultdict(list), set(), 0, collections.Counter()
    # The source is not consistent about upper and lower case in these names
    files = [(p, "") for p in sorted((SRC / "mlb/seasons").glob("*/*")) if p.name.lower() == f"gl{p.parent.name}.txt"]
    whole("Baseball", [int(p.parent.name) for p, _ in files])
    files += [(SRC / f"mlb/gamelog/{k}.TXT", k) for k in notes if k]
    for path, kind in files:
        with open(path, encoding="latin-1", newline="") as f:
            for r in csv.reader(f):
                if len(r) < 11 or not r[9].isdigit() or not r[10].isdigit():
                    continue
                key = (r[0], r[1], r[3], r[6])
                if key in seen:
                    continue
                seen.add(key)
                v, h = code.get(r[3]), code.get(r[6])
                for c, raw in ((v, r[3]), (h, r[6])):
                    if not c:
                        unknown[raw] += 1
                if not v or not h:
                    continue
                d, vs, hs, n = int(r[0]), int(r[9]), int(r[10]), notes.index(kind)
                last = max(last, d)
                # date, opponent, at home, runs for, runs against, kind of game
                by_team[h].append([d, codes.index(v), 1, hs, vs, n])
                by_team[v].append([d, codes.index(h), 0, vs, hs, n])
    for c in codes:
        save(f"mlb/{c}", sorted(by_team[c], key=lambda g: g[0]))
    save("mlb", {"codes": codes, "teams": [n for n, _ in MLB.values()], "notes": list(MLB_NOTES.values())})
    return sum(map(len, by_team.values())) // 2, last, unknown

def f1():
    base = SRC / "f1/src/data"
    names = lambda folder: {p.stem: load(p)["name"] for p in (base / folder).glob("*.yml")}
    drivers, teams, gps = names("drivers"), names("constructors"), names("grands-prix")
    seasons, wins, titles, last = {}, collections.Counter(), collections.Counter(), ""
    for s in sorted((base / "seasons").iterdir()):
        races, planned = [], 0
        for r in sorted((s / "races").iterdir()):
            info = load(r / "race.yml")
            planned += 1
            if not (r / "race-results.yml").exists():
                continue
            res = load(r / "race-results.yml") or []
            podium = [[x["driverId"] for x in res if x["position"] == p] for p in (1, 2, 3)]
            if not podium[0]:
                continue
            for d in podium[0]:
                wins[d] += 1
            car = next(x["constructorId"] for x in res if x["position"] == 1)
            last = max(last, str(info["date"]))
            races.append([info["round"], day(str(info["date"])), gps[info["grandPrixId"]],
                          [" and ".join(drivers[d] for d in p) for p in podium], teams[car]])
        def table(kind, key, who):
            p = s / f"{kind}-standings.yml"
            return [[x["position"], who[x[key]], x["points"]] for x in (load(p) or [])] if p.exists() else []
        d, c = table("driver", "driverId", drivers), table("constructor", "constructorId", teams)
        done = len(races) == planned
        if done and d:
            titles[d[0][1]] += 1
        seasons[s.name] = {"races": races, "planned": planned, "drivers": d, "teams": c}
    whole("Formula 1", [int(y) for y, s in seasons.items() if s["races"]])
    save("f1", {"seasons": seasons, "wins": [[drivers[d], n] for d, n in wins.most_common(25)],
                "titles": titles.most_common()})
    return sum(len(s["races"]) for s in seasons.values()), last

if __name__ == "__main__":
    report = {}
    for f in (soccer, nfl, mlb, f1):
        n, last, *more = f()
        report[f.__name__] = {"count": n, "last": int(str(last).replace("-", ""))}
        print(f.__name__, n, last, *more)
    path = OUT / "about.js"
    if not path.exists() or json.dumps(report) not in path.read_text():
        path.write_text(f'SB("about",{json.dumps(report)})\n')
