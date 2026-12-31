# Ride Lab UI design standard

Use a light, compact interface that a cyclist can read and operate on a phone. Reuse the shared styles in [site/styles.css](../site/styles.css) when adding a screen or control. When a shared pattern changes, update its styles and this guide together.

## Foundations

Use semantic tokens from the stylesheet. The page stays light when the device prefers a dark appearance.

| Variable | Value | Use |
| --- | --- | --- |
| `--page` | `#EDF4F6` | Light blue-grey canvas |
| `--surface` | `#FFFFFF` | Toolbar, fields and result surfaces |
| `--ink` | `#092735` | Headings, labels and values |
| `--muted` | `#465F69` | Supporting text and units |
| `--line` | `#CADAE0` | Decorative rules and grouping |
| `--control` | `#748B95` | Field and outlined button boundaries |
| `--accent` | `#075E91` | Primary actions, links, selected states and key values |
| `--accent-hover` | `#084F77` | Hover emphasis for solid actions |
| `--on-accent` | `#FFFFFF` | Text on a solid accent |
| `--accent-subtle` | `#E3F1F8` | Selected and highlighted surfaces |
| `--focus` | `#1559A0` | Keyboard focus |
| `--error` / `--error-surface` | `#8C2921` / `#FBECE9` | Validation |
| `--warning` / `--warning-surface` | `#664000` / `#F8EED7` | Actionable cautions |

- Use the system sans-serif, 16px editable text, and 14px supporting text. Use tabular numerals where values change or align. Put the unit next to its value, and keep units such as mL together on one line.
- Use the 4px spacing scale and the shared control and sheet radii. Start with 8–12px between related items and 16–24px between groups. The content shell uses 16px phone gutters and 36px wide-screen gutters, with a maximum width of 1120px.
- Use solid working surfaces and simple rules between sections, list rows and ingredients. Use the filled coast-blue button for the next step, an outlined button for a secondary action, and an underlined action for an edit or link. Show selected or current state with a visible cue and a programmatic state.

## Shared controls

### Native selects

Reuse the global `select` style, including in a joined control such as FTP value and unit. Use 12px of padding before the text, a 15px chevron inset from the end edge, and 36px of end padding so long options leave room for the arrow. Keep the native picker, visible label and focus treatment.

### Inline units and row removal

Use the `.kit-input`, `.kit-amount` and `.kit-remove` styles when a removable item has a volume or quantity field. The field and its remove button share one outer outline. Align the number and unit on a baseline and centre the cross vertically. Keep a compact icon and a 44 × 44px hit area. Give the button its own keyboard focus and name the item it removes, for example **Remove bottle 2**. After removal, focus a nearby control that lets the rider continue.

Use the whole arrangement where it helps someone scan many small, repeatable entries. Keep the product and its serving count on one row when there is room.

### Range inputs

