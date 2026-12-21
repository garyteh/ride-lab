# Ride Lab

Cycling productivity tools for the web. Fuel Lab estimates moving time from FTP and helps riders plan what to pack and mix. It uses Open-Meteo for the ride forecast once location is available and saves one plan in the browser. Manual time and weather entry remain available.

## Run it locally

Use Node.js 22.12 or newer.

```sh
npm ci
npx playwright install chromium
npm run dev
```

Open the local address printed by Vite. To verify the project, run `npm run check`. It checks TypeScript, runs calculator and ride validation tests, builds `dist/`, and exercises the production build in Chromium. The phone smoke test takes a visitor through reopening a saved ride, choosing weather, editing a recipe, and saving. The feature scenarios also cover manual planning, refills, snacks, recipe options, weather recovery, and browser storage. All browser tests use synthetic rides and mocked weather.

## Where to make changes

| Area | Files |
| --- | --- |
| Tool navigation and layout | `site/App.tsx`, `site/styles.css` |
| Ride planner and saved plans | `site/RidePlanner.tsx`, `site/ride-draft.ts`, `site/PackingOptions.tsx`, `site/PackingResults.tsx` |
| Recipe bench | `site/RecipeBench.tsx` |
| Recipe and packing calculations | `site/mix.ts`, `site/guide-model.ts` |
| Forecast lookup and manual fallback | `site/WeatherFields.tsx`, `site/forecast.ts`, `site/useWeather.ts` |

Work on local `main` and commit when the owner asks. [AGENTS.md](AGENTS.md) describes the test-first workflow for calculator changes.

## Publish through ChatGPT Sites

Prepare the source in a new, separate directory. The staging command uses a file allowlist, so review and update it when adding another public tool.

```sh
ride_lab_release="$(mktemp -d)"
npm run stage:sites -- "$ride_lab_release/source"
```

Review that copy before sending any files to Sites. The source tree includes code, assets, the lockfile, and synthetic checks. The local research report and Git history stay in Ride Lab.

For a first release, use the ChatGPT Sites workflow from the staged source and set its hosting manifest to the returned project ID and static directory `dist`. For later releases, open the existing Site's dedicated source checkout with the Sites workflow. Apply the reviewed public files there, delete any obsolete public files deliberately, and preserve its hosting manifest and project ID. Sites can commit and sync its dedicated source repository during publication. Your local `main` has its own commit workflow.

When the owner asks to publish, use public access and verify the released link in a signed-out browser. Check the planner and recipe bench at phone width. Browser storage is specific to the site's origin, so a save made on one address or device is available on that address in the same browser.
