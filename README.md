# extreme-weather-comparisions

**Is it happening more often?** A scrollytelling data narrative about whether US natural disasters are becoming more frequent, and how record-keeping bias makes some look like they're rising when they aren't.

Plain static site: no build step. Charts use [Observable Plot](https://observablehq.com/plot/) and D3, loaded from jsDelivr as ES modules.

## Structure

```
index.html        page text, chart containers, step control
css/style.css
js/data.js        loaders + decadeRate, yearlyCounts, series, countSeries
js/charts.js      countRow, rowChart, countChart, pctChart builders
js/main.js        loads data once, tracks step, render(step) redraws
data/             heatq1.csv (EPA), hurricanesq1.csv (NOAA HURDAT2), tornadosq1.csv (NOAA SPC),
                  wildfireq1.csv (NIFC), heatq3.csv (EPA), wildfireq3.csv (HSUS + NIFC),
                  attribution_studiesq4.csv (Carbon Brief), costsq2.csv (built by scripts/prep_q2.py)
scripts/prep_q2.py  downloads NOAA, BLS and Census data and writes data/costsq2.csv
```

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
- NOAA HURDAT2, Atlantic basin, 1851–2025
- NOAA Storm Prediction Center tornado database, 1950–2025
- NIFC Wildfires and Acres, 1983–2025
- NOAA NCEI Billion-Dollar Disasters (hurricane and wildfire costs) and Storm Events (tornado and heat costs, deaths), 2000–2024 (Q2)
- CPI-U (BLS) and housing inventory (Census), via FRED (Q2)
- Carbon Brief extreme-weather attribution studies (Q4)
