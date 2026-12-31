# Ride Lab

Cycling productivity tools for the web. Fuel Lab turns an entered or estimated ride duration into live fuel and fluid targets, a custom pack and a prep checklist. It uses Open-Meteo for an optional ride forecast and saves one plan alongside the current draft in the browser.

## Run it locally

Use Node.js 22.12 or newer.

```sh
npm ci
npx playwright install chromium
npm run dev
```

Open the local address printed by Vite. To verify the project, run `npm run check`. It checks TypeScript, runs calculator and ride validation tests, builds `dist/`, and exercises the production build in Chromium. The phone smoke test goes from entering a ride to building a pack against live targets, reviewing the checklist and reusing the saved kit. The feature scenarios cover the time estimate, weather recovery, recipe options, spares and browser storage. All browser tests use synthetic rides and mocked weather.

## Where to make changes

| Area | Files |
| --- | --- |
| Tool navigation and layout | `site/App.tsx`, `site/styles.css` |
| Ride planner and saved plans | `site/RidePlanner.tsx`, `site/ride-draft.ts`, `site/PackBuilder.tsx`, `site/PackingOptions.tsx`, `site/PackingResults.tsx` |
| Recipe bench | `site/RecipeBench.tsx` |
| Recipe and packing calculations | `site/mix.ts`, `site/guide-model.ts`, `site/ride-packing.ts` |
| Forecast lookup and manual fallback | `site/WeatherFields.tsx`, `site/forecast.ts`, `site/useWeather.ts` |

Start each task in a fresh worktree on a short-lived branch from local `main`. Follow [AGENTS.md](AGENTS.md) for local review, merge, cleanup, and test-first guidance.

## Change a recipe or intake rule

Start with the [recipe and intake rules](docs/fuel-lab-recipe-rules.md). They cover hourly targets, ingredient and blend arithmetic, kitchen procedures, outputs and worked cases. Use the existing evidence for changes it already supports. For a new or changed label, update the exact record in `site/ingredient-catalogue.ts` with its source, basis and date. Follow the reference’s change checklist to update the relevant fixture and verify the recipe or ride result.

## Publish through ChatGPT Sites

On pull requests targeting `main` and pushes to `main`, GitHub Actions stages and builds the app with `stage:sites`, then uses `stage:ci -- <built-directory> --after-build` to copy the full `test/` tree. Playwright serves that exact build from `dist/` on the runner. Keep generated `dist/` files out of Git and Git LFS. For local CI staging, `npm run stage:ci -- <new-directory>` copies the same app files and the full test tree.

Publishing Fuel Lab to ChatGPT Sites is manual. When the owner requests a release, resolve GitHub's `main` tip to its full commit SHA and confirm a successful **Ride Lab CI** run triggered by a push to `main` for that exact SHA. Open the run's `actions/setup-node` log and record the full Node.js version under **Environment details**.

Open a clean checkout at the verified SHA and select that exact Node.js version. Confirm it with `node --version`, then prepare the deployable source in a new directory. Review the shared app allowlist when adding public source files or assets.

```sh
ride_lab_release="$(mktemp -d)"
npm run stage:sites -- "$ride_lab_release/source"
```

From the staged directory, run `npm ci`, `npm run typecheck`, and `npm run build`. Review the staged app files and rebuilt `dist/` before sending them to Sites. The source staging contains only the allowlisted app files, including the lockfile.

For a first release, use the ChatGPT Sites workflow from the staged source and set its hosting manifest to the returned project ID and static directory `dist`. For later releases, open the existing Site's dedicated source checkout with the Sites workflow. Apply the reviewed public files there, delete any obsolete public files deliberately, and preserve its hosting manifest and project ID. Sites can commit and sync its dedicated source repository during publication. Your local `main` has its own commit workflow.

When the owner asks to publish, use public access and verify the released link in a signed-out browser. Check the planner and recipe bench at phone width. Browser storage is specific to the site's origin, so a save made on one address or device is available on that address in the same browser.
