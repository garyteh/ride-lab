import { access, copyFile, cp, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const appFiles = [
  ".gitignore",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "scripts/stage-sites.mjs",
  "site/index.html",
  "site/styles.css",
  "site/assets/coastal-ride.webp",
  "site/assets/coastal-ride-small.webp",
  "site/App.tsx",
  "site/PackBuilder.tsx",
  "site/IngredientEditor.tsx",
  "site/PackingOptions.tsx",
  "site/PackingResults.tsx",
  "site/RecipeBench.tsx",
  "site/RidePlanner.tsx",
  "site/WeatherFields.tsx",
  "site/cycling-places.ts",
  "site/forecast.ts",
  "site/format.ts",
  "site/guide-model.ts",
  "site/ingredient-catalogue.ts",
  "site/ingredients.ts",
  "site/mix.ts",
  "site/packaged-ingredients.ts",
  "site/recipe-edit.ts",
  "site/recipe-target.ts",
  "site/ride-draft.ts",
  "site/ride-packing.ts",
  "site/useWeather.ts",
];

const [mode, directory, option, ...extra] = process.argv.slice(2);
const afterBuild = mode === "ci" && option === "--after-build";
if (!directory || !["sites", "ci"].includes(mode) || (option !== undefined && !afterBuild) || extra.length) {
  console.error("Usage: npm run stage:sites -- <new-directory>");
  console.error("       npm run stage:ci -- <new-directory>");
  console.error("       npm run stage:ci -- <built-directory> --after-build");
  process.exitCode = 1;
} else {
  const target = resolve(directory);
  if (afterBuild) {
    await access(resolve(target, "dist/index.html"));
  } else {
    await mkdir(target);
    for (const name of appFiles) {
      const destination = resolve(target, name);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(resolve(root, name), destination);
    }
    console.log(`Prepared ${appFiles.length} app files in ${target}`);
  }

  if (mode === "ci") {
    await cp(resolve(root, "test"), resolve(target, "test"), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
    console.log(`Copied the test directory into ${target}`);
  }
}
