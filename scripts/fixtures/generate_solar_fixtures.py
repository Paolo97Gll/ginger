"""Generate the regression fixtures of the Ginger solar engine with independent astronomy libraries.

Skyfield (JPL DE440 ephemeris) is the primary reference, Astral is a second opinion for events at mid latitudes.
Time zone data (local day boundaries, UTC offsets) come from the Python ``zoneinfo`` database.

All times are epoch milliseconds on the UT1 axis (the engine treats its input as UT1, UTC differs by less than
0.9 s today). References are computed at sea level, without refraction and without horizon dip.

Usage, from the repository root::

    python scripts/fixtures/generate_solar_fixtures.py EPHEMERIS_BSP OUTPUT_DIR

The ephemeris file (de440.bsp) is downloaded by hand into its own directory, never inside the repository.
"""

import argparse
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, NamedTuple
from zoneinfo import ZoneInfo

import astral
import numpy as np
import skyfield
import tzdata
from astral import Observer
from astral.sun import azimuth as astral_azimuth
from astral.sun import dawn, dusk
from astral.sun import elevation as astral_elevation
from astral.sun import noon as astral_noon
from astral.sun import sunrise, sunset
from skyfield import almanac
from skyfield.api import load, wgs84
from skyfield.jpllib import SpiceKernel

UNIX_EPOCH_JD = 2440587.5
MS_PER_DAY = 86_400_000

# Elevation thresholds of the Sun's centre, in degrees. The horizon is the NOAA/USNO standard value.
THRESHOLDS = {
    "horizon": -0.833,
    "golden": 6.0,
    "blue": -8.0,
    "goldenBlue": -4.0,
    "civil": -6.0,
    "nautical": -12.0,
    "astronomical": -18.0,
}
# Hours after the start of the local date of the Sun position samples.
SAMPLE_HOURS = (1.3, 6.2, 11.7, 15.9, 20.9)
# Half-day search step of skyfield is too coarse next to the poles: use about 29 minutes.
SEARCH_STEP_DAYS = 0.02
# A solar day anchored to a local date extends at most 12 h beyond the local date on each side.
WINDOW_MARGIN_MS = 14 * 3_600_000
ASTRAL_MAX_LATITUDE = 60.0


class Place(NamedTuple):
    """A fixture place: identifier, latitude, longitude, elevation in metres and IANA zone."""

    name: str
    latitude: float
    longitude: float
    elevation: int
    zone: str


