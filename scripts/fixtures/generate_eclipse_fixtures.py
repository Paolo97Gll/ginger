"""Generate the regression fixtures of the Ginger eclipse engine from two independent references.

(a) The US Naval Observatory solar eclipse API (https://aa.usno.navy.mil/api/eclipses/solar/date). Its input checks
    accept 1800-2050, but it only answers up to 2026: later dates fail with HTTP 500 (tried 2027-2035, December 2026).
    Raw responses are cached in ``usno-raw.json`` and only requested when missing (one request per 1.5 s at most).
(b) A topocentric computation with Skyfield and the JPL DE440 ephemeris: apparent places of the Sun and of the Moon seen
    from the observer, the Sun's angular radius 959.63 arcsec at 1 AU, the Moon's radius k * 6378.14 km with the NASA
    constants k1 = 0.272488 (penumbra, contacts C1/C4 and magnitude) and k2 = 0.272281 (umbra, contacts C2/C3), Moon
    centre of mass, no refraction, WGS84 ellipsoid, no polar motion. Delta T is the Espenak-Meeus polynomial of
    ``src/engine/deltaT.ts`` (not the value NASA assumed for the catalog), so the comparison checks geometry,
    ephemeris and Delta T handling rather than model choices.

Usage, from the repository root::

    python -I scripts/fixtures/generate_eclipse_fixtures.py EPHEMERIS_BSP OUTPUT_DIR

``OUTPUT_DIR`` is normally ``tests/fixtures/eclipse``. The ephemeris file (de440.bsp) is downloaded by hand into its
own directory, never inside the repository. The output is deterministic (no timestamps).
"""

import argparse
import datetime
import json
import math
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, NamedTuple

import numpy as np
import skyfield
from skyfield.api import load, wgs84
from skyfield.jpllib import SpiceKernel
from skyfield.timelib import Timescale

UNIX_EPOCH_JD = 2440587.5
J2000_JD = 2451545.0
MS_PER_DAY = 86_400_000
DAY_S = 86_400.0

SUN_RADIUS_ARCSEC = 959.63
EARTH_RADIUS_KM = 6378.14
K_PENUMBRA = 0.272488
K_UMBRA = 0.272281
RAD_TO_ARCSEC = 180.0 / math.pi * 3600.0

USNO_URL = "https://aa.usno.navy.mil/api/eclipses/solar/date"
USNO_USER_AGENT = "ginger-pwa-fixture-generator (open-source test fixtures; one request per 1.5 s)"
USNO_MIN_INTERVAL_S = 1.5
USNO_LAST_YEAR = 2026

# Coarse scan step of the search for contacts, in days (2 minutes).
SCAN_STEP_DAYS = 2.0 / 1440.0
# Half width of the scan around 12:00 UT of the eclipse date: eclipses are seen up to about 26 h after 00:00 UT.
SCAN_HALF_WIDTH_DAYS = 1.0
EVENTS = ("c1", "c2", "max", "c3", "c4")


class Case(NamedTuple):
    """A fixture case: identifier, eclipse date (NASA calendar date), place, latitude, longitude, elevation (m)."""

    id: str
    date: str
    place: str
    lat: float
    lon: float
    elevation: float
    note: str


