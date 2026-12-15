"""prep_q2.py — builds data/costsq2.csv for Q2 ("Why are costs rising?") and data/mapintro.csv for the intro map.

Run once on your own computer, from the repo root (it downloads about 300 MB, a few minutes):
    pip install pandas requests
    python scripts/prep_q2.py

Sources (all official):
  - Hurricane and wildfire damage: NOAA NCEI Billion-Dollar Weather and Climate Disasters, 1980-2024
    https://www.ncei.noaa.gov/access/billions/
    (Storm Events is badly incomplete for these: it has $0 for the January 2025 Los Angeles fires
    and about $16B for Hurricane Ian, which NOAA's official estimate puts at about $112B.)
  - Tornado and heat damage, and all deaths: NOAA NCEI Storm Events Database, details files
    https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/
  - Prices: BLS Consumer Price Index for All Urban Consumers (CPI-U), via FRED series CPIAUCSL
  - Homes: Census Bureau housing inventory estimate (CPS/HVS), via FRED series ETOTALUSQ176N

  - People (intro map): Census Bureau 2020 census state populations, from www2.census.gov
  - Pacific hurricane tracks (intro map): NOAA National Hurricane Center, HURDAT2 Northeast and North Central Pacific

It writes data/costsq2.csv (2000-2024) and data/mapintro.csv and data/pacificintro.csv (2016-2025), and prints
the facts used in the text of both.
"""
import io
import re
import sys
from pathlib import Path

import pandas as pd
import requests

YEARS = range(2000, 2025)  # Q2: the billion-dollar list ends in 2024
MAP_YEARS = range(2016, 2026)  # the intro map shows the last 10 years
EVENT_YEARS = range(2000, 2026)  # files to download: covers both
PERIODS = [("2000s", 2000, 2009), ("2010s", 2010, 2019), ("2020–24", 2020, 2024)]
BASE = (2000, 2009)  # adjusted values are in 2000s prices, with the 2000s number of homes
EVENTS_URL = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"
BILLIONS_URL = "https://www.ncei.noaa.gov/access/billions/events-US-1980-2024.csv"
BILLIONS = {"Tropical Cyclone": "hurricane", "Wildfire": "wildfire"}
# Storms whose damage was in Puerto Rico and other territories, not the 50 states.
TERRITORY_STORMS = re.compile(r"Hurricane (?:Maria|Fiona)|Typhoon Mawar")
PACIFIC_PAGE = "https://www.nhc.noaa.gov/data/hurdat/"
# Pacific storms that reach the US do it here. Looking only at these states avoids mix-ups such as
# a Florida report that mentions an old Atlantic storm with the same name.
PACIFIC_SIDE = {"Hawaii", "Alaska", "Washington", "Oregon", "California", "Nevada", "Idaho", "Montana", "Utah",
                "Arizona", "Wyoming", "Colorado", "New Mexico", "Texas"}
POP_URL = "https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/apportionment.csv"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id="

# 50 states + DC. Puerto Rico and other territories are left out because the
# housing counts cover only the 50 states and DC.
STATES = {
    "ALABAMA", "ALASKA", "ARIZONA", "ARKANSAS", "CALIFORNIA", "COLORADO", "CONNECTICUT",
    "DELAWARE", "DISTRICT OF COLUMBIA", "FLORIDA", "GEORGIA", "HAWAII", "IDAHO", "ILLINOIS",
    "INDIANA", "IOWA", "KANSAS", "KENTUCKY", "LOUISIANA", "MAINE", "MARYLAND",
    "MASSACHUSETTS", "MICHIGAN", "MINNESOTA", "MISSISSIPPI", "MISSOURI", "MONTANA",
    "NEBRASKA", "NEVADA", "NEW HAMPSHIRE", "NEW JERSEY", "NEW MEXICO", "NEW YORK",
    "NORTH CAROLINA", "NORTH DAKOTA", "OHIO", "OKLAHOMA", "OREGON", "PENNSYLVANIA",
    "RHODE ISLAND", "SOUTH CAROLINA", "SOUTH DAKOTA", "TENNESSEE", "TEXAS", "UTAH",
    "VERMONT", "VIRGINIA", "WASHINGTON", "WEST VIRGINIA", "WISCONSIN", "WYOMING",
}