PLACES = [
    Place("London", 51.5074, -0.1278, 11, "Europe/London"),
    Place("Varese", 45.8206, 8.8251, 382, "Europe/Rome"),
    Place("Rome", 41.9028, 12.4964, 21, "Europe/Rome"),
    Place("Madrid", 40.4168, -3.7038, 667, "Europe/Madrid"),
    Place("Moscow", 55.7558, 37.6173, 156, "Europe/Moscow"),
    Place("Helsinki", 60.1699, 24.9384, 10, "Europe/Helsinki"),
    Place("Oslo", 59.9139, 10.7522, 23, "Europe/Oslo"),
    Place("Reykjavik", 64.1466, -21.9426, 14, "Atlantic/Reykjavik"),
    Place("Fairbanks", 64.8378, -147.7164, 136, "America/Anchorage"),
    Place("Murmansk", 68.9585, 33.0827, 50, "Europe/Moscow"),
    Place("Tromso", 69.6492, 18.9553, 10, "Europe/Oslo"),
    Place("Norilsk", 69.3558, 88.1893, 50, "Asia/Krasnoyarsk"),
    Place("Utqiagvik", 71.2906, -156.7886, 12, "America/Anchorage"),
    Place("Resolute", 74.6973, -94.8297, 67, "America/Resolute"),
    Place("Longyearbyen", 78.2232, 15.6267, 10, "Arctic/Longyearbyen"),
    Place("NyAlesund", 78.9236, 11.9312, 8, "Arctic/Longyearbyen"),
    Place("Alert", 82.5018, -62.3481, 30, "America/Iqaluit"),
    Place("Pole89.9N", 89.9, 20.0, 0, "UTC"),
    Place("NorthPole", 90.0, 0.0, 0, "UTC"),
    Place("ArcticCircle", 66.5636, 0.0, 0, "UTC"),
    Place("AntarcticCircle", -66.5636, 0.0, 0, "UTC"),
    Place("Pole89.9S", -89.9, -120.0, 0, "UTC"),
    Place("SouthPole", -90.0, 0.0, 2835, "UTC"),
    Place("McMurdo", -77.846, 166.676, 24, "Antarctica/McMurdo"),
    Place("Vostok", -78.4645, 106.8372, 3488, "Antarctica/Vostok"),
    Place("Troll", -72.0114, 2.535, 1270, "Antarctica/Troll"),
    Place("Ushuaia", -54.8019, -68.303, 10, "America/Argentina/Ushuaia"),
    Place("PuntaArenas", -53.1638, -70.9171, 34, "America/Punta_Arenas"),
    Place("Hobart", -42.8821, 147.3272, 51, "Australia/Hobart"),
    Place("Chatham", -43.9535, -176.5597, 30, "Pacific/Chatham"),
    Place("Auckland", -36.8485, 174.7633, 20, "Pacific/Auckland"),
    Place("Sydney", -33.8688, 151.2093, 58, "Australia/Sydney"),
    Place("CapeTown", -33.9249, 18.4241, 25, "Africa/Johannesburg"),
    Place("Santiago", -33.4489, -70.6693, 520, "America/Santiago"),
    Place("BuenosAires", -34.6037, -58.3816, 25, "America/Argentina/Buenos_Aires"),
    Place("LordHowe", -31.5553, 159.0856, 5, "Australia/Lord_Howe"),
    Place("SaoPaulo", -23.5505, -46.6333, 760, "America/Sao_Paulo"),
    Place("TropicCapricorn", -23.4366, 0.0, 0, "UTC"),
    Place("TropicCancer", 23.4366, 0.0, 0, "UTC"),
    Place("Nukualofa", -21.1394, -175.2018, 5, "Pacific/Tongatapu"),
    Place("Suva", -18.1416, 178.4419, 6, "Pacific/Fiji"),
    Place("Apia", -13.8333, -171.7667, 2, "Pacific/Apia"),
    Place("LaPaz", -16.4897, -68.1193, 3640, "America/La_Paz"),
    Place("Jakarta", -6.2088, 106.8456, 8, "Asia/Jakarta"),
    Place("Manaus", -3.119, -60.0217, 92, "America/Manaus"),
    Place("Nairobi", -1.2864, 36.8172, 1661, "Africa/Nairobi"),
    Place("Quito", -0.1807, -78.4678, 2850, "America/Guayaquil"),
    Place("Equator0", 0.0, 0.0, 0, "UTC"),
    Place("Date180", 0.0, 180.0, 0, "Etc/GMT-12"),
    Place("Singapore", 1.3521, 103.8198, 15, "Asia/Singapore"),
    Place("Kiritimati", 1.8721, -157.4278, 2, "Pacific/Kiritimati"),
    Place("Lagos", 6.5244, 3.3792, 41, "Africa/Lagos"),
    Place("Mumbai", 19.076, 72.8777, 14, "Asia/Kolkata"),
    Place("Honolulu", 21.3069, -157.8583, 6, "Pacific/Honolulu"),
    Place("MexicoCity", 19.4326, -99.1332, 2240, "America/Mexico_City"),
    Place("Dubai", 25.2048, 55.2708, 10, "Asia/Dubai"),
    Place("Kathmandu", 27.7172, 85.324, 1400, "Asia/Kathmandu"),
    Place("Lhasa", 29.65, 91.1, 3650, "Asia/Shanghai"),
    Place("Kashgar", 39.4704, 75.9898, 1290, "Asia/Urumqi"),
    Place("Tokyo", 35.6762, 139.6503, 40, "Asia/Tokyo"),
    Place("NewYork", 40.7128, -74.006, 10, "America/New_York"),
    Place("LosAngeles", 34.0522, -118.2437, 71, "America/Los_Angeles"),
    Place("Anchorage", 61.2181, -149.9003, 31, "America/Anchorage"),
    Place("Nome", 64.5011, -165.4064, 5, "America/Nome"),
    Place("Anadyr", 64.7333, 177.5167, 30, "Asia/Anadyr"),
    Place("Nuuk", 64.1814, -51.6941, 20, "America/Nuuk"),
]

