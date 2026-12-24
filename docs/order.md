# Does display position change a comparison?

Open **Rankings → Position check** and choose a group and tie policy. Start with three different questions.

| Question | Where to look |
| --- | --- |
| How often did the left answer win outright? | **Left wins among decisive votes** ignores ties and reflects the mix of models on each side. |
| How much credit would the left answer get against an equally strong opponent? | **Left share at equal strength** comes from a model fitted to all retained judgments in a connected set. |
| What happened when the same pair appeared in both orders on the same prompt? | **Left credit on repeated matchups** uses only those observations. It needs no fitted model. |

In the [fictional example](../examples/ranking.jsonl), left wins 188 of 425 decisive votes (44.2%). The fitted left share at equal strength is 45.2% with a 95% prompt bootstrap interval of 41.5% to 48.8%. Yet the biggest change in any head-to-head estimate is only **0.69 percentage points**. Orchid's share against Vela moves from 51.2% to 51.9%, with a paired interval for the change of −0.15 to +2.05 points. Assignments were fairly balanced. All 15 pairs appeared in both orders, but none did so on the same prompt. This example has no direct repeat evidence.

Open a matchup to check the number of votes for each order and the interval for its change. Look at model assignments, too. A large shift with few opposing assignments calls for a repeat with positions randomized. A small shift can coexist with a strong preference for one side when assignments are already balanced.

## Reproduce the check

