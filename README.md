# Scorebook

Live scores and standings for 17 leagues, plus the full history of any two teams.

It is a static site: no server, no accounts, no API keys. Open `index.html` in a browser, or publish the folder with GitHub Pages.

## Pages

| Page | What it shows | Where the data comes from |
|---|---|---|
| Scores | Live and scheduled games, TV channel, scoring by period, teams you follow | ESPN's public web feed, read by the visitor's browser |
| Standings | Tables for every league except the UFC | Same feed |
| Every meeting | Record between any two teams, as a chart and a list | International soccer since 1872, MLB since 1876, NFL since 1999 |
| Formula 1 | Every season since 1950 | F1DB |

## Publish it

1. Create a public repository and upload everything in this folder, including `.github` and `.nojekyll`.
2. In Settings, Pages, choose "Deploy from a branch", then `main` and `/ (root)`.
3. In Settings, Actions, General, allow workflows "Read and write permissions" so the daily refresh can save new data.

## Daily refresh

`.github/workflows/refresh.yml` runs `scripts/fetch.sh` and `scripts/build.py` every day. If a data file shrinks by more than 20%, the build stops and the site keeps its current files.

To run it yourself: `scripts/fetch.sh /tmp/src && python3 scripts/build.py /tmp/src` (needs git, curl, Python 3 and PyYAML).

## Limits

- ESPN's feed is undocumented and its terms apply. It can change or stop without notice.
- College score lists show the feed's featured games, not every game.
- Baseball history grows when Retrosheet publishes a release, not every day.

## Data credits

- International results: [martj42/international_results](https://github.com/martj42/international_results), CC0
- NFL: [nflverse](https://github.com/nflverse/nflverse-data), CC BY 4.0
- Formula 1: [F1DB](https://github.com/f1db/f1db), CC BY 4.0
- Baseball, via [Chadwick Bureau](https://github.com/chadwickbureau/retrosheet): The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".
- Font: Sofia Sans, SIL Open Font License (`fonts/LICENSE.txt`)

Keep these credits, and the About page, if you publish the site. Retrosheet and the CC BY licenses require them.