BASE_DATES = [
    date(2026, 1, 10),
    date(2026, 3, 20),
    date(2026, 5, 1),
    date(2026, 6, 21),
    date(2026, 9, 22),
    date(2026, 11, 15),
    date(2026, 12, 21),
]
# Around the onset and the end of the polar day and the polar night (about 67-79 degrees).
POLAR_DATES = [
    date(2026, 1, 14),
    date(2026, 2, 10),
    date(2026, 4, 12),
    date(2026, 4, 25),
    date(2026, 5, 17),
    date(2026, 7, 22),
    date(2026, 8, 10),
    date(2026, 8, 25),
    date(2026, 10, 20),
    date(2026, 11, 26),
]
# Leap day, a non leap century day, and ΔT-sensitive far years.
EXTRA_DATES = [
    date(2024, 2, 29),
    date(1950, 6, 21),
    date(2000, 12, 21),
    date(2100, 3, 1),
    date(2100, 6, 21),
    date(2200, 12, 21),
]
EXTRA_DATE_PLACES = {
    "London",
    "Varese",
    "Tromso",
    "Sydney",
    "Ushuaia",
    "Quito",
    "Singapore",
    "Honolulu",
    "McMurdo",
    "Longyearbyen",
    "Kathmandu",
    "NewYork",
    "Equator0",
    "Auckland",
}
DST_DATES = {
    "Europe/Rome": [date(2026, 3, 29), date(2026, 10, 25)],
    "Europe/London": [date(2026, 3, 29), date(2026, 10, 25)],
    "America/New_York": [date(2026, 3, 8), date(2026, 11, 1)],
    "Australia/Sydney": [date(2026, 4, 5), date(2026, 10, 4)],
    "Australia/Lord_Howe": [date(2026, 4, 5), date(2026, 10, 4)],
    "America/Santiago": [date(2026, 4, 4), date(2026, 9, 6)],
    "Pacific/Apia": [date(2011, 12, 29), date(2011, 12, 31)],
    "Pacific/Auckland": [date(2026, 4, 5), date(2026, 9, 27)],
}
SEASON_YEARS = range(2000, 2031)

# Zones and instants of the time zone fixture; dates are the days around clock changes and other oddities.
TIME_ZONE_DATES = {
    "Europe/Rome": [date(2026, 3, 28), date(2026, 3, 29), date(2026, 10, 25)],
    "America/New_York": [date(2026, 3, 8), date(2026, 11, 1)],
    "Australia/Sydney": [date(2026, 4, 5), date(2026, 10, 4)],
    "Australia/Lord_Howe": [date(2026, 4, 5), date(2026, 10, 4), date(2026, 6, 21)],
    "Pacific/Apia": [date(2011, 12, 29), date(2011, 12, 30), date(2011, 12, 31)],
    "Pacific/Kiritimati": [date(2026, 6, 21), date(1994, 12, 30), date(1994, 12, 31)],
    "Asia/Kathmandu": [date(2026, 6, 21), date(1986, 1, 1)],
    "Asia/Kolkata": [date(2026, 6, 21)],
    "Pacific/Chatham": [date(2026, 4, 5), date(2026, 9, 27)],
    "America/Santiago": [date(2026, 4, 4), date(2026, 9, 6)],
    "Antarctica/Troll": [date(2026, 3, 29), date(2026, 10, 25)],
    "Pacific/Tongatapu": [date(2026, 6, 21)],
    "Asia/Anadyr": [date(2026, 6, 21)],
    "America/Anchorage": [date(2026, 3, 8), date(2026, 11, 1)],
    "Africa/Casablanca": [date(2026, 3, 15), date(2026, 2, 15)],
    "Europe/Dublin": [date(2026, 3, 29), date(2026, 10, 25)],
    "Pacific/Fiji": [date(2026, 6, 21)],
    "UTC": [date(2026, 6, 21)],
}


def to_ms(jd: np.ndarray) -> list[int]:
    """Convert Julian dates on the UT1 axis to epoch milliseconds.

    Parameters
    ----------
    jd
        Julian dates.
    """
    return [int(round(x)) for x in (np.atleast_1d(jd) - UNIX_EPOCH_JD) * MS_PER_DAY]