HEAT = {"Heat", "Excessive Heat"}
WILDFIRE = {"Wildfire"}
TORNADO = {"Tornado"}
HURRICANE = {"Hurricane", "Hurricane (Typhoon)", "Tropical Storm", "Tropical Depression",
             "Storm Surge/Tide"}
# Most hurricane damage is logged as flooding or wind. Count those events as
# hurricane damage when NOAA's episode description names a tropical system.
HURRICANE_IF_NAMED = {"Flood", "Flash Flood", "Coastal Flood", "Heavy Rain", "High Wind",
                      "Strong Wind", "Thunderstorm Wind"}
# "Hurricane-force winds" is a wind speed, not a hurricane: ordinary windstorms are described
# that way too, even in Wyoming.
TROPICAL = re.compile(r"(?:hurricane|tropical storm|tropical depression)(?![\s-]*(?:force|strength))", re.I)

# The intro map also shows other kinds of extreme weather. Each report gets one kind.
WIND = {"High Wind", "Strong Wind", "Thunderstorm Wind"}
REPORTS_PER_DOT = 30   # the "everything at once" map; js/intro.js uses the same number
HURRICANE_FORCE = 64  # knots (74 mph), NOAA's line for hurricane-force wind
BIG_HAIL = 1.0        # inches, the National Weather Service's line for severe hail
OTHER_KINDS = {
    "flood": {"Flood", "Flash Flood", "Coastal Flood", "Lakeshore Flood"},
    "winter": {"Winter Storm", "Blizzard", "Ice Storm", "Heavy Snow", "Lake-Effect Snow"},
    "cold": {"Extreme Cold/Wind Chill"},
    "drought": {"Drought"},
}
FOUR = ["heat", "wildfire", "tornado", "hurricane"]  # the ones the site's questions test
KINDS = FOUR + ["wind", "flood", "winter", "cold", "hail", "drought"]

MULT = {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}


def money(text):
    """Storm Events writes damage as text like '10.00K', '2.5M' or '1B'."""
    if not isinstance(text, str):
        return 0.0
    m = re.fullmatch(r"\s*([\d.]*)\s*([KMB]?)\s*", text.upper())
    if not m or (m.group(1) == "" and m.group(2) == ""):
        return 0.0
    number = float(m.group(1)) if m.group(1) else 1.0
    return number * MULT[m.group(2)]


def disaster(row):
    t = row.EVENT_TYPE
    if t in HEAT:
        return "heat"
    if t in WILDFIRE:
        return "wildfire"
    if t in TORNADO:
        return "tornado"
    if t in HURRICANE:
        return "hurricane"
    if t in HURRICANE_IF_NAMED and TROPICAL.search(str(row.EPISODE_NARRATIVE)):
        return "hurricane"
    return None


def kind(row):
    """One of KINDS, or None. Wind that came with a hurricane stays with the hurricane."""
    found = disaster(row)
    if found:
        return found
    if row.EVENT_TYPE in WIND:
        return "wind" if row.magnitude >= HURRICANE_FORCE else None
    if row.EVENT_TYPE == "Hail":
        return "hail" if row.magnitude >= BIG_HAIL else None
    return next((k for k, types in OTHER_KINDS.items() if row.EVENT_TYPE in types), None)


def latest_files():
    html = requests.get(EVENTS_URL, timeout=60).text
    found = {}
    for year, made in re.findall(r"StormEvents_details-ftp_v1\.0_d(\d{4})_c(\d{8})\.csv\.gz", html):
        year = int(year)
        if year in EVENT_YEARS and made > found.get(year, ""):
            found[year] = made
    missing = [y for y in EVENT_YEARS if y not in found]
    if missing:
        sys.exit(f"No Storm Events file found for {missing}")
    return {y: f"{EVENTS_URL}StormEvents_details-ftp_v1.0_d{y}_c{c}.csv.gz" for y, c in found.items()}