For a bounded interval, pair two labelled, keyboard-operable handles with exact numeric inputs at the left and right ends. Both handles share a track and highlight the selected interval. Keep tab order stable, prevent the handles from crossing, and make either handle operable when the values coincide. Preserve typed precision and blank values in the exact inputs. Test drag, keyboard increments and the ability to correct an entered range. [W3C multi-thumb slider guidance](https://www.w3.org/WAI/ARIA/apg/patterns/slider-multithumb/)

### Suggestions, help and hidden detail

- Anchor transient suggestions to their field. Opening or dismissing the list keeps the surrounding form in place. Flip or constrain the list near viewport edges. Support arrows, Enter, Escape and pointer selection, with focus staying at the input.
- Use compact inline help for occasional explanations, such as estimate assumptions. Open it on activation and let Escape dismiss it. Use a labelled disclosure for optional fields or details that the rider may want to leave open. Keep required inputs, recovery actions and errors in the main flow.
- Give each control a visible label and a visible focus state. Use a polite status for updates that matter to the task, and associate errors with the relevant input or group.

## Screen flow

- Start with the minimum information needed for the next decision. Use everyday labels and offer extra inputs when they affect a result or help the rider act. Keep explanations and precision controls in disclosures.
- Keep the information a rider is working towards beside the controls they change. Put the primary action within reach on a phone. When a comparison matters throughout a long form, pin a compact summary once the main figures scroll out of view.
- Use desktop columns for groups the rider can work on together. Stack the same groups in source order on a phone. Use the width for the current task. A separate review can work well when the result is used as a checklist.
- When an action changes the view, move focus to its heading or named region. Show the correction and focus the first item that blocks the next step. For stepped journeys, keep drafts across in-app and browser navigation and resume the last valid step after reload.

## Fuel Lab

- **Journey.** Use **Ride details → Build your pack → Ride summary**. Get the ride information first. Keep live targets and the pack builder on the same screen so riders can see each edit close a gap. Use the final screen to prepare and ride.
- **Welcome.** Use the edge-to-edge coastal panorama at the planner entrance. Set the white title directly on the photo, with a text shadow for legibility. Check that the title, riders and road read together in the actual phone and desktop crops. Use responsive local assets and reserve the picture’s height. Use compact headings for the packing review and recipe bench.
- **Ride and weather.** Put editable hours and minutes first with a plain-language effort choice. Duration and effort are enough to continue. Offer **Estimate my time** on the same screen. Require distance for the estimate, group FTP with its unit, and ask for **Your weight** inside that estimator. Weight is required in W/kg mode and optional in watts. Keep estimation assumptions by FTP. Pair an optional start with its forecast window and keep manual weather near the forecast controls. In manual mode, either temperature or humidity bound can be blank. When both values are entered, the packing estimate uses the higher one.
- **Targets and packing.** Put whole-ride totals, hourly estimates and the add controls in the opening view. Keep a compact live comparison and **Review plan** within reach as the rider scrolls. Let riders choose bottle contents and edit the recipe beside the bottle. Start a carb drink with the everyday 6% recipe. Pair product and servings and put custom snack fields underneath. Keep manufacturer links and leave missing nutrition values unfilled.
- **Coverage and refills.** A food suggestion opens a choice. Count carbs after the rider selects an actual product and quantity or enters the nutrition and quantity for their own food. Keep independently known amounts visible while a related input is incomplete and mark the totals as provisional. Show departure supplies, planned use, spares and confirmed pickup separately. Suggest carrying more water first. Show pending refills as excluded and flag a shortfall before the stop even when the ride total is covered.
- **Review and recipe.** Lead with a checkable prep list with exact weights, finished volumes and food quantities. Show whole packages in the prep list and labelled portions in ride intake and refill legs when the product supports measured portions from a resealable pack. Give a flexible on-ride rhythm based on the actual pack, with separate notes for refills. Keep **Save this packing plan**, **On the ride**, **Edit pack** and **Edit ride** near the heading. In the standalone bench, put carbs per container near the fuel presets and concentration under fine-tuning.
- **Returning rides.** Keep the current draft and the saved ride distinct. Preserve edits to a reopened plan when the rider switches back to their draft, and retain checklist ticks when an item’s prep stays the same. Let riders start another ride or explicitly replace their kit with the saved kit. Offer undo for replacement and help them relink affected refills.
- **Ingredient editing.** Offer Quick preset, Check my recipe and Build to a target in the bench and the bottle or flask editor. Keep label basis beside quantity and use the ingredient row’s remove control. Put exact blend, measuring increment, taste and texture in a disclosure. Apply a bench recipe only after the rider selects a suitable container or chooses a new one. Use a recorded subtotal and name missing label values in any provisional result.
- **Intake and refills.** Show total and hourly targets together and place optional sodium and sweat measurements under fine-tuning. Name the intake window when displaying a rate. Separate pickup, planned use and spare volume. Let the rider assign quantities before timed stops and show the resulting leg targets and bottle space. Show unassigned leg coverage as provisional.

## Review

- Check the changed path at 320 and 390 CSS px and at a wide desktop width. Try long labels, enlarged text, keyboard-only operation, and the relevant empty, filled, selected, disabled and error states.
- For a journey change, agree on the main path and the decisions the rider needs to make. Compare the implemented flow with that path using a fresh ride and a returning ride. Check whether the next action fits in the opening phone view and verify what happens on edit, Back, reload and reopen. Use realistic synthetic packs to check that the live totals, checklist and guide reconcile. Include a case with a running shortfall even when the final total is covered, such as a late refill.
- Check that a shared select has the same text and chevron spacing in standalone fields and joined groups. Check compound rows with units and long values, distinct focus targets, and the expected focus after removal.
- Open and dismiss overlays while watching the surrounding form. For range controls, try unset bounds, close and coincident handles, and a drag in either direction. Use synthetic ride and weather values.
- Check the rendered text against its actual background, including titles over imagery. Verify normal text at 4.5:1, large text at 3:1, and essential control boundaries and indicators at 3:1. [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
- Run `npm run check` when changing app behavior or styles.