def from_ms(ms: int) -> float:
    """Convert epoch milliseconds to a Julian date.

    Parameters
    ----------
    ms
        Epoch milliseconds.
    """
    return ms / MS_PER_DAY + UNIX_EPOCH_JD


def local_midnight_ms(day: date, zone: ZoneInfo) -> int:
    """First instant of a local date, as the engine defines it (a missing local midnight is shifted forward).

    Parameters
    ----------
    day
        Local date.
    zone
        Time zone of the date.
    """
    naive = datetime(day.year, day.month, day.day)
    first = naive.replace(tzinfo=zone, fold=0)
    # A non existing local time round-trips to a different wall clock: move to the first valid instant.
    utc = first.astimezone(timezone.utc)
    if utc.astimezone(zone).replace(tzinfo=None) != naive:
        # Gap: the zone jumped forward, the first valid instant is the transition itself.
        offset_before = naive.replace(tzinfo=zone, fold=0).utcoffset()
        utc = (naive - offset_before).replace(tzinfo=timezone.utc)
    return int(utc.timestamp() * 1000)


def day_bounds(day: date, zone: ZoneInfo) -> tuple[int, int]:
    """Start of a local date and start of the next one, in epoch milliseconds.

    Parameters
    ----------
    day
        Local date.
    zone
        Time zone of the date.
    """
    return local_midnight_ms(day, zone), local_midnight_ms(day + timedelta(days=1), zone)


def places_dates(place: Place) -> list[date]:
    """Dates of the fixture for a place.

    Parameters
    ----------
    place
        Fixture place.
    """
    dates = list(BASE_DATES)
    if abs(place.latitude) > 60:
        dates += POLAR_DATES
    if place.name in EXTRA_DATE_PLACES:
        dates += EXTRA_DATES
    dates += DST_DATES.get(place.zone, [])
    return sorted(set(dates))


def crossings(eph: SpiceKernel, ts: Any, topos: Any, start_ms: int, end_ms: int) -> dict[str, list[list[int]]]:
    """Rising and falling instants of every threshold between two instants.

    Parameters
    ----------
    eph
        Planetary ephemeris.
    ts
        Skyfield timescale.
    topos
        Observer position.
    start_ms, end_ms
        Search window, epoch milliseconds.
    """
    sun = eph["sun"]
    t0, t1 = ts.ut1_jd(from_ms(start_ms)), ts.ut1_jd(from_ms(end_ms))
    result = {}
    for name, horizon in THRESHOLDS.items():
        f = almanac.risings_and_settings(eph, sun, topos, horizon_degrees=horizon)
        f.step_days = SEARCH_STEP_DAYS
        t, y = almanac.find_discrete(t0, t1, f)
        ut1 = np.asarray(t.ut1)
        result[name] = [to_ms(ut1[y == 1]), to_ms(ut1[y == 0])]
    return result


def transits(eph: SpiceKernel, ts: Any, topos: Any, start_ms: int, end_ms: int) -> dict[str, list[int]]:
    """Solar transits (noon) and anti-transits (midnight) between two instants; empty at the poles.

    Parameters
    ----------
    eph
        Planetary ephemeris.
    ts
        Skyfield timescale.
    topos
        Observer position.
    start_ms, end_ms
        Search window, epoch milliseconds.
    """
    if abs(topos.latitude.degrees) > 89.99:
        return {"noon": [], "midnight": []}
    f = almanac.meridian_transits(eph, eph["sun"], topos)
    t0, t1 = ts.ut1_jd(from_ms(start_ms)), ts.ut1_jd(from_ms(end_ms))
    t, y = almanac.find_discrete(t0, t1, f)
    ut1 = np.asarray(t.ut1)
    return {"noon": to_ms(ut1[y == 1]), "midnight": to_ms(ut1[y == 0])}


def finite(value: float, digits: int) -> float | None:
    """Round a value, mapping NaN (undefined azimuth at the poles) to None.

    Parameters
    ----------
    value
        Value to round.
    digits
        Decimal digits kept.
    """
    return round(float(value), digits) if np.isfinite(value) else None


def positions(eph: SpiceKernel, ts: Any, topos: Any, instants: list[int]) -> list[list[Any]]:
    """Sun position samples: time, geometric elevation, apparent elevation, azimuth, declination, right ascension.

    Parameters
    ----------
    eph
        Planetary ephemeris.
    ts
        Skyfield timescale.
    topos
        Observer position.
    instants
        Sample times, epoch milliseconds.
    """
    t = ts.ut1_jd(np.array([from_ms(ms) for ms in instants]))
    apparent = (eph["earth"] + topos).at(t).observe(eph["sun"]).apparent()
    alt, az, _ = apparent.altaz()
    alt_refracted, _, _ = apparent.altaz(temperature_C=10.0, pressure_mbar=1010.0)
    ra, dec, _ = apparent.radec(epoch="date")
    return [
        [ms, finite(a, 5), finite(r, 5), finite(z, 5), finite(d, 5), finite(h * 15, 5)]
        for ms, a, r, z, d, h in zip(instants, alt.degrees, alt_refracted.degrees, az.degrees, dec.degrees, ra.hours)
    ]


def astral_second_opinion(place: Place, day: date, zone: ZoneInfo, instants: list[int]) -> dict[str, Any] | None:
    """Astral events (UTC milliseconds or None) and position samples, at mid latitudes only.

    Parameters
    ----------
    place
        Fixture place.
    day
        Local date.
    zone
        Time zone of the place.
    instants
        Position sample times, epoch milliseconds.
    """
    if abs(place.latitude) > ASTRAL_MAX_LATITUDE:
        return None
    observer = Observer(latitude=place.latitude, longitude=place.longitude, elevation=0)
    events = {
        "sunrise": lambda: sunrise(observer, day, tzinfo=zone),
        "sunset": lambda: sunset(observer, day, tzinfo=zone),
        "noon": lambda: astral_noon(observer, day, tzinfo=zone),
        "civilDawn": lambda: dawn(observer, day, depression=6, tzinfo=zone),
        "civilDusk": lambda: dusk(observer, day, depression=6, tzinfo=zone),
        "nauticalDawn": lambda: dawn(observer, day, depression=12, tzinfo=zone),
        "nauticalDusk": lambda: dusk(observer, day, depression=12, tzinfo=zone),
    }
    result: dict[str, Any] = {}
    for name, compute in events.items():
        try:
            result[name] = int(round(compute().timestamp() * 1000))
        except ValueError:
            result[name] = None
    samples = []
    for ms in instants:
        moment = datetime.fromtimestamp(ms / 1000, tz=timezone.utc)
        samples.append([ms, round(astral_elevation(observer, moment), 5), round(astral_azimuth(observer, moment), 5)])
    result["positions"] = samples
    return result


def build_cases(eph: SpiceKernel, ts: Any) -> dict[str, Any]:
    """Reference events and positions for every place and date.

    Parameters
    ----------
    eph
        Planetary ephemeris.
    ts
        Skyfield timescale.
    """
    cases = []
    for index, place in enumerate(PLACES):
        zone = ZoneInfo(place.zone)
        topos = wgs84.latlon(place.latitude, place.longitude, elevation_m=0)
        for day in places_dates(place):
            start, end = day_bounds(day, zone)
            lo, hi = min(start, end) - WINDOW_MARGIN_MS, max(start, end) + WINDOW_MARGIN_MS
            instants = [start + int(h * 3_600_000) for h in SAMPLE_HOURS]
            case = {
                "place": index,
                "date": day.isoformat(),
                "start": start,
                "end": end,
                "crossings": crossings(eph, ts, topos, lo, hi),
                "transits": transits(eph, ts, topos, lo, hi),
                "positions": positions(eph, ts, topos, instants),
            }
            second = astral_second_opinion(place, day, zone, instants)
            if second is not None:
                case["astral"] = second
            cases.append(case)
    return {
        "meta": {
            "description": "Reference sun events and positions for the Ginger solar engine",
            "timeAxis": "epoch milliseconds, UT1 axis (UT1 and UTC differ by less than 0.9 s today)",
            "libraries": {
                "skyfield": skyfield.__version__,
                "astral": astral.__version__,
                "numpy": np.__version__,
                "tzdata": tzdata.IANA_VERSION,
            },
            "ephemeris": "JPL DE440",
            "definitions": {
                "thresholds": THRESHOLDS,
                "thresholdsNote": "elevation of the centre of the Sun in degrees, topocentric, no refraction, no dip",
                "referenceElevation": "sea level, whatever the place elevation",
                "crossings": "[rising, falling] instants of each threshold between 14 h before the start and 14 h "
                "after the end of the local date",
                "transits": "solar transit (noon) and anti-transit (midnight) in the same window",
                "positions": "[time, elevation, apparent elevation (10 C, 1010 mbar), azimuth from north, "
                "declination, right ascension in degrees of the equator and equinox of date]",
                "positionSampleHours": list(SAMPLE_HOURS),
                "astral": "dawn/dusk with depression 6 and 12, sunrise, sunset, noon for the local date, sea level; "
                "positions are astral's refraction corrected elevation and azimuth",
                "searchStepDays": SEARCH_STEP_DAYS,
            },
        },
        "places": [
            {"name": p.name, "lat": p.latitude, "lon": p.longitude, "elevation": p.elevation, "zone": p.zone}
            for p in PLACES
        ],
        "cases": cases,
    }


