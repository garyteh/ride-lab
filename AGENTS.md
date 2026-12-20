# Ride Lab

Ride Lab is a public website for cycling productivity tools, hosted with ChatGPT Sites. Fuel Lab is the current tool. Visitors can plan rides and make recipes from an open link. Saved plans stay in the visitor's browser.

## Working here

- Develop on the local `main` branch. The owner requests each commit. Ask before creating a GitHub repository or publishing or changing the audience of a Site.
- Run `npm run dev` to preview. Run `npm run check` for TypeScript, calculator tests, a production build, and the phone browser smoke test. Setup and release instructions are in [README.md](README.md).
- Use React and TypeScript for the UI, Vite for the static build, and plain CSS. Keep calculator logic independent of React, the DOM, and network calls. Keep the preview and tests runnable on a clean checkout.
- For calculator changes, write a focused test and run it against the current implementation. Confirm the intended assertion fails before changing production code. Run the focused test again, then the full check. For behavior-preserving migrations, capture existing behavior with passing characterization tests first.
- Exercise user-facing changes in the browser. Keep the phone smoke test focused on a complete visitor task, with synthetic rides and mocked weather. Verify live integration behavior separately when changing an integration.

## Fuel Lab

- Preserve the ride-first flow, editable pace estimate, manual weather fallback, optional fine-tuning, and carry-water-first packing advice unless the owner changes the requirements.
- Keep packed volume and planned intake distinct. Gel contributes carbs and adds zero to drinking fluid. Include snack carbs when the visitor selects them.
- Preserve the `fuel-lab-guided-v1` storage format or support reading existing drafts and saved plans during an intentional migration. Reuse the same public origin for Site updates so browsers can open existing plans.

## Sharing

- Keep the original `diy-endurance-mix-report.md` in this local repository. Use general published sources and synthetic rides in public files, tests, and external AI tools.
- Use the release staging command in the README to prepare a separate, reviewed source tree for Sites. Review the staged source and built files before uploading. Keep this repository's Git history local because it includes the original report.
