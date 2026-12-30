# X8 Range Lab

Estimates range and endurance for a modified Skywalker X8 in steady level flight.

## Run

    docker compose up --build

Then open http://localhost:3000. Without Docker (Node 24 and pnpm 11): `pnpm install`, then `pnpm dev`.

## Model

All physics is in `lib/model.ts`; every constant is tagged [WT], [FT] or [EST].

- [WT] Wind-tunnel lift, drag and trim: Gryte et al. 2018, https://github.com/krisgry/x8
- [FT] Flight-test drag, propeller and motor data: Low-Hansen et al. 2025, https://doi.org/10.1007/s13272-025-00816-3
- [EST] Engineering estimates: battery energy density, alternative motors, other propeller sizes, all airframe modifications

The two drag datasets differ by nearly a factor of two. The app shows both. To calibrate, fly a steady
two-way run, log battery power and airspeed, then adjust External drag until the power matches.

Not modelled: turns, gusts, structure, flutter, battery bay volume. The app stores no files and uses no database.

## Test

`pnpm test` checks the model against the published motor trace and trim angle. The Docker build runs it too.

## Hosting

Every push to `main` runs the tests, checks that the Docker image builds and serves, and publishes a static
copy to GitHub Pages (`.github/workflows/pages.yml`). Set Settings > Pages > Source to "GitHub Actions" once.
