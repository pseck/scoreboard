# Scorebook

Live scores from 109 competitions in more than 15 sports, plus the full history of any two teams.

It is a static site: no server, no accounts, no API keys. Open `index.html` in a browser, or publish the folder with GitHub Pages.

## Pages

| Page | What it shows | Where the data comes from |
|---|---|---|
| Scores | Live and scheduled games, TV channel, scoring by period, teams you follow | ESPN's public web feed, read by the visitor's browser |
| Standings | Tables for the leagues where the feed has them | Same feed |
| Every meeting | Record between any two teams, as a chart and a list | National soccer teams (men since 1872, women since 1956), MLB since 1876, NHL since 1917, NBA since 1946, NFL since 1999, WNBA since 2002 |
| Formula 1 | Every season since 1950 | F1DB |

## Publish it

1. Create a public repository and upload everything in this folder, including `.github` and `.nojekyll`.
2. In Settings, Pages, choose "Deploy from a branch", then `main` and `/ (root)`.

## Add a competition

The list is `FEED` at the top of `app.js`: an id, the name to show, the path in the feed, and `-` if the feed has no standings for it.

## Languages

English, Spanish, French, Portuguese, German, Italian, Russian, Arabic, Hindi, Chinese, Japanese, Indonesian and Swahili. The site picks the reader's browser language, a menu in the header changes it, and `?lang=es` (or any code in `LANGS`) in a link opens it in that language. Arabic is laid out right to left.

Spanish and French are complete. The other ten cover the interface, game status and main competitions; smaller competitions and the long texts on the About page stay in English. None has been reviewed by a native speaker yet.

Each language is one file in `data/lang`, with the English text as the key. To add one, copy `es.js`, translate the right-hand side, and add its code and name to `LANGS` in `app.js`. Text without a translation shows in English. Country names come from the browser.

## Daily refresh

`.github/workflows/refresh.yml` runs `scripts/fetch.sh` and `scripts/build.py` every day. If a data file shrinks by more than 20%, the build stops and the site keeps its current files.

To run it yourself: `scripts/fetch.sh /tmp/src && python3 scripts/build.py /tmp/src` (needs git, curl, Python 3, PyYAML and pyarrow).

## Limits

- ESPN's feed is undocumented and its terms apply. It can change or stop without notice.
- College score lists show the feed's featured games, not every game.
- Baseball history grows when Retrosheet publishes a release, not every day.

## Data credits

- International results: [martj42/international_results](https://github.com/martj42/international_results), CC0
- Women's international results: [martj42/womens-international-results](https://github.com/martj42/womens-international-results), public domain
- NBA to 2015: [FiveThirtyEight](https://github.com/fivethirtyeight/data/tree/master/nba-elo), CC BY 4.0
- NHL to 2009: [Neil Paine](https://github.com/Neil-Paine-1/NHL-Player-And-Team-Ratings), MIT
- Later NBA and NHL, and all WNBA: SportsDataverse ([sportsdataverse-data](https://github.com/sportsdataverse/sportsdataverse-data)), CC BY 4.0. The leagues' and ESPN's own terms still apply
- NFL: [nflverse](https://github.com/nflverse/nflverse-data), CC BY 4.0
- Formula 1: [F1DB](https://github.com/f1db/f1db), CC BY 4.0
- Baseball, via [Chadwick Bureau](https://github.com/chadwickbureau/retrosheet): The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".
- Font: Sofia Sans, SIL Open Font License (`fonts/LICENSE.txt`)

Keep these credits, and the About page, if you publish the site. Retrosheet and the CC BY licenses require them.
