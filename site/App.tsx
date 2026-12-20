import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Recipe } from "./mix.ts";
import { RidePlanner } from "./RidePlanner";
import { RecipeBench } from "./RecipeBench";
import "./styles.css";

type View = "guide" | "bench";
export interface RecipeEdit {
  recipe: Recipe;
  apply: (recipe: Recipe) => void;
}

function App() {
  const [view, setView] = useState<View>("guide");
  const [recipeEdit, setRecipeEdit] = useState<RecipeEdit | null>(null);
  const focusRequest = useRef<number | undefined>(undefined);

  function showView(next: View, focusId = `${next}-title`) {
    if (next === view) return;
    if (next === "guide") setRecipeEdit(null);
    setView(next);
    if (focusRequest.current !== undefined) cancelAnimationFrame(focusRequest.current);
    focusRequest.current = requestAnimationFrame(() => document.getElementById(focusId)?.focus());
  }

  function editRecipe(recipe: Recipe, apply: RecipeEdit["apply"]) {
    setRecipeEdit({ recipe, apply });
    showView("bench");
  }

  function applyRecipe(recipe: Recipe) {
    recipeEdit?.apply(recipe);
    showView("guide", "guide-results");
  }

  return (
    <div data-view={view}>
  <a className="skip-link" href="#workspace">Skip to calculator</a>
  <header className="topbar">
    <div className="shell topbar-inner">
      <button type="button" className="wordmark" onClick={() => showView("guide")} aria-label="Fuel Lab, plan a ride">
        <span className="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="m13.5 2-8 12h5l-1 8 9-13h-6l1-7Z" fill="currentColor"/></svg></span>
        <span>Fuel Lab</span>
      </button>
      <nav aria-label="Workspace">
        <button type="button" className="nav-button" onClick={() => showView("guide")} aria-current={view === "guide" ? "page" : undefined}>Plan a ride</button>
        <button type="button" className="nav-button" onClick={() => showView("bench")} aria-current={view === "bench" ? "page" : undefined}>Make a mix</button>
      </nav>
    </div>
  </header>

  <main className="shell">
    <section className="hero" aria-labelledby="page-title">
      <div className="hero-copy">
        <h1 id="page-title">DIY endurance<br /> mix<span>.</span></h1>
        <p>Mix your gel or sports drink, then work out what to pack for the ride.</p>
      </div>
    </section>

    <div id="workspace" tabIndex={-1}>
      <RidePlanner hidden={view !== "guide"} onEditRecipe={editRecipe} />
      <RecipeBench hidden={view !== "bench"} edit={recipeEdit} onApply={applyRecipe} />
    </div>

    <footer className="footer"><span>Fuel Lab</span><a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-drink/what-is-it" target="_blank" rel="noreferrer">Sports drink reference <span aria-hidden="true">↗</span></a></footer>
  </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
