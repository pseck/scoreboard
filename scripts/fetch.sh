#!/usr/bin/env bash
# Downloads the open datasets that scripts/build.py turns into the site's data files.
# Usage: scripts/fetch.sh <folder>
set -euo pipefail
out=$1; mkdir -p "$out"; cd "$out"
sparse() { # name, repository, patterns...
  local name=$1 repo=$2; shift 2
  [ -d "$name" ] && return
  git clone --quiet --depth 1 --filter=blob:none --no-checkout "https://github.com/$repo" "$name"
  git -C "$name" sparse-checkout set --no-cone "$@"
  git -C "$name" checkout --quiet
}
sparse soccer martj42/international_results '/*.csv'
sparse wsoccer martj42/womens-international-results '/*.csv'
sparse f1 f1db/f1db '/src/data/seasons/*/*-standings.yml' '/src/data/seasons/*/races/*/race.yml' \
  '/src/data/seasons/*/races/*/race-results.yml' '/src/data/drivers/' '/src/data/constructors/' '/src/data/grands-prix/'
sparse mlb chadwickbureau/retrosheet '/seasons/*/[Gg][Ll]*' '/gamelog/' '/reference/teams.csv'
curl -fsSL --retry 3 -o nfl.csv https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv
curl -fsSL --retry 3 -o nba-to-2015.csv https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-elo/nbaallelo.csv
curl -fsSL --retry 3 -o nhl-early.csv https://raw.githubusercontent.com/Neil-Paine-1/NHL-Player-And-Team-Ratings/master/nhl_elo.csv
# One file per season from SportsDataverse. Next season's file may not be out yet, so only that one may be missing.
seasons() { # release, file name, first season
  local y last; last=$(date -u +%Y)
  for y in $(seq "$3" "$last"); do
    curl -fsSL --retry 3 -o "$2_$y.parquet" "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/$1/$2_$y.parquet" ||
      { [ "$y" = "$last" ] && rm -f "$2_$y.parquet"; }
  done
  y=$((last + 1))
  curl -fsSL -o "$2_$y.parquet" "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/$1/$2_$y.parquet" 2>/dev/null || rm -f "$2_$y.parquet"
}
seasons espn_nba_schedules nba_schedule 2016
seasons espn_wnba_schedules wnba_schedule 2002
seasons nhl_schedules nhl_schedule 2010