def storm_events():
    cols = ["YEAR", "STATE", "STATE_FIPS", "EVENT_TYPE", "DAMAGE_PROPERTY", "DAMAGE_CROPS",
            "DEATHS_DIRECT", "INJURIES_DIRECT", "MAGNITUDE", "EPISODE_NARRATIVE", "BEGIN_LAT", "BEGIN_LON"]
    parts = []
    for year, url in sorted(latest_files().items()):
        print(f"  {year} …", flush=True)
        raw = requests.get(url, timeout=300).content
        d = pd.read_csv(io.BytesIO(raw), compression="gzip", usecols=cols, dtype=str, low_memory=False)
        d = d[d.STATE.str.upper().isin(STATES)].copy()
        d["magnitude"] = pd.to_numeric(d.MAGNITUDE, errors="coerce").fillna(0)
        d["disaster"] = d.apply(kind, axis=1)
        d = d[d.disaster.notna()]
        d["damage"] = d.DAMAGE_PROPERTY.map(money) + d.DAMAGE_CROPS.map(money)
        d["deaths"] = pd.to_numeric(d.DEATHS_DIRECT, errors="coerce").fillna(0)
        d["injuries"] = pd.to_numeric(d.INJURIES_DIRECT, errors="coerce").fillna(0)
        d["fips"] = pd.to_numeric(d.STATE_FIPS, errors="coerce").fillna(0).astype(int).map("{:02d}".format)
        d["state"] = d.STATE.str.title()
        d["year"] = year
        d["lat"] = pd.to_numeric(d.BEGIN_LAT, errors="coerce")
        d["lon"] = pd.to_numeric(d.BEGIN_LON, errors="coerce")
        # the hurricane descriptions name the storms, which map_pacific() needs
        d["story"] = d.EPISODE_NARRATIVE.where(d.disaster == "hurricane", "").fillna("")
        parts.append(d[["year", "disaster", "damage", "deaths", "injuries", "fips", "state", "story", "lat", "lon"]])
    return pd.concat(parts)


def official_costs():
    """Damage per disaster and year from NOAA's billion-dollar list, in dollars of the day."""
    d = pd.read_csv(io.StringIO(requests.get(BILLIONS_URL, timeout=60).text), skiprows=2)
    d = d[d.Disaster.isin(BILLIONS) & ~d.Name.str.contains(TERRITORY_STORMS)].copy()
    d["disaster"] = d.Disaster.map(BILLIONS)
    d["year"] = d["Begin Date"].astype(str).str[:4].astype(int)
    return d[d.year.isin(YEARS)].groupby(["disaster", "year"])["Unadjusted Cost"].sum() * 1e6


def fred_yearly(series):
    d = pd.read_csv(io.StringIO(requests.get(FRED + series, timeout=60).text))
    d.columns = ["date", "value"]
    d["value"] = pd.to_numeric(d.value, errors="coerce")
    d["year"] = pd.to_datetime(d.date).dt.year
    yearly = d.dropna().groupby("year").value.mean()
    missing = [y for y in YEARS if y not in yearly.index]
    if missing:
        sys.exit(f"FRED series {series} has no data for {missing}")
    return yearly


