# Fuel Lab recipe and intake rules

Use this reference when changing a recipe, a mixing step, an ingredient record, a ride target or the way Fuel Lab shows its results. It covers general planning for healthy adult road cyclists, primarily on 2–5 hour rides. The rider chooses their intake. Introduce a new scientific claim, ingredient value or safety limit only when a public source supports that specific change.

## 1. Plan the ride, then formulate the mix

1. Enter moving time and expected effort. Enter an elapsed intake window if the plan includes stops. Check when water is available.
2. Set independent hourly targets for available carbohydrate and drinking fluid. Enter an elemental sodium target only if you want one. Multiply each rate by the relevant intake window or leg.
3. Plan what to drink and carry water first. Assign carbs and sodium across the planned portions of drink, gel and food. Use the remaining target to size a recipe or check a recipe you already make.
4. Calculate what to weigh for a measured finished volume. Compare the prepared batch, what you intend to consume, what you expect to pick up, and what remains spare.

| Area | Inputs | Outputs and rules |
| --- | --- | --- |
| Ride time | Moving hours and minutes, optional elapsed intake minutes. An estimate may use distance, climbing, average speed, FTP or planned power in W or %FTP. | Editable moving time. Use elapsed intake time when set, otherwise moving time. An elapsed window must cover the moving time. Label both if shown. |
| Effort and conditions | Easy, steady or hard effort, tolerance, optional start and location, forecast or manual temperature and humidity, sweat-test conditions and acclimatisation. | Editable starter rates and context for choices. Weather can guide the starting point. Temperature and humidity do not measure personal sweat losses. |
| Personal measurements | Optional body mass, direct sweat rate in mL/h or weigh-in inputs, and measured sweat sodium in mg/L. | Estimated sweat rate, percentage body-mass change and estimated sodium loss when inputs support them. Show each separately from intake. |
| Intake targets | Available carbs in g/h, drinking fluid in mL/h and optional elemental sodium in mg/h. Explicit zero is a valid target. | Chosen rate and amount for the ride or leg, planned intake and signed difference for each. |
| Batch and ingredients | Drink, concentrate or gel, measured finished volume, dose size, selected ingredients and quantities. Optional carb strength, elemental sodium concentration, nominal blend, stock, permitted additions, measuring increment, taste, texture and cost. | Weighed or measured ingredients, amount per batch and per serving or gel dose, drink strength and elemental sodium concentration, composition and missing values. |
| Pack and refills | Capacity, fill, portions used, packaged servings and food, separate water, refill time and confirmation, pickup and planned use per stop. | Departure checklist, water and ingredients for each refill, planned intake per hour or leg, remaining supplies and any shortfall or conflict. |

Use **Check my recipe** to calculate from entered quantities. Use **Build to a target** to solve for permitted adjustable ingredients after accounting for fixed amounts. Evaluate the resulting recipe with the same maths in both modes. Keep the weighed quantities when applying a bench recipe to a pack. Changing a planned portion changes intake and leftovers while the recipe and its strength stay fixed.

## 2. Choose hourly targets

### Carbohydrate