# Observer placements ("note" tells what the case exercises). Greatest-eclipse points of the 2051-2200 cases were
# taken from the NASA catalog and rounded; they only serve as places where the eclipse is central.
CASES = [
    Case(
        "2000-02-05-antarctic-plateau", "2000-02-05", "Antarctic plateau", -77.0, 0.0, 2000, "partial, southern polar"
    ),
    Case("2001-06-21-zambia", "2001-06-21", "Zambia", -15.4, 28.3, 1200, "total, elevation"),
    Case("2002-12-04-ceduna", "2002-12-04", "Ceduna", -32.13, 133.69, 20, "total, C4 below the horizon"),
    Case(
        "2003-05-31-reykjavik", "2003-05-31", "Reykjavik", 64.15, -21.94, 10, "annular, sunrise: C1 below the horizon"
    ),
    Case("2005-04-08-pacific", "2005-04-08", "South Pacific", -10.567, -118.985, 0, "hybrid eclipse, total here"),
    Case("2005-10-03-madrid", "2005-10-03", "Madrid", 40.42, -3.7, 650, "annular, elevation"),
    Case("2010-07-11-easter-island", "2010-07-11", "Easter Island", -27.15, -109.43, 50, "total, southern hemisphere"),
    Case(
        "2012-05-20-bering-east",
        "2012-05-20",
        "Bering Sea, 179.9E",
        49.5,
        179.9,
        0,
        "annular, antimeridian, UT date change",
    ),
    Case(
        "2012-05-20-bering-west",
        "2012-05-20",
        "Bering Sea, 179.9W",
        49.5,
        -179.9,
        0,
        "annular, antimeridian, UT date change",
    ),
    Case("2012-11-13-cairns", "2012-11-13", "Cairns", -16.92, 145.77, 5, "total, Sun 1.5 degrees high at C1"),
    Case(
        "2013-11-03-libreville",
        "2013-11-03",
        "Libreville",
        0.39,
        9.45,
        10,
        "partial, magnitude 0.98 next to the hybrid path",
    ),
    Case("2015-03-20-longyearbyen", "2015-03-20", "Longyearbyen", 78.22, 15.65, 30, "total, high latitude"),
    Case("2015-03-20-near-pole", "2015-03-20", "Near the North Pole", 89.5, 0.0, 0, "total, polar, Sun on the horizon"),
    Case("2015-03-20-rome", "2015-03-20", "Rome", 41.9, 12.5, 50, "partial"),
    Case("2017-08-21-jackson-hole", "2017-08-21", "Jackson Hole", 43.48, -110.76, 1900, "total, high elevation"),
    Case(
        "2019-07-02-la-silla",
        "2019-07-02",
        "La Silla Observatory",
        -29.26,
        -70.73,
        2400,
        "total, high elevation, Sun low at C4",
    ),
    Case("2019-12-26-singapore", "2019-12-26", "Singapore", 1.35, 103.82, 15, "annular, equatorial"),
    Case("2021-12-04-union-glacier", "2021-12-04", "Union Glacier", -79.77, -83.2, 700, "total, Antarctica"),
    Case("2023-04-20-exmouth", "2023-04-20", "Exmouth", -21.93, 114.12, 10, "hybrid eclipse, total here"),
    Case("2023-10-14-albuquerque", "2023-10-14", "Albuquerque", 35.08, -106.65, 1620, "annular, elevation"),
    Case("2024-04-08-new-york", "2024-04-08", "New York", 40.71, -74.0, 10, "partial, magnitude 0.91"),
    Case("2026-08-12-reykjavik", "2026-08-12", "Reykjavik", 64.15, -21.94, 10, "total, short totality"),
    Case("2026-08-12-valencia", "2026-08-12", "Valencia", 39.47, -0.38, 15, "total, Sun sets before C4"),
    Case(
        "2026-08-12-limit-inside",
        "2026-08-12",
        "Bay of Biscay",
        43.9065,
        -4.0,
        0,
        "total, 18 s of totality next to the limit",
    ),
    Case(
        "2026-08-12-limit-outside",
        "2026-08-12",
        "Bay of Biscay",
        43.9265,
        -4.0,
        0,
        "partial, magnitude 0.9999 just outside the limit",
    ),
    Case("2027-08-02-luxor", "2027-08-02", "Luxor", 25.7, 32.6, 80, "total, 6 min of totality"),
    Case("2028-07-22-sydney", "2028-07-22", "Sydney", -33.87, 151.21, 58, "total, southern hemisphere"),
    Case(
        "2052-03-30-mexico",
        "2052-03-30",
        "Central Mexico",
        22.38,
        -102.53,
        2000,
        "total, elevation, after USNO's last date",
    ),
    Case("2055-07-24-south-africa", "2055-07-24", "South Africa", -33.96, 25.6, 60, "total"),
    Case("2061-04-20-russia", "2061-04-20", "Northern Russia", 64.54, 59.16, 300, "total, high latitude"),
    Case("2064-02-17-indian-ocean", "2064-02-17", "Indian Ocean", 7.03, 69.74, 0, "annular, 4.5 min"),
    Case("2076-01-06-south-pole", "2076-01-06", "Near the South Pole", -87.175, -173.725, 2800, "total, polar plateau"),
    Case("2100-03-10-pacific", "2100-03-10", "North Pacific", 11.96, -162.43, 0, "annular, UT date change"),
    Case("2104-06-22-pacific", "2104-06-22", "South Pacific", -16.56, -96.85, 0, "total, beyond 2100"),
    Case("2115-05-24-siberia", "2115-05-24", "Siberia", 67.81, 109.38, 300, "total, high latitude"),
    Case("2131-12-19-colombia", "2131-12-19", "Colombia", 7.55, -72.76, 1500, "annular, 5 min, elevation"),
    Case(
        "2150-06-25-pacific",
        "2150-06-25",
        "Central Pacific, 178E",
        18.27,
        178.13,
        0,
        "total, antimeridian, UT date change",
    ),
    Case(
        "2160-11-27-southern-ocean", "2160-11-27", "Southern Ocean", -60.08, -171.56, 0, "annular, southern hemisphere"
    ),
    Case("2200-04-14-maine", "2200-04-14", "Maine coast", 43.79, -68.34, 10, "total, last century"),
    Case("2200-04-14-rome", "2200-04-14", "Rome", 41.9, 12.5, 50, "partial, Sun below the horizon at C4"),
]


