# Solar engine fixtures

`generate_solar_fixtures.py` writes the regression fixtures used by `tests/engine` into `tests/fixtures/solar/`:

- `reference.json`: sunrise, sunset, twilight, golden hour (-4 to +6 degrees) and blue hour (-8 to -4 degrees) crossings, transits and Sun positions for about 70
  places and many dates, computed with [Skyfield](https://rhodesmaker.github.io/python-skyfield/) and the JPL DE440
  ephemeris (primary reference), plus [Astral](https://astral.readthedocs.io/) as a second opinion at mid latitudes.
- `seasons.json`: equinoxes and solstices 2000-2030.
- `timezones.json`: local day boundaries and UTC offsets from the Python `zoneinfo` database.

The files are deterministic (no timestamps) and are excluded from Prettier (compact JSON).

## Regenerate

```sh
uv venv /path/outside/repo/venv
uv pip install --python /path/outside/repo/venv/bin/python -r scripts/fixtures/requirements.txt
# JPL DE440 (about 115 MB): download it into its own empty directory outside the repository
curl -o /path/to/ephemeris-dir/de440.bsp https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440.bsp
/path/outside/repo/venv/bin/python -I scripts/fixtures/generate_solar_fixtures.py /path/to/ephemeris-dir/de440.bsp tests/fixtures/solar
```

Run it from the repository root. DE440 (not the small DE440s) is needed because the fixtures include 2200.

## Eclipse fixtures

`generate_eclipse_fixtures.py` writes `tests/fixtures/eclipse/` (about 40 eclipse and observer cases: total, annular, hybrid and partial,
both hemispheres, polar, antimeridian, elevations up to 2800 m, Sun below the horizon at some contacts, years 2000-2200):

- `reference-de440.json`: the reference for the eclipse engine. Local circumstances computed independently with Skyfield and DE440: apparent
  topocentric Sun and Moon, NASA lunar radii (k1 = 0.272488 for C1, C4 and the magnitude, k2 = 0.272281 for C2 and C3, Moon centre of mass),
  Sun radius 959.63 arcsec, no refraction, WGS84. Delta T is the Espenak-Meeus polynomial of `src/engine/deltaT.ts` (the `deltaT` field of each case:
  pass it to the engine), not the value assumed by the NASA catalog.
- `usno.json`: the same cases up to 2026 as returned by the US Naval Observatory API
  (<https://aa.usno.navy.mil/api/eclipses/solar/date>), with the DE440 reference recomputed with USNO's own Delta T and the differences. The API
  rejects later dates with HTTP 500 (checked in December 2026). It omits the contacts below the horizon and lists a "Sunrise" or "Sunset" row
  instead (`horizon`, to the minute).
- `usno-raw.json`: the raw API responses keyed by request URL (the generator only requests what is missing, one request per 1.5 s).

Every file starts with a header (`description`, `schema`, `suggestedTolerances`) followed by `cases`, one case per line. Times are epoch
milliseconds on the UT1 axis; each event (`c1`, `c2`, `max`, `c3`, `c4`) is `{ut, altitude, azimuth}` or `null`; see `schema` for the other fields.
Measured agreement (reference minus USNO, 24 cases): C1 -0.7 s on average (range -1.1 to -0.5), maximum +1.0 s (0.9 to 1.1), C4 +0.7 s (0.4 to 0.9),
C2 and C3 within about 1.5 s except at the limits (Singapore -4.1/+3.7 s, a shallow annularity; 2026 limit case +3.0/-2.5 s), magnitude within 0.0005,
obscuration within 0.001, Sun altitude and azimuth within 0.06 degrees. The remaining systematic differences are lunar and solar radius conventions
and USNO's definition of maximum.

```sh
/path/outside/repo/venv/bin/python -I scripts/fixtures/generate_eclipse_fixtures.py /path/to/ephemeris-dir/de440.bsp tests/fixtures/eclipse
```

Same virtual environment and DE440 file as above; the output is deterministic and the network is only used for requests missing from `usno-raw.json`.

## VSOP87 terms

`generate_vsop87_terms.py` regenerates `src/engine/vsop87Earth.ts` from `VSOP87D.ear`
(<https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.ear>, downloaded into its own directory); run Prettier on the
result.

## Formatting

```sh
black -l 120 scripts/fixtures && isort --profile black -l 120 scripts/fixtures
```

Development tools are listed in `requirements-dev.txt`.