def main():
    print("Downloading Storm Events (one file per year):")
    all_events = storm_events()
    map_intro(all_events)
    map_dots(all_events)
    map_pacific(all_events)
    events = all_events[all_events.year.isin(YEARS) & all_events.disaster.isin(FOUR)]
    cpi = fred_yearly("CPIAUCSL")
    homes = fred_yearly("ETOTALUSQ176N")
    base_years = range(BASE[0], BASE[1] + 1)
    cpi_base = cpi.loc[list(base_years)].mean()
    homes_base = homes.loc[list(base_years)].mean()

    yearly = (events.groupby(["disaster", "year"])[["damage", "deaths"]].sum()
              .reindex(pd.MultiIndex.from_product([["heat", "wildfire", "tornado", "hurricane"], YEARS],
                                                  names=["disaster", "year"]), fill_value=0)
              .reset_index())
    # official cost estimates replace Storm Events damage for hurricanes and wildfire
    costs = official_costs()
    official = yearly.disaster.isin(BILLIONS.values())
    yearly.loc[official, "damage"] = [costs.get((d, y), 0) for d, y in
                                      zip(yearly[official].disaster, yearly[official].year)]
    yearly["prices"] = yearly.damage * cpi_base / yearly.year.map(cpi)
    yearly["homes"] = yearly.prices * homes_base / yearly.year.map(homes)

    rows = []
    for name, start, end in PERIODS:
        span = yearly[(yearly.year >= start) & (yearly.year <= end)]
        n = end - start + 1
        for key, g in span.groupby("disaster", sort=False):
            big = g.loc[g.damage.idxmax()]
            rows.append({
                "disaster": key, "source": "Billion-Dollar Disasters" if key in BILLIONS.values() else "Storm Events",
                "period": name, "start": start, "end": end, "years": n,
                "raw_per_year": round(g.damage.sum() / n),
                "prices_per_year": round(g.prices.sum() / n),
                "homes_per_year": round(g.homes.sum() / n),
                "biggest_year": int(big.year),
                "biggest_share": round(big.damage / g.damage.sum(), 3) if g.damage.sum() else 0,
                "deaths_per_year": round(g.deaths.sum() / n, 1),
            })
    out = pd.DataFrame(rows)
    Path("data").mkdir(exist_ok=True)
    out.to_csv("data/costsq2.csv", index=False)
    print("\nWrote data/costsq2.csv\n")

    # ---- facts for the scroll text ----
    b = lambda v: f"${v / 1e9:,.1f}B"
    print("| Disaster | Period | Raw a year | 2000s prices | + 2000s homes | Biggest year (share) | Deaths a year |")
    print("|---|---|---|---|---|---|---|")
    for r in out.itertuples():
        print(f"| {r.disaster} | {r.period} | {b(r.raw_per_year)} | {b(r.prices_per_year)} | "
              f"{b(r.homes_per_year)} | {r.biggest_year} ({r.biggest_share:.0%}) | {r.deaths_per_year:g} |")
    print(f"\nCPI: 2000s average {cpi_base:.1f}, 2020–24 average {cpi.loc[2020:2024].mean():.1f}")
    print(f"Homes: 2000s average {homes_base / 1e3:,.1f}M, 2020–24 average {homes.loc[2020:2024].mean() / 1e3:,.1f}M")
    deaths = events.groupby("disaster").deaths.sum() / len(YEARS)
    print("Deaths a year, 2000–2024:", {k: round(v, 1) for k, v in deaths.sort_values(ascending=False).items()})


def state_population():
    """2020 census resident population by state name."""
    d = pd.read_csv(POP_URL)
    d = d[(d.Year == 2020) & (d["Geography Type"] == "State")]
    return dict(zip(d.Name.str.title(), d["Resident Population"].str.replace(",", "").astype(int)))


def map_intro(events):
    recent = events[events.year.isin(MAP_YEARS)]
    counts = recent.pivot_table(index=["fips", "state"], columns="disaster", values="year",
                                aggfunc="count", fill_value=0)
    counts = counts.reindex(columns=KINDS, fill_value=0)
    counts.columns = [f"{c}_events" for c in counts.columns]
    harm = recent.groupby(["fips", "state"])[["deaths", "injuries"]].sum().astype(int)
    out = counts.join(harm).reset_index()
    out["types"] = (out[[f"{k}_events" for k in KINDS]] > 0).sum(axis=1)
    out["population"] = out.state.map(state_population())
    out = out.sort_values("fips")
    out.to_csv("data/mapintro.csv", index=False)
    print(f"\nWrote data/mapintro.csv ({len(out)} rows: states and DC)\n")

    print(f"Intro map facts, {MAP_YEARS[0]}–{MAP_YEARS[-1]}:")
    total = out.population.sum()
    for k in range(int(out.types.min()), len(KINDS) + 1):
        some = out[out.types >= k]
        print(f"- With {k}+ of the {len(KINDS)} kinds: {len(some)} of {len(out)}, {some.population.sum() / total:.1%} of Americans")
    print(f"- Direct deaths: {out.deaths.sum():,}; direct injuries: {out.injuries.sum():,}")
    print("- Deaths by kind:", recent.groupby("disaster").deaths.sum().astype(int).sort_values(ascending=False).to_dict())
    for c in KINDS:
        col = f"{c}_events"
        print(f"- {c}: {out[col].sum():,} reports in {(out[col] > 0).sum()} states; most in "
              f"{', '.join(out.nlargest(3, col).state)}; none in {', '.join(out[out[col] == 0].state) or '-'}")