def delta_t_espenak(year: float) -> float:
    """Delta T (TT - UT1, seconds) as in ``src/engine/deltaT.ts`` for the years 1986-3000."""
    if year < 2005:
        u = year - 2000
        return 63.86 + u * (0.3345 + u * (-0.060374 + u * (0.0017275 + u * (0.000651814 + u * 0.00002373599))))
    if year < 2050:
        u = year - 2000
        return 62.92 + u * (0.32217 + u * 0.005589)
    u = (year - 1820) / 100
    if year < 2150:
        return -20 + 32 * u * u - 0.5628 * (2150 - year)
    return -20 + 32 * u * u


def decimal_year(ut_jd: float) -> float:
    """Decimal year of a UT Julian date, as ``decimalYear`` of ``src/engine/deltaT.ts``."""
    return 2000 + (ut_jd - J2000_JD) / 365.2425


def to_ms(whole: Any, fraction: Any) -> float:
    """Epoch milliseconds of a UT1 Julian date given in two parts, rounded to 1 ms."""
    return round(((float(whole) - UNIX_EPOCH_JD) + float(fraction)) * MS_PER_DAY)


def date_jd(date: str) -> float:
    """Julian date of 00:00 on a ``YYYY-MM-DD`` date."""
    year, month, day = (int(p) for p in date.split("-"))
    a = (14 - month) // 12
    y = year + 4800 - a
    m = month + 12 * a - 3
    jdn = day + (153 * m + 2) // 5 + 365 * y + y // 4 - y // 100 + y // 400 - 32045
    return jdn - 0.5


def circle_overlap_fraction(rs: float, rm: float, sep: float) -> float:
    """Fraction of the Sun's disc covered by the Moon's disc (radii and separation in the same unit)."""
    if sep >= rs + rm:
        return 0.0
    if sep <= abs(rs - rm):
        return min(1.0, (rm / rs) ** 2)
    a = rs * rs * math.acos((sep * sep + rs * rs - rm * rm) / (2 * sep * rs))
    b = rm * rm * math.acos((sep * sep + rm * rm - rs * rs) / (2 * sep * rm))
    c = 0.5 * math.sqrt((-sep + rs + rm) * (sep + rs - rm) * (sep - rs + rm) * (sep + rs + rm))
    return (a + b - c) / (math.pi * rs * rs)


