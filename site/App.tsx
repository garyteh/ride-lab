import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { RidePlanner } from "./RidePlanner";
import { RecipeBench } from "./RecipeBench";
import type { Recipe } from "./mix.ts";
import type { RecipeEdit } from "./recipe-edit";
import "./styles.css";

type View = "guide" | "bench";
function App() {
  const [view, setView] = useState<View>("guide");
  const [recipeToPack, setRecipeToPack] = useState<{ recipe: Recipe; edit?: RecipeEdit } | null>(null);
  const focusRequest = useRef<number | undefined>(undefined);

  function showView(next: View, focusId = next === "guide" ? "guide" : "bench-title") {
    if (next === view) return;
    setView(next);
    if (focusRequest.current !== undefined) cancelAnimationFrame(focusRequest.current);
    focusRequest.current = requestAnimationFrame(() => document.getElementById(focusId)?.focus());
  }

  return (
    <>
      <a className="skip-link" href={view === "guide" ? "#guide-workspace" : "#bench-title"}>Skip to calculator</a>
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

      <main id="workspace" tabIndex={-1}>
        <RidePlanner hidden={view !== "guide"} onJourneyPop={() => setView("guide")}
          recipeToPack={recipeToPack} onRecipeHandled={() => setRecipeToPack(null)} />
        <div className="shell workspace" hidden={view !== "bench"}>
          <RecipeBench onUseRecipe={(recipe, edit) => {
            setRecipeToPack({ recipe, edit });
            showView("guide", "recipe-destination");
          }} />
        </div>
      </main>

      <footer className="shell footer">
        <span>Fuel Lab</span>
        <a href="https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-drink/what-is-it" target="_blank" rel="noreferrer">Sports drink reference <span aria-hidden="true">↗</span></a>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
