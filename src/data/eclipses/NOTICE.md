# Eclipse data notice

`eclipses.json` (and the Besselian elements decoded by `index.ts`) is NOT covered by the MIT license of this repository. It is data published by NASA's Goddard Space Flight Center, redistributed here under the permission stated by the source.

> Eclipse Predictions by Fred Espenak (NASA's GSFC)

- Content: Besselian elements, Delta T used by the catalog, Saros number, type, gamma and magnitude of the solar eclipses from 2000 to 2200 (463 eclipses), extracted unchanged (same values, full source precision) from the NASA bulk catalog.
- Source: <https://eclipse.gsfc.nasa.gov/eclipse_besselian_from_mysqldump2.csv> (described at <https://eclipse.gsfc.nasa.gov/SEcat5/beselm.html>).
- The elements were provided by Jean Meeus. Reference: Espenak, F. and Meeus, J., _Five Millennium Canon of Solar Eclipses: -1999 to +3000_, NASA/TP-2006-214141 (2006).
- Permission wording on the NASA eclipse pages: "Permission is freely granted to reproduce this data when accompanied by an acknowledgment: "Eclipse Predictions by Fred Espenak (NASA's GSFC)"". General NASA terms: <https://eclipse.gsfc.nasa.gov/SEpubs/copyright.html>.
- Fred Espenak assumes full responsibility for the accuracy of the eclipse calculations; this project does not.
- Regenerate with `node scripts/data/build-eclipses.mjs <cache-dir>`.

Anyone redistributing this file or an app that bundles it must keep this acknowledgement.