class DE440Reference:
    """Topocentric eclipse circumstances computed with Skyfield and DE440 for a given Delta T."""

    def __init__(self, eph: SpiceKernel, leap_source: Timescale, delta_t: float) -> None:
        """
        Parameters
        ----------
        eph
            DE440 kernel.
        leap_source
            Any Skyfield timescale (only its leap second tables are used).
        delta_t
            TT - UT1 in seconds, constant over the eclipse.
        """
        self.__delta_t = delta_t
        self.__ts = Timescale(
            lambda jd: np.full_like(np.asarray(jd, dtype=float), delta_t),
            leap_source.leap_dates,
            leap_source.leap_offsets,
        )
        self.__earth, self.__sun, self.__moon = eph["earth"], eph["sun"], eph["moon"]

    def __geometry(self, observer: Any, ut_whole: np.ndarray, ut_fraction: np.ndarray) -> dict[str, np.ndarray]:
        """Separation and angular radii (arcsec), Sun altitude and azimuth (degrees) at UT1 Julian dates."""
        t = self.__ts.ut1_jd(ut_whole + ut_fraction)
        at = observer.at(t)
        sun = at.observe(self.__sun).apparent()
        moon = at.observe(self.__moon).apparent()
        u, v = sun.position.au, moon.position.au
        un, vn = u / np.linalg.norm(u, axis=0), v / np.linalg.norm(v, axis=0)
        sep = np.arctan2(np.linalg.norm(np.cross(un, vn, axis=0), axis=0), np.sum(un * vn, axis=0)) * RAD_TO_ARCSEC
        moon_km = moon.distance().km
        alt, az, _ = sun.altaz()
        return {
            "sep": sep,
            "rs": SUN_RADIUS_ARCSEC / sun.distance().au,
            "rm1": K_PENUMBRA * EARTH_RADIUS_KM / moon_km * RAD_TO_ARCSEC,
            "rm2": K_UMBRA * EARTH_RADIUS_KM / moon_km * RAD_TO_ARCSEC,
            "alt": alt.degrees,
            "az": az.degrees,
        }

    def __at(self, observer: Any, jd: float) -> dict[str, float]:
        """Scalar geometry at a UT1 Julian date."""
        whole = np.array([math.floor(jd)])
        g = self.__geometry(observer, whole, np.array([jd - whole[0]]))
        return {k: float(v[0]) for k, v in g.items()}

    def __bisect(self, observer: Any, f: Any, lo: float, hi: float) -> float:
        """Root of ``f(geometry)`` between two UT1 Julian dates where it changes sign (precision 0.1 ms)."""
        flo = f(self.__at(observer, lo))
        while (hi - lo) * DAY_S > 1e-4:
            mid = 0.5 * (lo + hi)
            fmid = f(self.__at(observer, mid))
            if (fmid > 0) == (flo > 0):
                lo, flo = mid, fmid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    def circumstances(self, date: str, lat: float, lon: float, elevation: float) -> dict[str, Any]:
        """Contacts, maximum, magnitude and obscuration seen from a place on the day of an eclipse (NASA date)."""
        observer = self.__earth + wgs84.latlon(lat, lon, elevation_m=elevation)
        start = date_jd(date) + 0.5 - SCAN_HALF_WIDTH_DAYS
        n = int(2 * SCAN_HALF_WIDTH_DAYS / SCAN_STEP_DAYS)
        offsets = np.arange(n) * SCAN_STEP_DAYS
        grid = start + offsets
        g = self.__geometry(observer, np.floor(grid), grid - np.floor(grid))
        penumbra = g["sep"] - (g["rs"] + g["rm1"])
        inside = np.where(penumbra < 0)[0]
        if len(inside) == 0:
            return {"visible": False}
        # Only one eclipse per day: the first contiguous run of samples inside the penumbra.
        first = inside[0]
        last = first
        while last + 1 < n and penumbra[last + 1] < 0:
            last += 1
        if first == 0 or last == n - 1:
            raise ValueError(f"{date}: the scan window does not enclose the partial phase")
        pen = lambda x: x["sep"] - (x["rs"] + x["rm1"])  # noqa: E731
        t_c1 = self.__bisect(observer, pen, grid[first - 1], grid[first])
        t_c4 = self.__bisect(observer, pen, grid[last], grid[last + 1])
        t_max = self.__maximum(observer, t_c1, t_c4)
        gmax = self.__at(observer, t_max)
        umbra_radius = gmax["rs"] - gmax["rm2"]  # signed: negative when the umbra reaches the observer
        found: dict[str, float] = {"c1": t_c1, "max": t_max, "c4": t_c4}
        central = gmax["sep"] < abs(umbra_radius)
        if central:
            core = lambda x: x["sep"] - abs(x["rs"] - x["rm2"])  # noqa: E731
            found["c2"] = self.__bisect(observer, core, t_c1, t_max)
            found["c3"] = self.__bisect(observer, core, t_max, t_c4)
        events: dict[str, Any] = {}
        for name in EVENTS:
            if name in found:
                gx = self.__at(observer, found[name])
                events[name] = {
                    "ut": to_ms(math.floor(found[name]), found[name] - math.floor(found[name])),
                    "altitude": round(gx["alt"], 4),
                    "azimuth": round(gx["az"], 4),
                }
            else:
                events[name] = None
        magnitude = (gmax["rs"] + gmax["rm1"] - gmax["sep"]) / (2 * gmax["rs"] + gmax["rm1"] - gmax["rm2"])
        kind = ("total" if umbra_radius < 0 else "annular") if central else "partial"
        return {
            "visible": True,
            "kind": kind,
            "events": events,
            "magnitude": round(magnitude, 5),
            "obscuration": round(circle_overlap_fraction(gmax["rs"], gmax["rm1"], gmax["sep"]), 5),
            "minSeparationArcsec": round(gmax["sep"], 3),
        }

    def __maximum(self, observer: Any, lo: float, hi: float) -> float:
        """UT1 Julian date of the minimum Sun-Moon separation (golden section, precision 0.1 ms)."""
        ratio = (math.sqrt(5) - 1) / 2
        a, b = lo, hi
        c, d = b - ratio * (b - a), a + ratio * (b - a)
        fc, fd = self.__at(observer, c)["sep"], self.__at(observer, d)["sep"]
        while (b - a) * DAY_S > 1e-4:
            if fc < fd:
                b, d, fd = d, c, fc
                c = b - ratio * (b - a)
                fc = self.__at(observer, c)["sep"]
            else:
                a, c, fc = c, d, fd
                d = a + ratio * (b - a)
                fd = self.__at(observer, d)["sep"]
        return 0.5 * (a + b)


