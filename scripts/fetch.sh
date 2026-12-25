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
sparse f1 f1db/f1db '/src/data/seasons/*/*-standings.yml' '/src/data/seasons/*/races/*/race.yml' \
  '/src/data/seasons/*/races/*/race-results.yml' '/src/data/drivers/' '/src/data/constructors/' '/src/data/grands-prix/'
sparse mlb chadwickbureau/retrosheet '/seasons/*/[Gg][Ll]*' '/gamelog/' '/reference/teams.csv'
curl -fsSL --retry 3 -o nfl.csv https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv
