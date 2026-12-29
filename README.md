# Ginger

Offline-first PWA for solar calculations and outdoor photography. All astronomical calculations run on the device; the network is used as little as possible.

- [Ginger](#ginger)
  - [In brief](#in-brief)
  - [Installation](#installation)
    - [Prerequisites](#prerequisites)
    - [Configuration](#configuration)
    - [Start](#start)
  - [Details](#details)
    - [Today](#today)
    - [Year](#year)
    - [Places](#places)
    - [Eclipses](#eclipses)
    - [Map](#map)
    - [Offline data](#offline-data)
    - [Credits](#credits)

## In brief

- Installable PWA, usable offline, no account and no paywall.
- Italian and English interface, chosen from the device language (English by default).
- Tabs: Today, Eclipses, Map, Places, Settings.

## Installation

### Prerequisites

- Node.js 26 (see `.nvmrc`) and pnpm, or Docker with Compose.

### Configuration

There are no environment variables.

### Start

Development server:

```sh
pnpm install
pnpm dev
```

Docker (the image is always built locally, nothing is pulled from a registry besides the base images):

```sh
docker compose up -d --build
```

The app is then available at <http://127.0.0.1:8080>.

## Details

Other useful commands: `pnpm build`, `pnpm preview`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format:check`.

The layout is responsive: a bottom tab bar on phones, a side rail from 48 rem (tablets) and a sidebar with two-column screens from 64 to 72 rem (desktop). On Today, the arrow keys change the day and T goes back to now.

#### Offline map

The world map used without network (zoom 0 to 6, about 45 MiB) is not in git. Prepare it before building:

```sh
brew install pmtiles   # or download a binary from the go-pmtiles releases
pnpm map               # PMTILES=/path/to/pmtiles if it is not on PATH
```

It needs the official [go-pmtiles](https://github.com/protomaps/go-pmtiles/releases) CLI, on `PATH` or named by `PMTILES`. The script extracts the latest [Protomaps daily build](https://maps.protomaps.com/builds/) (`MAP_BUILD=YYYYMMDD` picks another; builds are kept for a few days), adds the main rivers from [Natural Earth](https://www.naturalearthdata.com/) and writes the files, in chunks of at most 20 MiB, to `public/map/`. `pnpm build`, the tests and the Docker build work without them (the app then has no offline map); `pnpm deploy` stops if they are missing.

### Today

- **Place**: on first launch the app asks for a place. "Use my location" starts the GPS only from the button (a browser requirement); the position stays on the device, the screen is titled "Current location" with the nearest city of the offline dataset (or the coordinates) below, and the place updates only when you move more than about 1 km. "Search a city" uses the offline dataset instead. If the permission is denied, or no position can be obtained, the same screen explains what to do and keeps the city search available. Later launches, and every return to the app from the background, resume the GPS by themselves when it was granted before, so the place follows you on a trip. When the GPS is not delivering a position, Today says "Last position" and offers "Retry". Choosing a city, a favorite or typed coordinates keeps that fixed place and stops following the GPS until you tap "Use my location" again. The place is shared by every tab and is changed from the [Places](#places) tab.
- **Dashboard**: the Sun's elevation (apparent, with refraction), azimuth and light phase with the time it ends; the Solar Wheel; sunrise and sunset with the azimuth at that moment; apparent solar time; the live countdown of the light left until civil dusk (or until civil dawn at night); the Magic hours card with all the golden and blue hour windows of the day in chronological order, each marked as upcoming, in progress ("Now") or ended; the Solar Eclipses tile (see [Eclipses](#eclipses)). The Solar Wheel opens full size on tap, with the summary of the day (sunrise, sunset, solar noon and midnight, day and night length, change from the previous day), the twilights and the light through the day. The wheel marks midnight with a wide gap in the ring: the dial shows one date, so the two sides of the gap are not contiguous in time. Times are 24 h in the time zone of the place, with "+1 d" / "−1 d" when they fall on another day. Where an event does not exist (polar night, midnight sun, white nights) one cell explains it instead of showing empty values, with the date when the Sun returns to normal.
- **Other days and times**: the header always shows the day and time. The arrows, the date picker (1900 to 2200), the time field or dragging the Sun on the wheel move to another moment; the banner turns to "Exploring" and nothing ticks any more. "Back to now" (or the T key) returns to the live clock. Day arrows keep the time of day. The arrow keys change the day.
- **Header**: the dot says whether the app is cached for offline use.
- **Settings** (provisional, the design is not final): place (with a "Change place" button that opens the Places tab), language (automatic, English, Italiano), elevation correction of the horizon, true or magnetic north, golden/blue arcs on the wheel, what the wheel centre shows (Sun position, shadow length, time to the next light change, or nothing), and the memory used by the app and the offline map (with its manual download). Everything is stored on the device only.

### Year

A Day | Year switch on Today opens the year view (`#today/year`) with statistics for the whole year at the current place. The header lets you move to another year (1900 to 2200) and go back to the current one. Everything is computed once per year on the device (about 20 ms), so it works offline, and it also works at the poles and in the southern hemisphere.

- **Seasons**: equinoxes and solstices with date and time, the length of each season, and "Past" or the time left. Accurate for 1900 to 2100; later events are marked as approximate.
- **Earth's orbit**: perihelion and aphelion with the Earth–Sun distance, date and a ±2 h time range (the distance barely changes near the apsides, so the time is uncertain; the date is reliable).
- **Year extremes**: longest and shortest day and night, earliest and latest sunrise and sunset, highest and lowest Sun at noon, with the dates (or the periods, when several days tie, as in the polar plateaus).
- **Yearly trend**: charts of sunrise and sunset in local time (with the daylight saving steps), day and night length, solar noon, and sunrise and sunset azimuth (true or magnetic north, as set). A cursor you drag shares the day across the charts and shows its values below.
- **Bright nights and dark days**: the days when the Sun at solar midnight stays above −6°, −12° or −18° (civil, nautical, astronomical twilight) and when at solar noon it stays below them, as periods that may span the new year.

### Places

- **Current position**: "Use my location" starts the GPS; with a denied permission the tab explains what to do.
- **Search**: the offline dataset first. When it has no match, an "Search online" button searches [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) (CC BY 4.0, no key). It runs only on that tap, never while typing, and the app says first that the typed text is sent to Open-Meteo; results without a valid time zone are discarded.
- **Coordinates**: one field for latitude and longitude (decimal numbers separated by a comma, a semicolon or a space) and an optional name; the time zone comes from the offline lookup and the elevation from the nearest city within 50 km.
- **Preview and favorites**: a picked place shows a highlighted card (name, coordinates, elevation, time zone) with "Confirm" and "Add to favorites" (a notice appears if a favorite already exists within about 1 km). Favorites are stored on the device only; tapping one opens its dashboard.
- The Credits screen (Settings) lists the data sources and licences and works offline.

### Eclipses

All solar eclipses from 2000 to 2200 are computed on the device from the Besselian elements of the catalog (see [Offline data](#offline-data)), for the place chosen in the app. No network is needed, except for the optional PeakFinder link.

- **What you see from here** counts only what happens with the Sun above the horizon (the type of the eclipse, used by the type filter with "Visible here" off, never changes). When the maximum is below the horizon, obscuration and magnitude are those at sunset or sunrise, and say so. A place is "total" or "annular" only if part of that phase is above the horizon, otherwise "partial"; the list, the filter with "Visible here" on, the tile, the detail, the map card and the safety notices all follow this rule. While the eclipse is in progress with the Sun down, the tile and the detail say so instead of showing a percentage.
- **Tile on Today**: the next eclipse visible from the place, with its type, date, duration (or obscuration, if partial) and the countdown to the first contact; while it is in progress the tile shows the current obscuration instead. The header opens the list, the body opens the detail. When a day and time is being explored, the tile refers to that moment.
- **List**: the eclipses not over yet, starting from the next one, with how the place sees each (total, annular, partial or not visible), duration or obscuration, and the days or years left, dated as the place lives the local maximum. Two filters can be combined: the type (All, Total, Annular, Partial; hybrid eclipses appear under both Total and Annular) and "Visible here", which keeps only the eclipses seen from the place and then filters by what the place sees. On wide screens the list and the detail sit side by side. Eclipses already over are listed only with "Show past" (off at every start): the past ones since 2000 then appear above the next one, with how long ago they were.
- **Detail**: what the place sees (total, annular, partial or none, or "Sun below the horizon" when it is set during the whole eclipse); duration of the partial phase and of totality or annularity; magnitude (diameter covered) and obscuration (area covered); the contacts C1, C2, maximum, C3 and C4 with seconds, the Sun's altitude and azimuth (true or magnetic north, as set) and the time left or elapsed. C2 and C3 appear only inside the path of totality or annularity; contacts with the Sun below the horizon are listed but marked as not visible. The accuracy of the times is shown (about ±1 s in the near term, growing with the years because the Earth's rotation is forecast); above ±30 s they are flagged as indicative. While the eclipse is in progress a card shows the phase, the current obscuration and magnitude, and the next contact. A safety notice explains how to observe (ISO 12312-2 filters, and when they can be removed for a total eclipse).
- **Sky preview**: the sky towards the Sun over a flat open horizon (no terrain yet) and a magnified view of Sun and Moon at the instant chosen with the contact buttons or a slider (the maximum by default), with the Sun's path from first to last contact. The optional PeakFinder link shows the real horizon: it opens only on tap, in a new tab, needs a network connection, and sends peakfinder.com the coordinates of the place (about 10 m precision), the Sun's direction and the time.
- **Eclipse in progress**: a full-screen mode offered on the day of the eclipse, until 10 minutes after the last contact. It shows a large clock with seconds and the time zone of the place (and the device's, if different), the current phase, the countdown to the next contact, a progress bar, obscuration, magnitude, the Sun's altitude, the list of contacts (upcoming ones with the time left, passed ones as "ago") and the enlarged Sun and Moon with the Moon's track. The screen is kept on where the browser supports Screen Wake Lock (otherwise a note suggests lengthening the screen timeout). An optional sound cue plays a beep at each contact above the horizon and a short one 10 seconds before C2 and C3, only while the app is open: there are no background alarms. Browsers start audio only after a tap: while the sound is on but still locked, the screen asks for one.

### Map

The Map tab shows the Earth as a globe (or as a flat Mercator map, from the settings) with day, the three twilight bands and night, computed on the device for the time shared with Today (tap the time to move through the day). Favorites and the current place are marked on it; tapping a point or a favorite shows its light, sunrise, sunset and light left, and the crosshair adds a custom point.

The map itself comes from [OpenFreeMap](https://openfreemap.org/) (no key): **viewing the map sends the viewed area to OpenFreeMap**, as with any online map. **Without a network**, or when the online tiles cannot be reached, the app draws the bundled world map instead: coasts, water, main rivers, woods, glaciers, parks, main roads, borders and names up to zoom 6 (enlarged beyond), without relief. The app downloads it once, in the background, from its own server as soon as it starts (about 45 MiB, also on mobile data), and asks the browser for persistent storage; the Map tab shows the progress. A download interrupted by closing or reloading the app resumes at the next start from the chunks already stored, and a newer map is downloaded again. A download that fails (network, storage quota, wrong size) is never retried by itself, not even at the next launches: the map screens show a closable banner, and only "Retry" in Settings tries again. A check for the map that fails at startup, before anything is downloaded, is silent and repeated at the next start. Until the download is complete, without a network only the globe, the night and the markers are shown.

The relief shading uses elevation tiles from [Mapterhorn](https://mapterhorn.com/) (no key), online only: they are neither precached nor downloaded for offline use, and without them the map works without relief. **Viewing the map also sends the viewed area to Mapterhorn**, whose [privacy policy](https://mapterhorn.com/privacy-policy/) says it stores request data, including the IP address and the requested path, for up to 30 days. It is a free service with no stated availability guarantee.

### Offline data

Except for the [offline map](#map), which the app downloads separately, all data is bundled in the app and precached by the service worker, so city search, timezones and magnetic declination work without a network.

- **Cities**: `src/data/cities/cities.bin` (about 34 000 cities with population of at least 15 000, with Italian names, elevation and IANA timezone), searched in a Web Worker. Regenerate with `node scripts/data/build-cities.mjs <cache-dir>` (needs `unzip`; downloads about 200 MB from GeoNames into a new, empty cache directory outside the repository).
- **Timezones**: any coordinate on Earth through `@photostructure/tz-lookup`, a compact offline lookup built from timezone-boundary-builder; very close to a border it may return the neighbouring zone, so the timezone stored with a city is preferred for places from the dataset.
- **Eclipses**: `src/data/eclipses/eclipses.json`, the Besselian elements of the 463 solar eclipses from 2000 to 2200 (about 120 KB), decoded by `src/data/eclipses/index.ts`. Regenerate with `node scripts/data/build-eclipses.mjs <cache-dir>` (downloads a 6 MB CSV from NASA GSFC into a new, empty cache directory outside the repository).
- **Magnetic declination**: the World Magnetic Model WMM2025 (valid 2025.0 to 2030.0) evaluated on the device, `src/data/wmm`. Regenerate the coefficients with `node scripts/data/build-wmm.mjs <path to WMM.COF>` from the NOAA/NCEI `WMM2025COF.zip`; the model must be replaced by WMM2030 before 2030.

### Credits

- [GeoNames](https://www.geonames.org/) city data (CC BY 4.0)
- [Open-Meteo](https://open-meteo.com/) geocoding (CC BY 4.0, data based on GeoNames), used only for the online place search on tap
- [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder) by Evan Siroky (ODbL), through [@photostructure/tz-lookup](https://github.com/photostructure/tz-lookup) (CC0)
- [World Magnetic Model WMM2025](https://www.ncei.noaa.gov/products/world-magnetic-model) by NOAA/NCEI and the British Geological Survey (free use, NOAA/NCEI). Citation: NOAA NCEI Geomagnetic Modeling Team; British Geological Survey. 2024: World Magnetic Model 2025. <https://doi.org/10.25921/aqfd-sd83>
- Solar position from the truncated [VSOP87D](https://ftp.imcce.fr/pub/ephem/planets/vsop87/) series (P. Bretagnon and G. Francou, IMCCE / Paris Observatory; no licence stated, published freely by IMCCE)
- Regression fixtures generated with [Skyfield](https://rhodesmill.org/skyfield/) (JPL DE440 ephemeris) and [Astral](https://github.com/sffjunkie/astral)
- Eclipse Predictions by Fred Espenak (NASA's GSFC): Besselian elements provided by Jean Meeus, from the NASA/TP-2006-214141 catalog (<https://eclipse.gsfc.nasa.gov/SEcat5/beselm.html>), free use with acknowledgment. This data is not covered by the MIT license, see `src/data/eclipses/NOTICE.md`
- [MapLibre GL JS](https://maplibre.org/) (BSD 3-Clause), which draws the map; its licence and those of the packages bundled with it are in `public/THIRD-PARTY-LICENSES.txt`
- Online map from [OpenFreeMap](https://openfreemap.org/): © [OpenMapTiles](https://openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)
- Relief from [Mapterhorn](https://mapterhorn.com/attribution), built from open elevation data; each source has its own licence, listed on that page
- Offline map from [Protomaps](https://protomaps.com/), an Open Database License produced work with data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); read with [PMTiles](https://github.com/protomaps/PMTiles) (BSD 3-Clause)
- Rivers of the offline map from [Natural Earth](https://www.naturalearthdata.com/) (public domain)
- Fonts: [Manrope](https://fonts.google.com/specimen/Manrope) (Copyright The Manrope Project Authors) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (Copyright The JetBrains Mono Project Authors), SIL OFL 1.1; copyright notices and licence text in `public/THIRD-PARTY-LICENSES.txt`, shipped with the app
- Ginger itself is released under the MIT license (see `LICENSE`).