def build_seasons(eph: SpiceKernel, ts: Any) -> dict[str, Any]:
    """Equinoxes and solstices (March, June, September, December) from the ecliptic longitude of the Sun.

    Parameters
    ----------
    eph
        Planetary ephemeris.
    ts
        Skyfield timescale.
    """
    f = almanac.seasons(eph)
    years = {}
    for year in SEASON_YEARS:
        t0, t1 = ts.ut1_jd(from_ms(int(datetime(year, 1, 1, tzinfo=timezone.utc).timestamp() * 1000))), ts.ut1_jd(
            from_ms(int(datetime(year + 1, 1, 1, tzinfo=timezone.utc).timestamp() * 1000))
        )
        t, _ = almanac.find_discrete(t0, t1, f)
        years[str(year)] = to_ms(np.asarray(t.ut1))
    return {
        "meta": {
            "description": "Equinoxes and solstices: March equinox, June solstice, September equinox, December solstice",
            "timeAxis": "epoch milliseconds, UT1 axis",
            "libraries": {"skyfield": skyfield.__version__},
            "ephemeris": "JPL DE440",
        },
        "years": years,
    }


def build_time_zones() -> dict[str, Any]:
    """Local day boundaries and UTC offsets from the zoneinfo database."""
    cases = []
    for name, days in TIME_ZONE_DATES.items():
        zone = ZoneInfo(name)
        for day in days:
            start, end = day_bounds(day, zone)
            probes = [start - 3_600_000, start, (start + end) // 2, end - 1, end + 3_600_000]
            offsets = [int(datetime.fromtimestamp(ms / 1000, tz=zone).utcoffset().total_seconds()) for ms in probes]
            cases.append(
                {
                    "zone": name,
                    "date": day.isoformat(),
                    "start": start,
                    "end": end,
                    "probes": probes,
                    "offsets": offsets,
                }
            )
    return {
        "meta": {
            "description": "Start and end of local dates and UTC offsets (seconds) at probe instants",
            "libraries": {"tzdata": tzdata.IANA_VERSION},
        },
        "cases": cases,
    }


def write_json(path: Path, data: dict[str, Any]) -> None:
    """Write compact, deterministic JSON.

    Parameters
    ----------
    path
        Output file.
    data
        JSON-serialisable content.
    """
    path.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")


def main() -> None:
    """Entry point."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("ephemeris", type=Path, help="path to de440.bsp")
    parser.add_argument("output", type=Path, help="output directory, normally tests/fixtures/solar")
    args = parser.parse_args()

    ts = load.timescale()
    eph = SpiceKernel(str(args.ephemeris))
    args.output.mkdir(parents=True, exist_ok=True)
    write_json(args.output / "reference.json", build_cases(eph, ts))
    write_json(args.output / "seasons.json", build_seasons(eph, ts))
    write_json(args.output / "timezones.json", build_time_zones())


if __name__ == "__main__":
    main()