- Use ride duration, effort and practised gut tolerance to guide an editable rate. The AIS reference is 30–60 g/h for endurance efforts of about 1–2.5 hours and up to 90 g/h beyond roughly 2.5–3 hours. The short, sustained high-intensity reference allows small amounts or a mouth rinse. The duration bands overlap. Higher intake is a deliberate rider choice. [AIS sports gels](https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-gels)
- Glucose–fructose blends can improve use of ingested fuel at higher doses. Keep oxidation and performance claims distinct. The 120 versus 90 g/h study measured oxidation and also changed the blend. A four-hour study found a performance benefit at 100 versus 60 g/h in trained men and left 90 g/h untested. Use these results as context for an individual trial in training. [Blend performance trial](https://pubmed.ncbi.nlm.nih.gov/18202575/) · [Oxidation study](https://pubmed.ncbi.nlm.nih.gov/35951130/) · [Four-hour cycling trial](https://pubmed.ncbi.nlm.nih.gov/42841583/)
- Use absolute power and duration to describe workload and %FTP to describe relative effort. Distance and climbing help estimate time and refill gaps. Body mass helps convert W/kg to watts and interpret a fluid deficit. The evidence supplies no validated independent adjustment to hourly carb, fluid or sodium targets from those inputs. Glucose oxidation by body size does not establish a performance advantage for dosing in g/kg/h. [UCI road cycling review](https://researchportal.bath.ac.uk/en/publications/uci-sports-nutrition-project-race-nutrition-for-road-cycling/) · [Body-size oxidation study](https://pubmed.ncbi.nlm.nih.gov/39332815/)

### Drinking fluid and sodium

- Let the rider set fluid independently of carbs. Account for access to water and use repeated measurements from comparable rides when available. Effort, heat, humidity, airflow and acclimatisation affect sweat. Test results under specific conditions support planning for heat while leaving the best replacement fraction individual. Avoid drinking enough to gain body mass during the ride. [NATA fluid replacement guidance](https://pmc.ncbi.nlm.nih.gov/articles/PMC5634236/) · [Three-hour cycling in heat](https://pubmed.ncbi.nlm.nih.gov/42068372/) · [Drinking strategy review](https://pubmed.ncbi.nlm.nih.gov/30659500/)
- Estimate sweat sodium loss only from sweat rate and measured sodium concentration. Keep replacement as a separate choice. Heat acclimatisation can change both measurements. A sodium-containing drink cannot prevent dilutional hyponatraemia when intake of fluid is excessive. Keep medical or special electrolyte requirements outside the general planner. [Sweat variation review](https://doi.org/10.1007/s40279-017-0691-5) · [Hyponatraemia consensus](https://bjsm.bmj.com/content/49/22/1432)

```text
testHours = testMinutes / 60
sweatLoss_mL ≈ (before_kg − after_kg) × 1000 + drunk_mL − urine_mL
estimatedSweatRate_mL_per_h = sweatLoss_mL / testHours
massChange_pct = (before_kg − after_kg) / before_kg × 100
estimatedSodiumLoss_mg_per_h = sweatRate_mL_per_h / 1000 × sweatSodium_mg_per_L
```

For example, 80.0 kg before, 79.5 kg after, 1,000 mL drunk and zero urine in two hours gives 750 mL/h estimated sweat loss and 0.625% mass loss. At a measured 800 mg/L sweat sodium, this gives 600 mg/h estimated sodium loss. Retain the test conditions, show that these are estimates and leave the intake goals editable. Use an entered measured rate in preference to the weigh-in estimate.

### Current Fuel Lab starter settings

These are product defaults pinned by the calculator tests. Choose an exact rate to override a starter. Leave sodium blank to omit a ride sodium target. A bottle’s concentration setting remains independent.

| Moving time | Easy carbs (g/h) | Steady carbs (g/h) | Hard carbs (g/h) |
| --- | ---: | ---: | ---: |
| Under 45 min | 0 | 0 | 0 |
| 45–59 min | 0–15 | 0–15 | 0–30 |
| 60–149 min | 30–40 | 40–55 | 45–60 |
| 150 min or longer | 45–55 | 55–65 | 70–80 |

| Fluid starter conditions, in priority order | mL/h |
| --- | ---: |
| At least 30°C and at least 65% humidity | 600–800 |
| At least 26°C, or at least 23°C with at least 70% humidity | 500–700 |
| Other known temperature | 400–600 |
| Temperature unavailable | 400–800 |

The app starts at each band’s midpoint. A little less and A little more multiply by 0.85 and 1.15. The carb starter is limited by the rider’s entered tolerance or 90 g/h when unset. An exact carb target takes precedence. Use the higher entered bound of a manual range when both bounds are set. Preserve manual weather when the forecast is unavailable. [Current guidance code](../site/guide-model.ts) · [Target inputs and validation](../site/ride-draft.ts)

## 3. Calculate from ingredient labels

Use available carbohydrate in g, elemental sodium and other declared nutrients in mg, and finished batch volume in mL. Keep the as-sold form, market, exact variant, source and date, nutrient basis, unit restrictions, preparation directions and applicable density with each catalogue record. Preserve resolved label values in earlier saves. Use a distinct stable ID for a different formulation, market or flavour that needs a separate panel. [Ingredient catalogue](../site/ingredient-catalogue.ts)

```text
amount_in_basis_units = convert_quantity_to_label_unit(amount_entered)
nutrient_contribution = amount_in_basis_units / label_basis_amount × nutrient_on_that_basis
batch_nutrient = sum(contributions)

g = mL × density_g_per_mL
mL = g / density_g_per_mL
```

- Convert mass and volume only with a density for that ingredient. Use the exact serving or tablet basis and require whole counts when the product does. For 20 g from a 40 g label basis, multiply each declared nutrient by 0.5.
- When a rider switches the recipe quantity unit, convert the entered amount and stock using the density. Convert cost per unit by the inverse factor so the cost of the same physical quantity stays fixed. At 2 g/mL, 40 g becomes 20 mL and 0.10 per g becomes 0.20 per mL.
- Keep available carbohydrate, total carbohydrate by difference, sugars and monosaccharide equivalents distinct. Record the original measure. Available carbs are preferred for fuelling. Use an estimate flag for a proxy or food-composition entry and account for fibre or polyols where reported.
- Save the reported grams together with their measure. If the measure is unknown, sugars only or monosaccharide equivalents, leave available carbs unknown and keep other declared nutrients. A label of 95 g per 100 g contributes 38 g from a 40 g portion when the reported measure is available carbs. The same number on an unsupported measure remains on the record without a verified fuel contribution. [FSANZ nutrition panel guidance](https://www.foodstandards.gov.au/consumer/labelling/panels)
- Record fibre and polyols in g on the same label basis. For each of these components explicitly included in reported carbs, subtract its amount before calculating available carbs. Leave already-excluded components out of the subtraction. If an included component is missing, keep available carbs unknown. Reject a negative result. Scale each component independently by the ingredient quantity. For example, 20 g of a powder labelled 30 g total carbs, 3 g fibre and 20 g polyols per 40 g provides 3.5 g available carbs if the total includes both components. [FSANZ nutrition calculations](https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/nutrients-in-the-NPC)
- A measure that already excludes polyols takes precedence over any previously entered inclusion. For 20 g from a 40 g label reporting 30 g available carbs excluding polyols and 20 g polyols, report 15 g available carbs and 10 g polyols.
- Use explicit zero when the exact record reports it or the pure chemical form establishes it. Otherwise keep the amount unknown. Show the recorded subtotal and name the incomplete ingredients. Keep an estimate marked even when it is the only recorded value. Verify coverage only with sufficient verified nutrition. An updated value from a rider’s label does not verify other fields. [FAO carbohydrate analysis](https://www.fao.org/4/Y5022E/y5022e05.htm) · [FSANZ nutrition panel calculator](https://www.foodstandards.gov.au/business/labelling/nutrition-panel-calculator/nutrients-in-the-NPC)
- Use the same label analysis for the gel and snack preview and the ride totals. Show estimate status with the quantity, including carb by difference and sodium converted from a salt-equivalent label.

### Glucose and fructose

Use a nominal allocation on one available-carb mass basis. Sucrose contributes half to each family. Allocate free glucose, maltose and verified digestible glucose polymers such as ordinary maltodextrin to the glucose family. Allocate free fructose to the fructose family. Fibre-rich resistant maltodextrin needs its own record. Mass allocation is a recipe convention. Hydrolysis adds water and digestibility differs by ingredient.

```text
glucose_family_g = free_glucose_g + digestible_glucose_family_g + sucrose_g / 2
fructose_family_g = free_fructose_g + sucrose_g / 2
unallocated_g = available_carb_g − glucose_family_g − fructose_family_g
```

Show known family amounts and any unallocated carbs. Show the overall ratio only when the split is supported. A glucose-only recipe has a reported family rather than an infinite numeric ratio. Reject a breakdown that materially exceeds declared carbs. Keep the chosen carb target valid when the ratio is unavailable. Treat 2:1, 1:0.8 and sucrose-only 1:1 as options with tolerance as a practical constraint. [Blend experiment](https://pubmed.ncbi.nlm.nih.gov/23949097/) · [Fructose–glucose review](https://pubmed.ncbi.nlm.nih.gov/26373645/)

When replacing an estimated carb value with a rider's label, discard the inherited estimated composition and keep family values the rider entered for the current label. Editing sodium or another nutrient first leaves the carb provenance intact.

When a replacement label changes a catalogue ingredient’s basis quantity or unit, clear inherited nutrient and split values tied to the previous basis. Keep values explicitly entered for the replacement label. If the recipe quantity unit also changes, ask the rider to enter the quantity, stock and cost in the new unit. The catalogue record stays on its published basis.

For total available carb `C` and desired `r = glucose / fructose`, these formulas assume the stated pure sugar and verified glucose-family contributions:

```text
Sucrose plus maltodextrin, r ≥ 1
  sucrose_g = 2 × C / (r + 1)
  maltodextrin_available_carb_g = C − sucrose_g

Glucose-family powder plus pure fructose, r > 0
  glucose_family_available_carb_g = C × r / (1 + r)
  fructose_g = C / (1 + r)

powder_g = desired_available_carb_g / label_available_carb_g_per_g_powder
```

For a 90 g batch, nominal 2:1 uses 60 g sucrose and 30 g available maltodextrin carbs. A 1:0.8 blend uses 80 g sucrose and 10 g available maltodextrin carbs. The 1:1 option uses 90 g sucrose.

The quick preset assumes 1 g available carb per gram of maltodextrin and marks that contribution as estimated. If the label gives 90 g per 100 g, 30 g available requires 33.33 g powder before scale rounding. Pure dextrose monohydrate is about 90.91% anhydrous glucose by mass from 180.16 ÷ 198.17. Apply that theoretical correction to the pure hydrate only. Use the declared basis when the label already gives the appropriate carb value. [Glucose](https://pubchem.ncbi.nlm.nih.gov/compound/Glucose) · [Dextrose monohydrate](https://pubchem.ncbi.nlm.nih.gov/compound/Dextrose-Monohydrate)

The quick preset’s sodium ingredient weight assumes the maltodextrin supplies zero sodium. Until its label is entered in Check mode, count verified added sodium as a recorded subtotal and keep the full sodium amount unknown in both the batch and planned portions. A sucrose-only preset can give a complete sodium estimate from the verified sodium ingredient and pure sugar.

### Elemental sodium and other minerals

| Food-grade ingredient or label basis | Elemental sodium used for calculation |
| --- | ---: |
| Pure sodium chloride | About 393.4 mg/g |
| Pure trisodium citrate dihydrate | About 234.5 mg/g |
| Pure trisodium citrate anhydrous | About 267.3 mg/g |
| Exact product with sodium declared | Divide the declared elemental mg by the basis amount |
| Unconfirmed citrate form and sodium content | Unknown |

For a pure compound, elemental mg per gram is `1000 × atom count × atomic mass / compound molar mass`. A label reporting **salt equivalent** may use salt divided by 2.5 as an approximate sodium conversion. Prefer the elemental panel. Use only food-grade ingredients and distinguish the hydrate, blend or substitute. [Sodium chloride](https://pubchem.ncbi.nlm.nih.gov/compound/Sodium-Chloride) · [Dihydrate](https://pubchem.ncbi.nlm.nih.gov/compound/Trisodium-Citrate-Dihydrate) · [Anhydrous](https://pubchem.ncbi.nlm.nih.gov/compound/Trisodium-citrate)

An exact SiS GO Hydro Berry 4.5 g tablet lists 345 mg sodium alongside 0.87 g salt. A PH 1000 tablet delivers 500 mg sodium at its stated 500 mL preparation. The SiS AU GO Electrolyte powder supplies 36 g carbs in a 40 g serve, with 237 mg sodium for Blackcurrant or Orange and 239 mg for Lemon & Lime. AU HYDRO+ has a declared zero carb value and 350 mg sodium per sachet. AU BETA FUEL 80 has 80 g carbs and declared zero sodium per sachet. Keep these sources independent in the model. [SiS Berry label](https://www.scienceinsport.com/catalog/product/view/id/308/s/go-hydro-20-tablets-beere/category/199/) · [PH 1000 AU](https://www.precisionhydration.com/au/en/products/ph-1000-low-calorie-electrolyte-supplement/) · [SiS GO Electrolyte AU](https://www.scienceinsport.com.au/go-electrolyte-sports-fuel/) · [HYDRO+ AU](https://www.scienceinsport.com.au/hydro-powder-sachets/) · [BETA FUEL 80 AU](https://www.scienceinsport.com.au/beta-fuel-80-sachets/)

Track caffeine, potassium, magnesium and calcium when declared. Allow manual additions of individual minerals without generating hourly targets for them. Account for the exact compound and hydrate. For example, pure tripotassium citrate monohydrate uses about 361.6 mg potassium/g. The anhydrous form is about 383 mg/g. These are identification and scaling checks. [AIS electrolytes](https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/electrolyte-supplement2/what-is-it) · [JECFA tripotassium citrate](https://www.fao.org/fileadmin/user_upload/jecfa_additives/docs/Monograph1/Additive-479.pdf)

## 4. Convert recipe strength into ride intake

```text
window_h = intake_window_min / 60
target_amount = chosen_rate_per_h × window_h
batch_carb_strength_g_per_100mL = batch_carbs_g × 100 / finished_mL
batch_sodium_strength_mg_per_L = batch_sodium_mg × 1000 / finished_mL
batch_sodium_target_mg = chosen_strength_mg_per_L × finished_mL / 1000

remaining_sodium_mg = batch_sodium_target_mg − known_existing_batch_sodium_mg
top_up_powder_g = remaining_sodium_mg / verified_sodium_mg_per_g

fraction_used = planned_mL / finished_mL
nutrient_used = batch_nutrient × fraction_used
nutrient_per_gel_dose = batch_nutrient × dose_mL / finished_mL
nutrient_from_packaged_food = planned_servings × nutrient_per_serving
planned_rate_per_h = sum(amounts_used_from_all_sources) / window_h
gap = target_amount − planned_amount
excess = planned_amount − target_amount
```

For a resealable product with a declared number of servings per package, count whole packages for packing and labelled servings for intake. Divide the package nutrients by the labelled servings to calculate each portion. The PF 90 pouch has 3 labelled servings, so one whole pouch packs 90 g of carbs. Using one serving supplies 30 g of carbs and 0 mL drinking fluid, leaving two servings spare. Store planned and leg quantities as a fraction of the package. An existing quantity of 1 still means the full pouch. [Precision Fuel & Hydration PF 90](https://www.precisionhydration.com/au/en/products/pf-90-gel/)

Validate before calculating. Require finite amounts and a positive label basis, batch volume and intake duration. Reject negative quantities, unsupported units, a gel dose outside `0 < dose ≤ finished volume`, a fill above capacity, a portion above available fill or servings, and a refill time outside the ride. A blank optional value stays unknown or unset.

Use the top-up formula only for a positive remainder and verified sodium input. If existing sodium or the added salt’s composition is unknown, leave the powder weight unresolved. If sodium is already above target, display the excess and omit an addition. A displayed sodium concentration target describes the intended recipe until the ingredient amounts are known.

When an adjustable fuel has unknown or estimated sodium, check the permitted verified alternatives before withholding a top-up. Use a verified recipe if it keeps the known carb result at least as close to its target and preserves carb completeness. Otherwise keep the carb solution and leave the sodium result provisional. For example, a 750 mL batch can reach 36 g carbs with pure sucrose and supply 373.73 mg sodium from 0.95 g salt, even when a cheaper fuel with the same carbs has no sodium value.

When converting a quick preset with an unresolved citrate weight to Check mode, keep the citrate row and leave its weight blank. Enter the measured weight or remove the row before checking the batch. A weighed amount from an unverified form still leaves its sodium contribution unknown.

For a leg, use the time between stops in place of the whole ride window. Sum the rider’s actually planned portions. Keep the starting fill, each confirmed pickup, the planned amount consumed and leftovers distinct. Pending pickups supply nothing to the plan. A whole-ride total can look covered while the rider runs short before a stop. Validate refill space from the amount left in that specific bottle. Where the rider has not assigned intake before a stop, show that space or leg coverage may need checking.

Refills at the same minute share one arrival leg. That leg can use departure supplies and pickups from earlier stops. Judge bottle space before adding the new pickup. When all earlier legs have assignments, the final leg uses the planned amounts that remain.

Count plain water and the consumed volume of a prepared drink as drinking fluid. Record concentrated gel and separately carried undiluted concentrate in their own volumes. Their carbs and sodium still count. When the concentrate is diluted and accounted for as a drink, count the measured finished drink once. Count food and packaged gels as fuel and declared nutrients with zero drinking fluid.

### Rules for solving and presenting a batch

- Allow only permitted selected ingredients. Respect available stock, fixed amounts, unit restrictions, measuring increments and a chosen maximum drink strength or strict ratio. Keep taste and texture as rider preferences. Compare cost only when the input basis is comparable.
- If the requested combination is infeasible, return the feasible quantities you can justify, the remaining gap or excess and the reason. Withhold carb additions when known or unknown contributions prevent enforcing the selected maximum. If only sucrose is selected, a strict 2:1 blend cannot be met. A partial label can still supply other declared nutrients.
- A required blend needs a complete fixed carb split. If that split is incomplete, retain the fixed ingredients and allow only additions with known zero carbs. With a complete fixed split, exclude adjustable ingredients with unknown carbs or an incomplete allocation. A preferred blend can be left unresolved while the other targets are evaluated.
- A carb target is an objective. A required blend can exceed it when stock and the maximum drink strength allow it. For example, a 40 g target with 24 g fixed fructose and a required 2:1 blend needs 48 g glucose. Report the resulting 72 g batch and the 32 g excess.
- The solver minimises the sum of absolute carb and sodium gaps divided by their respective targets, with a denominator of at least 1. A preferred blend adds the absolute gap between glucose-family grams and the requested ratio times fructose-family grams, divided by the carb target with the same denominator floor. A required blend uses equality, and maximum strength, stock and unit restrictions constrain the candidate quantities. When all costs are entered on a comparable basis, lower cost breaks ties between solutions with the same target fit.
- Recheck the outcome using the quantities that can actually be weighed or measured. Keep internal arithmetic unrounded and make the displayed weights appropriate to the kitchen scale. A rounded quantity can leave a small high or low result.
- Show the signed carb and sodium gaps. When a chosen fuel adds both nutrients and contributes to an excess, name it in the explanation. Show excess already present in fixed ingredients separately. For example, 40 g SiS GO Electrolyte Orange (AU) adds 36 g carbs and 237 mg sodium to a 750 mL batch already containing its full 375 mg sodium target. The result meets 36 g carbs and exceeds sodium by 237 mg. [SiS GO Electrolyte AU label](https://www.scienceinsport.com.au/go-electrolyte-sports-fuel/)
- For a quick preset, round each ingredient to the card's 0.01 g increment. Use those same grams in the copied recipe, Check mode and the pack. Recalculate the batch, strength and portion nutrition from these weighed quantities. For example, a 750 mL drink with a 500 mg/L sodium target needs 375 mg sodium. A displayed 0.95 g of pure salt supplies 373.73 mg sodium and roughly 249.15 mg in a 500 mL portion. Show the intended target alongside the weighed result. An unresolved amount of citrate leaves the weighed result unknown.
- Show the Quick card and copied recipe's drink strength in g/100 mL and sodium strength in mg/L, with estimates and recorded subtotals labelled. Show carb and sodium amounts per gel dose separately. Derive the nominal glucose-to-fructose split from the weighed sugar and maltodextrin, and omit it when there are no carbs. The 750 mL everyday preset has 6 g carbs per 100 mL and a nominal 2:1 blend. Its 0.95 g salt contributes 498.31 mg sodium/L before any unverified sodium from maltodextrin.
- To apply a remaining ride target to one recipe, subtract known intake from other sources first. If the rider will consume `P` mL of this recipe, including applicable confirmed same-recipe refills, then `batch carb target = remaining ride carbs × finished_mL / P` and `sodium strength target = remaining ride sodium × 1000 / P`. Require a positive planned portion and enough verified information. Show both bottle strength and mg/h when both are set so the rider can decide which to change.

At 500 mL/h, an 8 g/100 mL drink gives 40 g/h. A 75 g/h goal leaves 35 g/h to cover with another fuel source or by changing the plan. At 600 mL/h, a 500 mg/L drink supplies 300 mg/h of sodium before any gel or food sodium. Adjusting a recipe to meet a carb target should leave the fluid and hourly sodium choices independent.

## 5. Prepare and label the recipe

### Starting mixes

| Finished batch | Starting carb quantity | Practical detail |
| --- | --- | --- |
| 150 mL DIY gel | 90 g available carbs. At nominal 2:1 use 60 g sucrose and 30 g available maltodextrin carbs. | Six 25 mL doses at 15 g carbs each. The 60 g lighter version gives 10 g per 25 mL. |
| 750 mL drink | 30, 45 or 60 g carbs at 4, 6 or 8 g/100 mL. | 500 mg/L would be a 375 mg elemental sodium recipe target. The starter leaves added sodium off. |
| 950 mL drink | 38, 57 or 76 g carbs at 4, 6 or 8 g/100 mL. | 500 mg/L would be a 475 mg elemental sodium recipe target. The starter leaves added sodium off. |

The drink comparison band is 4–8 g carbohydrate per 100 mL and 230–690 mg elemental sodium per litre. Use it for sports drink formulations. Keep gel or concentrate strength outside that comparison. Concentration describes mass per finished volume. Osmolality is measured in mOsm/kg, and a recipe of known strength can still have unknown tonicity. Show a sourced measured value or an exact product-specific claim when available. A result about plasma volume, gel flow or oxidation does not establish better performance from this DIY recipe. [AIS sports drinks](https://www.ausport.gov.au/ais/nutrition/supplements/group_a/sports-foods2/sports-drink/what-is-it) · [Drink osmolality comparison](https://doi.org/10.1152/jappl.1998.85.5.1941) · [Hydration meta-analysis](https://doi.org/10.1007/s40279-021-01558-y)

1. Clean the equipment and use potable water. Keep this step in both drink and gel directions, including the copied recipe and packing checklist. Weigh or measure the ingredients from the exact recipe card. Confirm the label before weighing any unknown form of sodium citrate.
2. For a DIY drink, dissolve in part of the water and top up to the **measured finished volume**. Follow the manufacturer’s directions for a commercial product and distinguish the volume of added water from the finished volume used in calculations.
3. For the basic 150 mL sugar and maltodextrin gel, use about 65 mL warm water as an initial mixing amount. Let it cool before topping up to 150 mL. For substitutions, use enough water to mix and measure the finished volume. Check that the batch flows through the actual flask. Practise with the planned dose and drinking water before relying on it on a ride.
4. Show the finished volume, ingredients and quantities, per-batch nutrition, and per-dose amounts where relevant. For a refill, keep measured ingredients or weighed powder separate from the water to collect. Use an empty container when the previous contents differ. Keep the planned portions and spares distinct.

Keep citrus, food-grade acids, flavours and gelling aids manual. Include their declared nutrients and relevant additives such as polyols. Viscosity, dispensing and tolerance depend on the recipe and need a practical check. Sugar, acidity and gel texture alone supply no safe shelf life, antimicrobial claim or storage duration. [FSANZ preparing food safely](https://www.foodstandards.gov.au/business/food-safety/processing-food-safely) · [Gels with separate water study](https://pubmed.ncbi.nlm.nih.gov/20404763/) · [Hydrogel systematic review](https://pubmed.ncbi.nlm.nih.gov/35727377/)

A rider-entered label keeps the manual restriction of its catalogue ingredient. With a label of 8 g carbs and 12 mg sodium per 100 mL, a fixed 50 mL of lemon juice supplies 4 g carbs and 6 mg sodium. The solver can use permitted fuel for the remaining carb target.

Honey and syrups can change taste, flow and nutrient breakdown. Use the exact label or a dated food-composition estimate with its original basis. Show unallocated carbs if the split is incomplete. Highly branched cyclic dextrin may be used as a glucose-family ingredient when the label establishes digestible carb content. Evidence for a general multi-hour cycling performance advantage over maltodextrin is insufficient. [Honey cycling trial](https://pubmed.ncbi.nlm.nih.gov/40675563/) · [Australian maple syrup data](https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/search/food/F009052) · [HBCD study](https://www.jstage.jst.go.jp/article/fstr/10/4/10_4_428/_article)

## 6. Worked checks for recipe changes

These are arithmetic fixtures. Keep the seed ingredients, units, known-zero assumptions and portions explicit.

| Case | Expected result |
| --- | --- |
| 150 mL gel with 60 g sucrose and 30 g available maltodextrin carbs | 90 g in the flask, 60:30 nominal split, 15 g per 25 mL. Three doses use 75 mL gel and provide 45 g carbs. Separately packed water provides the drinking fluid. |
| 750 mL drink at 6 g/100 mL and 500 mg sodium/L | 45 g carbs and 375 mg sodium. With zero other sodium, about 0.95 g pure salt or 1.60 g citrate dihydrate. |
| 950 mL drink at 8 g/100 mL and 500 mg sodium/L | 76 g carbs and 475 mg sodium. About 1.78 g citrate anhydrous when other sodium is zero. Unknown citrate leaves the powder weight blank while the 475 mg target stays visible. |
| Three-hour plan with half of each drink above, two gel doses with zero gel sodium, and 450 mL plain water | Pack 211 g carbs and 850 mg sodium in the full drinks and flask. Plan to consume 90.5 g carbs and 425 mg sodium, or 30.2 g/h and 141.7 mg/h. Drinking fluid is 1,300 mL, about 433 mL/h, with 50 mL gel recorded separately. |
| Hydrate or new label | 49.5 g pure dextrose monohydrate gives about 45 g anhydrous-equivalent carbs. Twenty grams of a product labelled per 40 g with 32 g carbs and 240 mg sodium gives 16 g carbs and 120 mg sodium. Split stays unknown if undisclosed. |
| Maple syrup and product variants | About 67.3 mL of the referenced maple syrup gives 60 g available carbs and about 5.9 g unallocated. Twenty grams of SiS AU GO Electrolyte gives 18 g carbs and 118.5 mg sodium for Blackcurrant or 119.5 mg for Lemon & Lime. |
| Binding limits | 500 mL/h at a chosen 8 g/100 mL maximum leaves 35 g/h short of a 75 g/h target. Unknown sodium prevents a verified total or top-up. Sucrose alone cannot satisfy a strict 2:1. |
| Refill space | A 750 mL bottle filled at departure with at most 50 mL planned use has at least 700 mL remaining. A 400 mL pickup is at least 350 mL short of space in that bottle. |

## 7. Change the calculator or preparation procedure

1. Identify which rule is changing and what the rider should see. Reuse the equations and constraints here for changes within this evidence. Consult the specific public label, standard or study linked here when changing a value, overriding a rule or making a new claim.
2. Update catalogue data for a label change. Use [ingredient evaluation](../site/ingredients.ts), [batch arithmetic](../site/mix.ts) and [target solving](../site/recipe-target.ts) for shared calculations. Use [ride guidance](../site/guide-model.ts), [ride input and storage handling](../site/ride-draft.ts) and [portion and refill calculation](../site/ride-packing.ts) for ride totals.
3. For a calculator change, add or adapt the relevant case in [ingredient tests](../test/ingredient-recipes.test.mjs), [calculator tests](../test/calculators.test.mjs) or [ride tests](../test/ride-draft.test.mjs) and observe the intended assertion fail before changing production code. Use a passing characterisation first for a behaviour-preserving refactor.
4. For procedure or output changes, check the recipe card, copied recipe, checklist and ride summary where applicable. Verify any shared behaviour in both editors. Use synthetic browser fixtures, preserve earlier saves under `fuel-lab-guided-v1`, and run `npm run check`. [Browser cases](../test/features.smoke.mjs) · [UI standard](ui-style.md)
