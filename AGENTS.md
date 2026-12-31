# Repository Guidelines

Ride Lab hosts public cycling tools on ChatGPT Sites. Fuel Lab plans rides and calculates recipes. Drafts and saved plans stay in the visitor's browser.

## Worktrees and merges

- Start each task in a fresh worktree on a short-lived branch from local `main`. If Codex already opened a fresh worktree for the task, create the branch there. Keep design and implementation for that task in the same worktree.
- Commit when the owner requests it. Share the diff summary and verification for local review. Merge into `main` when the owner asks.
- Before merging, review against current `main` and check its worktree for pending changes. Verify the merge and preserve any remaining work. Hand off active sessions before removing the task worktree and deleting its branch from a surviving checkout.

## Code and checks

- `site/` contains the React and TypeScript UI, plain CSS, and assets. Keep calculators in `mix.ts`, `guide-model.ts`, and `ride-packing.ts` independent of React, the DOM, and network calls.
- Follow [README.md](README.md) for clean-checkout setup. Run `npm run dev` to preview and `npm run check` for TypeScript, Node unit tests, the Vite build, and Playwright phone and feature checks. Tests live in `test/`.
- Keep one shared app allowlist in [the staging script](scripts/stage-sites.mjs). `stage:sites` stages deployable app files only. Keep tests, fixtures, and helpers under `test/` so `stage:ci` picks them up automatically.
- Preserve the order in [GitHub Actions](.github/workflows/ci.yml). Stage and build the app with `stage:sites` and `npm run build`, then run `npm run stage:ci -- <built-directory> --after-build` to add the full `test/` tree. Run the unit and browser suites from that staging directory so Playwright serves the exact `dist/` produced by the build.
- For calculator changes, run a focused test and observe the intended assertion fail before editing production code. Rerun it, then run the full check. For behavior-preserving migrations, start with passing characterization tests.
- For UI changes, follow [the Ride Lab UI/UX design standard](docs/ui-style.md). Reuse shared controls and tokens, and check the affected patterns at phone and desktop widths. Record accepted journey and shared control decisions in the guide when they change.
- Exercise UI changes in the browser. Keep the phone smoke test focused on a complete visitor task. Use synthetic rides and mocked weather in automated browser checks. Verify live integration behavior separately when an integration changes.

## Fuel Lab behavior

- Before changing recipe amounts, ingredients, mixing instructions, nutrition targets or related outputs, read [Fuel Lab recipe and intake rules](docs/fuel-lab-recipe-rules.md). Use its equations, unit conventions and worked checks. Ground changes to label values or evidence in the exact public source. Keep the rule and its verification in sync.
- Preserve **Ride details → Build your pack → Ride summary**, with live targets and packing together. Preserve the editable FTP-based moving-time estimate, manual weather fallback, optional fine-tuning, and carry-water-first advice. Distinguish packed volume from planned intake. Gel adds carbs and zero drinking fluid. Count selected snacks.
- Preserve `fuel-lab-guided-v1` compatibility and test storage changes with a pre-change draft and saved plan. Keep the public origin when updating the Site.

## Release and privacy

- Keep generated `dist/` files ignored and out of Git and Git LFS. CI uses the build on its runner for testing.
- Publish to ChatGPT Sites manually when the owner requests a release. Resolve the exact GitHub `main` commit and confirm a successful `Ride Lab CI` push run for that SHA. Use the exact Node.js version reported by that run and rebuild the same commit from `stage:sites` with `npm ci` and `npm run build` before publishing.
- Keep Git history local. Cite public sources in the repo harness and use synthetic rides in public files, tests, and external AI tools. Keep private research links and personal ride data out of the harness.
- Use the README's release procedure to stage, check, and review the public source and build. Ask before creating a GitHub repository, publishing, or changing the Site audience.