def usno_request_url(case: Case) -> str:
    """URL of the USNO request for a case (date without zero padding, coordinates in degrees, height in metres)."""
    year, month, day = (int(p) for p in case.date.split("-"))
    return f"{USNO_URL}?date={year}-{month}-{day}&coords={case.lat},{case.lon}&height={case.elevation}"


def save_cache(path: Path, cache: dict[str, Any]) -> None:
    """Writes the raw USNO responses (sorted, deterministic)."""
    document = {
        "description": "Raw responses of the USNO solar eclipse API, keyed by request URL. A request is only sent when "
        "its URL is missing from this file; delete an entry to refresh it.",
        "source": USNO_URL,
        "responses": cache,
    }
    path.write_text(json.dumps(document, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def fetch_usno(case: Case, cache: dict[str, Any], cache_path: Path, last_request: list[float]) -> dict[str, Any]:
    """Raw USNO response of a case, from the cache or from the API (politely rate limited)."""
    url = usno_request_url(case)
    if url in cache:
        return cache[url]
    wait = USNO_MIN_INTERVAL_S - (time.monotonic() - last_request[0])
    if wait > 0:
        time.sleep(wait)
    request = urllib.request.Request(url, headers={"User-Agent": USNO_USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            body = json.load(response)
    except urllib.error.HTTPError as error:
        # The API fails on some dates (HTTP 500): remember it so that the request is not repeated.
        body = {"httpError": error.code}
    finally:
        last_request[0] = time.monotonic()
    cache[url] = body
    save_cache(cache_path, cache)
    return body


USNO_PHENOMENA = {
    "Eclipse Begins": "c1",
    "Totality Begins": "c2",
    "Annularity Begins": "c2",
    "Maximum Eclipse": "max",
    "Totality Ends": "c3",
    "Annularity Ends": "c3",
    "Eclipse Ends": "c4",
}


def usno_status(body: dict[str, Any]) -> str:
    """'ok', 'not visible' (the API says so) or the failure."""
    if "httpError" in body:
        return f"API error: HTTP {body['httpError']}"
    return "ok" if "local_data" in body.get("properties", {}) else "not visible: " + str(body.get("error"))


def parse_usno(case: Case, body: dict[str, Any]) -> dict[str, Any] | None:
    """Reduce a raw USNO response to the fixture fields; ``None`` when the eclipse is not visible there.

    USNO lists no contact below the horizon: it gives a "Sunrise" or "Sunset" row instead (to the minute, no altitude),
    kept in ``horizon``.
    """
    props = body.get("properties", {})
    if "local_data" not in props:
        return None
    base = datetime.date.fromisoformat(case.date)
    events: dict[str, Any] = {name: None for name in EVENTS}
    horizon: list[dict[str, Any]] = []
    for row in props["local_data"]:
        # The event is on the eclipse date or one of the following days (the day of the month tells which).
        days = (base + datetime.timedelta(days=k) for k in range(3))
        day = next(d for d in days if d.day == int(row["day"]))
        hours, minutes, *seconds = row["time"].split(":")
        midnight_ms = (day - datetime.date(1970, 1, 1)).days * MS_PER_DAY
        ut = midnight_ms + round((int(hours) * 3600 + int(minutes) * 60 + float(seconds[0] if seconds else 0)) * 1000)
        if row["phenomenon"] in ("Sunrise", "Sunset"):
            horizon.append({"phenomenon": row["phenomenon"], "ut": ut, "azimuth": float(row["azimuth"])})
            continue
        events[USNO_PHENOMENA[row["phenomenon"]]] = {
            "ut": ut,
            "altitude": float(row["altitude"]),
            "azimuth": float(row["azimuth"]),
        }
    return {
        "deltaT": float(props["delta_t"].rstrip("s")),
        "description": props["description"],
        "events": events,
        "horizon": horizon,
        "magnitude": float(props["magnitude"]),
        "obscuration": float(props["obscuration"].rstrip("%")) / 100,
    }


SCHEMA = {
    "units": {
        "ut": "epoch milliseconds on the UT1 axis (UT1 = TT - deltaT), rounded to 1 ms; the Unix epoch is "
        "1970-01-01T00:00:00 UT1",
        "altitude": "degrees, geometric (no refraction) apparent altitude of the Sun's centre",
        "azimuth": "degrees, from north through east",
        "deltaT": "seconds, TT - UT1, taken as constant during the eclipse",
        "lat/lon/elevation": "geodetic latitude and east longitude in degrees (WGS84), height above the ellipsoid in metres",
    },
    "case": {
        "id": "unique identifier",
        "date": "calendar date (TT) of the eclipse as in the NASA catalog; events may fall on the next UT date",
        "place/lat/lon/elevation/note": "observer and the aspect the case exercises",
        "visible": "false when the Moon never touches the Sun's disc for this observer",
        "kind": "'total', 'annular' or 'partial' as seen from the observer",
        "events": "c1 first contact (partial phase begins), c2 second contact (central phase begins), max (minimum "
        "Sun-Moon separation), c3 third contact (central phase ends), c4 fourth contact (partial phase ends); each is "
        "{ut, altitude, azimuth}, null when it does not exist (c2 and c3 for partial eclipses)",
        "magnitude": "fraction of the Sun's diameter covered at maximum, (rs + rm1 - sep) / (2 rs + rm1 - rm2), "
        "greater than 1 for central eclipses (the NASA local magnitude definition)",
        "obscuration": "fraction of the Sun's disc area covered at maximum, 1 for total eclipses",
        "minSeparationArcsec": "Sun-Moon centre separation at maximum",
    },
}


def utc_ms(event: dict[str, Any] | None) -> int | None:
    """Epoch milliseconds of an event or None."""
    return None if event is None else event["ut"]


def compare(reference: dict[str, Any], usno: dict[str, Any]) -> dict[str, Any]:
    """Differences reference minus USNO: seconds for times, degrees for angles, absolute for the rest."""
    times: dict[str, Any] = {}
    altitude: dict[str, Any] = {}
    azimuth: dict[str, Any] = {}
    for name in EVENTS:
        r, u = reference["events"][name], usno["events"][name]
        if r is None and u is None:
            continue
        if r is None or u is None:
            below = u is None and r["altitude"] < 0
            times[name] = (
                "not listed by USNO (Sun below the horizon)"
                if below
                else "missing in " + ("reference" if r is None else "USNO")
            )
            continue
        times[name] = round((r["ut"] - u["ut"]) / 1000, 2)
        altitude[name] = round(r["altitude"] - u["altitude"], 2)
        azimuth[name] = round((r["azimuth"] - u["azimuth"] + 180) % 360 - 180, 2)
    return {
        "timeSeconds": times,
        "altitudeDegrees": altitude,
        "azimuthDegrees": azimuth,
        "magnitude": round(reference["magnitude"] - usno["magnitude"], 4),
        "obscuration": round(reference["obscuration"] - usno["obscuration"], 4),
    }


def write_json(path: Path, header: dict[str, Any], key: str, content: list[Any]) -> None:
    """Writes a fixture: the header, then one compact line per case. Deterministic."""
    lines = ["    " + json.dumps(c, separators=(",", ":"), ensure_ascii=False) for c in content]
    head = json.dumps(header, indent=2, ensure_ascii=False)
    path.write_text(head[:-2] + f',\n  "{key}": [\n' + ",\n".join(lines) + "\n  ]\n}\n", encoding="utf-8")


def main() -> None:
    """Entry point."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("ephemeris", type=Path, help="path to de440.bsp")
    parser.add_argument("output", type=Path, help="output directory, normally tests/fixtures/eclipse")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    cache_path = args.output / "usno-raw.json"
    cache: dict[str, Any] = json.loads(cache_path.read_text())["responses"] if cache_path.exists() else {}
    eph = SpiceKernel(str(args.ephemeris))
    leaps = load.timescale()
    last_request = [0.0]

    reference_cases: list[dict[str, Any]] = []
    usno_cases: list[dict[str, Any]] = []
    for case in CASES:
        delta_t = round(delta_t_espenak(decimal_year(date_jd(case.date) + 0.5)), 3)
        info = case._asdict() | {"deltaT": delta_t}
        reference = DE440Reference(eph, leaps, delta_t).circumstances(case.date, case.lat, case.lon, case.elevation)
        reference_cases.append(info | reference)
        if int(case.date[:4]) > USNO_LAST_YEAR:
            continue
        url = usno_request_url(case)
        raw = fetch_usno(case, cache, cache_path, last_request)
        usno = parse_usno(case, raw)
        entry: dict[str, Any] = {"id": case.id, "request": url, "status": usno_status(raw), "usno": usno}
        if usno is not None:
            same_delta_t = DE440Reference(eph, leaps, usno["deltaT"]).circumstances(
                case.date, case.lat, case.lon, case.elevation
            )
            entry["referenceWithUsnoDeltaT"] = same_delta_t
            entry["difference"] = compare(same_delta_t, usno)
        usno_cases.append(entry)
        print(case.id, entry.get("difference", {}).get("timeSeconds"))

    common = {
        "schema": SCHEMA,
        "suggestedTolerances": {
            "timeSeconds": "3 up to 2100 (5 for c2/c3 within a few seconds of the central limit or of a shallow annularity), "
            "10 after 2100",
            "magnitude": 0.002,
            "obscuration": 0.003,
            "altitudeAzimuthDegrees": 0.1,
        },
        "warning": "Generated by scripts/fixtures/generate_eclipse_fixtures.py; do not edit by hand.",
    }
    write_json(
        args.output / "reference-de440.json",
        {
            "description": "Independent local circumstances of solar eclipses: topocentric Sun-Moon geometry from "
            "Skyfield %s and JPL DE440, NASA lunar radii k1 = 0.272488 (penumbra, C1, C4, magnitude) and "
            "k2 = 0.272281 (umbra, C2, C3), Moon centre of mass, Sun radius 959.63 arcsec at 1 AU, Earth radius "
            "6378.14 km for the Moon radius, no refraction, WGS84. deltaT is the Espenak-Meeus polynomial of "
            "src/engine/deltaT.ts at the eclipse date (pass it to the engine). Expected agreement with an engine "
            "built on the NASA Besselian elements: about 1-3 s for the years up to 2100, larger after 2100 "
            "(different lunar tidal acceleration)." % skyfield.__version__,
            **common,
        },
        "cases",
        reference_cases,
    )
    write_json(
        args.output / "usno.json",
        {
            "description": "US Naval Observatory eclipse API results (UT, local circumstances) for the cases up to "
            "2026, with the reference of reference-de440.json recomputed with the Delta T that USNO reports "
            "('referenceWithUsnoDeltaT') and the differences reference minus USNO. USNO values have a resolution "
            "of 0.1 s, 0.1 degree and 0.001 in magnitude, and its Sun altitude may include refraction.",
            **common,
        },
        "cases",
        usno_cases,
    )


if __name__ == "__main__":
    main()