Use the [ranking JSON Lines format](ranking.md#analyze-your-data) with one unique ID per judgment. Preserve the **displayed order**. If a judge sees responses sequentially, use `left` for the first and `right` for the second. Translate any winner recorded by model identity into its actual position for each judgment. Adding an invented reverse to each observed vote would erase evidence of order sensitivity.

Run with Node.js 22 or newer. Choose fresh file names for shell redirection.

```sh
node scripts/order.js examples/ranking.jsonl > order.json
node scripts/order.js examples/ranking.jsonl --html > order.html
node scripts/order.js examples/ranking.jsonl --group Code --ties decisive --resamples 2000 --seed 73129 > code-order.json
```

The standalone HTML opens offline. **Export check** in the browser saves the same JSON format as the CLI, `pairscope-order/v1`. Both formats include model names, the selected group and aggregate counts. Review small groups before sharing. Judgment IDs, prompt IDs and input paths stay out of the reports.

The CLI validates the full file before applying `--group NAME` or `--ungrouped`. The default `--ties half` gives each model half a point for both `tie` and `both_bad`. Use `drop_bad` to discard the latter or `decisive` to omit both. Filtering can remove one order entirely, so check the retained counts on each run. Seeds range from 1 through 2147483646. Choose 0–10,000 resamples, with 0 for point estimates only. Defaults are 500 draws and seed 73129.

## Direct repeats

[Zheng et al. (2023), §3.3 and Table 2](https://proceedings.neurips.cc/paper_files/paper/2023/file/91f18a1287b398d378ef22505bf41832-Paper-Datasets_and_Benchmarks.pdf#page=5) illustrate how swapping answers can expose position preferences in language model judges. To examine this in your data, keep the prompt, answers, rubric and judge setup fixed and collect a fresh judgment of each order. Randomize which order comes first. For human panels, consider assigning different reviewers to the two orders to reduce recall.

```jsonl
{"id":"v1","prompt":"q1","left":"A","right":"B","winner":"left"}
{"id":"v2","prompt":"q1","left":"B","right":"A","winner":"left"}
{"id":"v3","prompt":"q2","left":"A","right":"B","winner":"right"}
{"id":"v4","prompt":"q2","left":"B","right":"A","winner":"left"}
```

On q1 the left answer wins twice. On q2 model B wins twice. The two prompts contribute 100% and 50% left credit, so the direct estimate is 75%.

A *cell* is a prompt ID and an unordered model pair. After filtering, `matched.observedCells` counts all cells. Only cells with both orders contribute to `matched.cells`, `used` judgments and `prompts`. Within each cell, average left credit separately in each order, then give those two means equal weight. Average these cell results equally to obtain `matched.leftShare`. Thirty judgments in one order and one in the reverse still give each order half the weight. A prompt with several qualifying pairs contributes several cells.

For cells with exactly one retained vote per order, `matched.single` counts the following mutually exclusive outcomes.

| Field | Outcome |
| --- | --- |
| `sameModel` | The same model won outright in both orders. |
| `bothLeft` or `bothRight` | Both judgments chose the named side outright. |
| `oneSplit` or `bothSplit` | One or both judgments split credit under the chosen policy. |

The schema cannot verify reviewer identity or identical answer text. These counts describe combinations of judgments. They cannot establish that a particular reviewer changed their mind. PairScope never pairs individual votes by input order. If turns or answer versions differ, select a comparable group before running the check. Keep the same cluster ID for related observations within that analysis.

## Standard and balanced predictions

Within each connected component, the [engine](../src/order.js) first computes the [standard ranking](ranking.md#the-estimator). It then adds a common position term β to the Bradley–Terry model, following the order-effect formulation described by [Turner and Firth, §3.3](https://cran.r-project.org/web/packages/BradleyTerry2/vignettes/BradleyTerry.html#sec:order) and [Mattos and Ramos, “Models with order effect”](https://link.springer.com/article/10.3758/s13428-021-01714-2). For left model i, right model j and left credit y, the adjusted fit maximizes

```text
σ(t) = 1 / (1 + exp(−t))
p = σ(θ_i − θ_j + β)
objective = Σ [y log p + (1−y) log(1−p)] − ½ (Σ θ_i² + β²)
```

Each vote has equal weight. The quadratic penalty shrinks effects toward zero and keeps estimates finite for one-sided outcomes. The fit uses damped Newton steps until the largest remaining parameter step is below 10⁻¹⁰. With split ties the target is expected credit, which includes half-points. The model has no separate probability of a tie.

- `summary.leftShare` is the overall fraction of decisive votes won on the left. Each component's `decisive` counts outright choices and its `leftCredit` includes retained half-points. `sideLogOdds` is β and `leftAtParity` is σ(β). A positive β favors the left position.
- For each pair in the component, `standard` is the fitted share of model `a` from the original ranking. With d = θ_a − θ_b from the adjusted fit, `balanced` is **[σ(d + β) + σ(d − β)] / 2**. This averages predicted credit over equally likely positions. Setting β to zero after estimating d can give a different share.
- `shift` is balanced minus standard. Multiply by 100 for percentage points. `maxShift` is the largest absolute change within the component, including indirect matchups. A pair with `used = 0` relies entirely on shared opponents. `aLeft` and `aRight` count retained direct judgments by position.
- Each model's `standardScore` and `balancedScore` report the respective fitted strengths scaled by 400 / ln(10). Ranks follow those strengths within a component. The balanced share is increasing in d, so this ranks models consistently with their balanced matchups. Model `left` and `right` counts include retained assignments only.

## When position cannot be estimated

If A and B are the only models and A always appears left, the data only identify θ_A − θ_B + β. A penalty could pick a numerical solution but the evidence cannot separate the terms. The engine checks the **unpenalized design** for every component and draw. It tries to assign levels to models so that every displayed left model sits exactly one level above its opponent. If this is possible, model differences alone can reproduce the entire position column. The report marks `identifiable: false`, keeps the standard point estimates and leaves adjustments and paired intervals null.

Showing one pair in both orders rules out such levels. A cycle across opponents can also identify β without any direct reversals. For example, A on the left against B, B on the left against C and A on the left against C require A to be both one and two levels above C. This estimate depends heavily on the common-strength model. Check `reversedPairs` against `observedPairs` and inspect repeated prompts separately.

The design diagnostic `overlap` measures the fraction of the squared position column remaining after least-squares projection onto model differences. Equivalently, minimize the mean squared value of `1 − level_left + level_right` across retained votes. Zero means complete confounding. One means each model appeared equally often on both sides. For two models, if A appears left a fraction f of the time, overlap is 4f(1−f). Values below 0.1 trigger a caution. This threshold is a display convention. Even high overlap cannot guarantee random assignment, comparable prompts or stable estimates.

## Uncertainty and limits

Within each component, resample whole prompt IDs with replacement using the [ranking bootstrap](ranking.md#how-uncertainty-is-measured). Each sampled prompt carries every retained vote and order. Refit both models on the same draw and compute each change **within that draw**. `disconnectedDraws` counts failures of graph connectivity. `confoundedDraws` counts connected draws where position cannot be identified. Intervals for both fits and their difference use the same remaining `validDraws`. This can change the standard interval compared with Rankings. Intervals require two distinct prompts, two valid draws and at least 90% usable draws.

For direct repeats, resample the qualifying prompts across the entire report, keeping all their cells together. Recompute the cell-weighted mean each time. This interval requires two matched prompts and two draws. All intervals use nearest-rank 2.5th and 97.5th percentiles. Small samples and repeated identical outcomes can give misleadingly narrow intervals.

These diagnostics assume independent prompt clusters and condition on the observed reviewers. Reviewer dependence across prompts, selective sampling and differences in task mix can affect them. A common position coefficient can mask opposite effects across groups. The intervals are pointwise and do not correct for selecting the largest change. Treat surprising shifts as reasons for a new randomized check. An association alone cannot establish causality.

Run `node --test tests/order.test.js` for independent score-equation checks, reversed assignments, sparse designs, direct repeats and paired bootstrap tests.
