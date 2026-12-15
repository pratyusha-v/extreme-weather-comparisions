# extreme-weather-comparisions

**Is extreme weather getting worse?** A scrollytelling data narrative that tests two popular stories about US heat waves, wildfire, tornadoes and hurricanes with four questions. Readers guess each answer first, then see how their calls compare with the data.

Plain static site: no build step. Charts use [Observable Plot](https://observablehq.com/plot/) and D3, loaded from jsDelivr as ES modules. Fonts (Literata, Source Sans 3, IBM Plex Mono) come from Google Fonts.

## Structure

```
index.html        page text, chart containers, step control
css/style.css     page design: type, colours, layouts (chart colours are set in the js/ chart files)
img/grain.png     the faint paper texture
js/data.js        loaders + decadeRate, yearlyCounts, series, countSeries
js/charts.js      countRow, rowChart, countChart, pctChart builders
js/main.js        scroll cards, which chart state each card shows, and where each figure is pinned
js/progress.js    the line at the top: a dot for the intro and each part, a small one for the sources; names show when scrolling up or hovering
js/pages.js       one page per scroll, links to the sources at the end, "Back to reading" and "Back to top"
js/callouts.js    labels that point at the charts and fade in and out
js/morph.js       animates the Q1 charts between states
js/intro.js       the opening map: tilted hero, where each kind of weather hits, then all ten kinds at once
js/game.js        "Make your call" cards, the answer key and the table that opens question by question
js/q2.js q3.js q4.js   one chart each
data/             heatq1.csv (EPA), hurricanesq1.csv (NOAA HURDAT2), tornadosq1.csv (NOAA SPC),
                  wildfireq1.csv (NIFC), heatq3.csv (EPA), wildfireq3.csv (HSUS + NIFC),
                  attribution_studiesq4.csv (Carbon Brief), costsq2.csv, mapintro.csv, dotsintro.csv and pacificintro.csv
                  (built by scripts/prep_q2.py)
scripts/prep_q2.py  downloads NOAA, BLS and Census data and writes data/costsq2.csv,
                    data/mapintro.csv, data/dotsintro.csv and data/pacificintro.csv
```

Each scroll card in `index.html` says what its chart should show: `data-step` (chart state),
`data-focus` (rows to spotlight) and `data-callouts` (labels from `js/callouts.js`).

The story is a stack of full-screen pages (`.page`, plus each `.step` card). CSS scroll snapping
locks them in place; pages taller than the window scroll normally until their edge. Each question's
colours are the `--q` and `--tint` variables in `css/style.css`. All methods and sources sit in
`#sources` at the end of the page.

## Run locally

Browsers block `fetch` on `file://`, so serve the folder:

```bash
npx serve
```

(or `python3 -m http.server`)

## Deploy

Vercel: framework preset "Other", no build command, output directory = repo root.

## Sources

- EPA Climate Change Indicators: Heat Wave Characteristics in the United States by Decade, 1961–2023
- NOAA HURDAT2, Atlantic basin, 1851–2025, and Northeast/North Central Pacific, 2016–2025 (intro map)
- NOAA Storm Prediction Center tornado database, 1950–2025
- NIFC Wildfires and Acres, 1983–2025
- NOAA NCEI Billion-Dollar Disasters (hurricane and wildfire costs) and Storm Events (tornado and heat costs, deaths), 2000–2024 (Q2)
- NOAA NCEI Storm Events, 2016–2025, and 2020 Census state populations (intro map)
- CPI-U (BLS) and housing inventory (Census), via FRED (Q2)
- Carbon Brief extreme-weather attribution studies (Q4)
