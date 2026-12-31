import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const files = [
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
  "test/calculators.test.mjs",
  "test/ingredient-recipes.test.mjs",
  "test/ride-draft.test.mjs",
  "test/features.smoke.mjs",
  "test/phone.smoke.mjs",
];

const [directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) {
  console.error("Usage: npm run stage:sites -- <new-directory>");
  process.exitCode = 1;
} else {
  const target = resolve(directory);
  await mkdir(target);
  for (const name of files) {
    const destination = resolve(target, name);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(resolve(root, name), destination);
  }
  console.log(`Prepared ${files.length} source files in ${target}`);
}