def map_dots(events):
    """Dots for the "everything at once" map: one for every REPORTS_PER_DOT reports of a kind in a state.

    Only tornado, hail, flood and wind reports come with coordinates, so only those are written here, at
    the place of a randomly chosen report. NOAA files the other kinds by area: js/intro.js scatters
    their dots inside the state, using the counts in data/mapintro.csv.
    """
    recent = events[events.year.isin(MAP_YEARS) & events.disaster.isin(["tornado", "hail", "flood", "wind"])]
    parts = []
    for _, g in recent.groupby(["disaster", "fips"]):
        placed = g[g.lat.between(17, 72) & g.lon.between(-180, -65)]
        parts.append(placed.sample(min(len(placed), round(len(g) / REPORTS_PER_DOT)), random_state=1))
    out = pd.concat(parts)[["disaster", "fips", "lat", "lon"]].round(2)
    out.columns = ["kind", "fips", "lat", "lon"]
    out.to_csv("data/dotsintro.csv", index=False)
    print(f"\nWrote data/dotsintro.csv ({len(out):,} dots): {out.kind.value_counts().to_dict()}\n")


def map_pacific(events):
    """Tracks of Pacific hurricanes that NOAA's storm reports link to effects in the US.

    None of them crossed the US coast at hurricane strength in these years, so the Atlantic rule
    (came ashore as a hurricane) would leave them all out.
    """
    page = requests.get(PACIFIC_PAGE, timeout=60).text
    newest = max(re.findall(r"hurdat2-nepac-1949-(\d{4})-(\d{2})(\d{2})(\d{2,4})\.txt", page),
                 key=lambda f: (f[0], f[3][-2:], f[1], f[2]))
    text = requests.get(f"{PACIFIC_PAGE}hurdat2-nepac-1949-{newest[0]}-{''.join(newest[1:])}.txt", timeout=120).text
    reports = events[(events.disaster == "hurricane") & events.state.isin(PACIFIC_SIDE)]
    rows, storm = [], None
    for line in text.splitlines():
        p = [x.strip() for x in line.split(",")]
        if re.fullmatch(r"(EP|CP)\d{6}", p[0]):
            storm = {"id": p[0], "name": p[1].title(), "points": [], "hurricane": False}
            if int(p[0][4:]) in MAP_YEARS:
                rows.append(storm)
            continue
        lat, lon = (float(v[:-1]) * (-1 if v[-1] in "SW" else 1) for v in (p[4], p[5]))
        storm["points"].append((lat, lon, int(p[6])))
        storm["hurricane"] |= p[3] == "HU"
    out = []
    for storm in rows:
        said = reports[(reports.year == int(storm["id"][4:])) & reports.story.str.contains(
            r"(?i:hurricane|storm|depression|cyclone|remnants of)\s+(?i:" + storm["name"] + r")\b")]
        if storm["hurricane"] and len(said):
            print(f"- {storm['name']} {storm['id'][4:]}: {said.state.value_counts().to_dict()}")
            # wind (knots) and the states in those reports, most reports first, are for the map's hover box
            states = ";".join(said.state.value_counts().index)
            out += [{"id": storm["id"], "name": storm["name"], "lat": a, "lon": b, "wind": w, "states": states}
                    for a, b, w in storm["points"]]
    out = pd.DataFrame(out)
    out.to_csv("data/pacificintro.csv", index=False)
    print(f"Wrote data/pacificintro.csv ({out.id.nunique()} Pacific hurricanes linked to US reports)")


if __name__ == "__main__":
    main()
