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
  - [Eclipses](#eclipses)
    - [Offline data](#offline-data)
    - [Credits](#credits)

## In brief

- Installable PWA, usable offline, no account and no paywall.
- Italian and English interface, chosen from the device language (English by default).
- Tabs: Today, Eclipses, Map, Places, Settings.

## Installation

### Prerequisites

- Node.js 26 (see `.nvmrc`) and npm, or Docker with Compose.

### Configuration

There are no environment variables.

### Start

Development server:

```sh
npm ci
npm run dev
```

Docker (the image is always built locally, nothing is pulled from a registry besides the base images):

```sh
docker compose up -d --build
```

The app is then available at <http://127.0.0.1:8080>. The map archive, when present, is read from `data/tiles/` (mounted read-only and served under `/tiles/`).

## Details

Other useful commands: `npm run build`, `npm run preview`, `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`.

The layout is responsive: a bottom tab bar on phones, a side rail from 48 rem (tablets) and a sidebar with two-column screens from 64 to 72 rem (desktop). On Today, the arrow keys change the day and T goes back to now.

The extraction of the PMTiles map archive will be documented in a later step.

### Today

- **Place**: on first launch the app asks for a place. "Use my location" starts the GPS only from the button (a browser requirement); the position stays on the device, the screen is titled "Current location" with the nearest city of the offline dataset (or the coordinates) below, and the place updates only when you move more than about 1 km. "Search a city" uses the offline dataset instead. If the permission is denied, or no position can be obtained, the same screen explains what to do and keeps the city search available. Later launches resume the GPS by themselves when it was granted before. The place is shared by every tab and can be changed from Settings.
- **Dashboard**: the Sun's elevation (apparent, with refraction), azimuth and light phase with the time it ends; the Solar Wheel; sunrise and sunset with the azimuth at that moment; apparent solar time; the live countdown of the light left until civil dusk (or until civil dawn at night); the Magic hours card with all the golden and blue hour windows of the day in chronological order, each marked as upcoming, in progress ("Now") or ended; the Solar Eclipses tile (see [Eclipses](#eclipses)). The Solar Wheel opens full size on tap, with the summary of the day (sunrise, sunset, solar noon and midnight, day and night length, change from the previous day), the twilights and the light through the day. The wheel marks midnight with a wide gap in the ring: the dial shows one date, so the two sides of the gap are not contiguous in time. Times are 24 h in the time zone of the place, with "+1 d" / "−1 d" when they fall on another day. Where an event does not exist (polar night, midnight sun, white nights) one cell explains it instead of showing empty values, with the date when the Sun returns to normal.
- **Other days and times**: the header always shows the day and time. The arrows, the date picker (1900 to 2200), the time field or dragging the Sun on the wheel move to another moment; the banner turns to "Exploring" and nothing ticks any more. "Back to now" (or the T key) returns to the live clock. Day arrows keep the time of day. The arrow keys change the day.
- **Header**: the dot says whether the app is cached for offline use.
- **Settings** (provisional, the design is not final): place, language (automatic, English, Italiano), elevation correction of the horizon, true or magnetic north, golden/blue arcs on the wheel, what the wheel centre shows (Sun position, shadow length, time to the next light change, or nothing). Everything is stored on the device only.

### Eclipses

All solar eclipses from 2000 to 2200 are computed on the device from the Besselian elements of the catalog (see [Offline data](#offline-data)), for the place chosen in the app. No network is needed, except for the optional PeakFinder link.

- **Tile on Today**: the next eclipse visible from the place, with its type, date, duration (or obscuration, if partial) and the countdown to the first contact; while it is in progress the tile shows the current obscuration instead. The header opens the list, the body opens the detail. When a day and time is being explored, the tile refers to that moment.
- **List**: the eclipses not over yet, starting from the next one, with how the place sees each (total, annular, partial or not visible), duration or obscuration, and the days or years left. Two filters can be combined: the type (All, Total, Annular, Partial; hybrid eclipses appear under both Total and Annular) and "Visible here", which keeps only the eclipses seen from the place and then filters by what the place sees. On wide screens the list and the detail sit side by side. Eclipses already over are not listed, but their link (`#eclipses/<YYYY-MM-DD>`) still opens.
- **Detail**: what the place sees (total, annular, partial or none, or "Sun below the horizon" when it is set during the whole eclipse); duration of the partial phase and of totality or annularity; magnitude (diameter covered) and obscuration (area covered); the contacts C1, C2, maximum, C3 and C4 with seconds, the Sun's altitude and azimuth (true or magnetic north, as set) and the time left or elapsed. C2 and C3 appear only inside the path of totality or annularity; contacts with the Sun below the horizon are listed but marked as not visible. The accuracy of the times is shown (about ±1 s in the near term, growing with the years because the Earth's rotation is forecast); above ±30 s they are flagged as indicative. While the eclipse is in progress a card shows the phase, the current obscuration and magnitude, and the next contact. A safety notice explains how to observe (ISO 12312-2 filters, and when they can be removed for a total eclipse).
- **Sky preview**: the sky towards the Sun over a flat open horizon (no terrain yet) and a magnified view of Sun and Moon at the instant chosen with the contact buttons or a slider (the maximum by default), with the Sun's path from first to last contact. The optional PeakFinder link shows the real horizon: it opens only on tap, in a new tab, needs a network connection, and sends peakfinder.com the coordinates of the place (about 10 m precision), the Sun's direction and the time.
- **Eclipse in progress**: a full-screen mode offered on the day of the eclipse, until 10 minutes after the last contact. It shows a large clock with seconds and the time zone of the place (and the device's, if different), the current phase, the countdown to the next contact, a progress bar, obscuration, magnitude, the Sun's altitude, the list of contacts (upcoming ones with the time left, passed ones as "ago") and the enlarged Sun and Moon with the Moon's track. The screen is kept on where the browser supports Screen Wake Lock (otherwise a note suggests lengthening the screen timeout). An optional sound cue plays a beep at each contact above the horizon and a short one 10 seconds before C2 and C3, only while the app is open: there are no background alarms.

### Offline data

All data is bundled in the app and precached by the service worker, so city search, timezones and magnetic declination work without a network.

- **Cities**: `src/data/cities/cities.bin` (about 34 000 cities with population of at least 15 000, with Italian names, elevation and IANA timezone), searched in a Web Worker. Regenerate with `node scripts/data/build-cities.mjs <cache-dir>` (needs `unzip`; downloads about 200 MB from GeoNames into a new, empty cache directory outside the repository).
- **Timezones**: any coordinate on Earth through `@photostructure/tz-lookup`, a compact offline lookup built from timezone-boundary-builder; very close to a border it may return the neighbouring zone, so the timezone stored with a city is preferred for places from the dataset.
- **Eclipses**: `src/data/eclipses/eclipses.json`, the Besselian elements of the 463 solar eclipses from 2000 to 2200 (about 120 KB), decoded by `src/data/eclipses/index.ts`. Regenerate with `node scripts/data/build-eclipses.mjs <cache-dir>` (downloads a 6 MB CSV from NASA GSFC into a new, empty cache directory outside the repository).
- **Magnetic declination**: the World Magnetic Model WMM2025 (valid 2025.0 to 2030.0) evaluated on the device, `src/data/wmm`. Regenerate the coefficients with `node scripts/data/build-wmm.mjs <path to WMM.COF>` from the NOAA/NCEI `WMM2025COF.zip`; the model must be replaced by WMM2030 before 2030.

### Credits

- [GeoNames](https://www.geonames.org/) city data (CC BY 4.0)
- [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder) by Evan Siroky (ODbL), through [@photostructure/tz-lookup](https://github.com/photostructure/tz-lookup) (CC0)
- [World Magnetic Model WMM2025](https://www.ncei.noaa.gov/products/world-magnetic-model) by NOAA/NCEI and the British Geological Survey (public domain)
- Solar position from the truncated VSOP87D series (P. Bretagnon and G. Francou, IMCCE / Paris Observatory)
- Regression fixtures generated with [Skyfield](https://rhodesmill.org/skyfield/) (JPL DE440 ephemeris) and [Astral](https://github.com/sffjunkie/astral)
- Eclipse Predictions by Fred Espenak (NASA's GSFC): Besselian elements provided by Jean Meeus, from the NASA/TP-2006-214141 catalog (<https://eclipse.gsfc.nasa.gov/SEcat5/beselm.html>). This data is not covered by the MIT license, see `src/data/eclipses/NOTICE.md`
- [Protomaps](https://protomaps.com/) and [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- [Natural Earth](https://www.naturalearthdata.com/) (public domain)
- Fonts: [Manrope](https://fonts.google.com/specimen/Manrope) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (SIL OFL)
- Ginger itself is released under the MIT license (see `LICENSE`).
