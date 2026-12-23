# Ranking CLI and estimation method

In the [fictional example](../examples/ranking.jsonl), Aster ranks first overall. Its fitted share against Orchid is 57.5%, with a 95% prompt bootstrap interval from 49.0% to 65.8%. Restrict the fit to code tasks and that estimate falls to 29.1%. Restrict it to writing and it rises to 67.4%. The [browser walkthrough](ranking-guide.md) shows where to inspect direct votes and position counts. The commands below reproduce the fits and describe the assumptions behind them.

## Analyze your data

Collect blind votes across the model pairings you want to compare. Assign both screen positions to every model and include shared opponents. Use the same scoring rubric, model versions and sampling policy throughout. Decide the prompt groups and tie policy in advance. Reserve new prompts to check surprising findings. Repeated judgments should have their own IDs and share a cluster ID for the same prompt.

**From PairScope.** Load 2–100 downloaded sessions together in Rankings or [convert sessions locally](conversations.md). This retains only blind judgments. Keep the original files private. The [two-model panel](panel.md) remains useful for interpreting individual disagreements and reviewer notes.

**From another evaluator.** Load one UTF-8 JSON Lines file containing one comparison per line. Remove skipped, unassigned and post-reveal judgments before importing. Use short opaque strings in place of source content or personal identifiers.

```jsonl
{"id":"v01","prompt":"q10","left":"A","right":"B","winner":"left","group":"Code"}
{"id":"v02","prompt":"q10","left":"C","right":"A","winner":"tie","group":"Code"}
{"id":"v03","prompt":"q11","left":"B","right":"C","winner":"right","group":"Writing"}
{"id":"v04","prompt":"q12","left":"A","right":"C","winner":"both_bad"}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique judgment ID. Use a different ID for each vote. |
| `prompt` | ID of the resampling unit. Reuse it across pairings, sessions and reviewers for the same prompt. |
| `left`, `right` | Distinct model names in their displayed positions. Keep names consistent across sessions. |
| `winner` | `left`, `right`, `tie` or `both_bad`. A tie means equal preference. Both bad records a judgment that neither answer is satisfactory. |
| `group` | Optional label for fitting a subset such as a task family. Omit the field entirely for an unassigned comparison. |

Each field must be a nonempty string without surrounding whitespace, control characters or unpaired surrogates. Names and groups have a limit of 128 UTF-16 units. Judgment and prompt IDs have a limit of 256. Matching is exact and case-sensitive. Additional keys, duplicate keys, nested fields and repeated judgment IDs fail validation. Blank lines are ignored. Limits are 64 MiB, 200,000 judgments and 50 distinct models before filtering. For more than 1,000 distinct group values, use the command line to select a group.

## Reproduce the ranking

Run from the source checkout with Node.js 22 or newer. Choose new output paths. Shell redirection can truncate an existing report before validation.

```sh
node scripts/rank.js examples/ranking.jsonl > overall.json
node scripts/rank.js examples/ranking.jsonl --group Code --seed 73129 --resamples 500 > code.json
node scripts/rank.js examples/ranking.jsonl --group Writing > writing.json
node scripts/rank.js examples/ranking.jsonl --ties decisive --resamples 2000 > wins-only.json
```

For a separate evaluation on new prompts, use `node scripts/validate.js TRAIN.jsonl TEST.jsonl`. Keep prompt IDs consistent across the two files to identify the same question and give every vote a unique ID. Record how many held-out votes actually qualify for scoring.

Use `--ungrouped` to fit only rows without `group`. The full input is validated first. Group selection runs before the tie policy. A model outside that group drops out of the analysis. A model inside it that loses all matchups to the tie filter stays visible without a rank.

| Tie policy | Ordinary tie | Both bad |
| --- | --- | --- |
| `half` (default) | Half a point each | Half a point each |
| `drop_bad` | Half a point each | Omit |
| `decisive` | Omit | Omit |

The CLI accepts 0–10,000 resamples and seeds from 1 through 2147483646. Set `--resamples 0` for a quick fit without intervals. For larger jobs the CLI avoids sending the data between the browser and its worker. Preserve the version, exact command, source files, sampling design and grouping choices privately. A common seed alone cannot reproduce a fit on a different sample.

## The estimator

The [engine](../src/arena.js) fits a penalized version of the [Bradley–Terry paired comparison model](https://academic.oup.com/biomet/article-abstract/39/3-4/324/326091). Each retained judgment contributes one comparison. For model i on the left and j on the right, let y be the points given to i. The parameters θ are natural log strengths. Within each connected set of models, maximize

```text
p(i,j) = 1 / (1 + exp(θ_j − θ_i))
objective = Σ [y log p(i,j) + (1−y) log(1−p(i,j))] − ½ Σ θ_i²
score_i = 400 θ_i / ln(10)
```

The first sum covers retained votes and the second covers models. The likelihood assigns more weight to frequently judged prompts. In contrast, the two-model panel averages one margin per prompt. The penalty has fixed coefficient 1 and shrinks extreme strengths toward zero, especially with sparse comparisons or complete separation. It also centers each fitted set at zero. The engine aggregates fractional outcomes by pair and takes damped Newton steps. It checks that the largest remaining parameter step is below 10⁻¹¹ and stops with an error if it cannot converge.

A 400-point lead implies ten-to-one odds for the fitted score share. For a tie-splitting policy, `p(i,j)` estimates the expected fraction of points, including half-credit. The chance of an outright win can be quite different. The model has no separate tie outcome or position coefficient. Comparing aggregates by screen side helps detect assignment imbalance but cannot establish position bias. Review the pairings and task mix as well.

**Connectivity matters.** Draw an edge whenever two models have at least one retained comparison. If A met B and B met C, A and C can have a fitted share even when they never met. That estimate relies on consistent preferences across opponents. Cycles, topic specialization and selective pairings can break the assumption. If only A met B and only C met D, the two sets have separate ranks and no cross-set estimate. Compare scores only within the same fit and connected component. The center can change when models or filters change.

## How uncertainty is measured

Within a connected component, collect all retained votes with the same prompt ID. Draw as many IDs as there are distinct prompts, with replacement, and include every vote from each selected cluster each time. Refit the entire comparison model, including the same penalty, for every draw. The total number of votes can vary from draw to draw.

Prompt IDs are sorted by UTF-16 code units before sampling, so input row order is irrelevant. Each component starts a fresh Park–Miller stream with the supplied seed. The next state is `48271 × state mod 2147483647`. The index is the floor of the state times the prompt count divided by 2147483647.

- A draw that disconnects the original set is counted and omitted. Endpoints are conditional on the comparison graph staying connected. No interval is shown if fewer than 90% of draws stay connected, fewer than two draws are usable or fewer than two distinct prompts remain. The 90% rule is a display guardrail.
- The middle 95% uses nearest-rank 2.5th and 97.5th percentiles of retained fits. Model ranks use competition ranking within each draw. Values equal after rounding strengths to ten decimal places share a rank. For example, two first-place models are followed by third place.
- Head-to-head intervals come from the fitted share in each paired draw. Use this interval for a specific comparison. Subtracting the endpoints of two separate score intervals loses their dependence.
- These are descriptive bootstrap intervals conditional on the sampled reviewers and judgments. They assume independent prompt clusters. They can be misleading for few clusters, unmodeled reviewer dependence or selective sampling. An all-win sample can yield a very narrow range despite limited information. Rank intervals can be unstable near ties. No adjustment is made for inspecting many comparisons or selecting a leader after seeing the results.

## Reading the JSON

Both entry points use the same `pairscope-rank/v1` analysis. The [CLI](../scripts/rank.js) and browser additionally attach a `source` object. It identifies the input type, any selected group (`null` for no group assigned) and, for browser session imports, conversion counts. It omits filenames. The export includes model names and may reveal small counts. Check it before sharing.

| Object | Contents |
| --- | --- |
| `settings` | Seed, resamples, tie policy, penalty coefficient, resampling unit and interval level |
| `summary` | Group-filtered counts before the tie policy, retained `used` count, distinct retained `prompts`, model and component totals. `leftShare` is left wins divided by decisive choices, or null if none. |
| `models` | Model names, component IDs, scores and ranks with percentile intervals. `played`, wins, losses, ties, both bad and left/right assignments include all rows in the selected group. `used`, prompts and direct opponents count only retained rows. |
| `pairs` | One record for every pair in the same component. `a` sorts before `b`. Counts include all direct outcomes, `used` counts retained direct votes. `probability` is the fitted share for `a`. Its interval uses fractions in [0,1]. A pair with zero retained direct votes has only indirect evidence. |
| `components` | Member names, retained judgments, prompt clusters, usable and disconnected bootstrap counts per connected set |
| `excludedPairs` | Observed pairings where the selected policy removed every direct judgment and the opponents are now disconnected. Their estimates are null. |
| `warnings` | Diagnostics such as sparse clusters, one-sided outcomes or assignments, disconnected fits, and a decisive share above 60% for either position. These are prompts to inspect the design. |

Run `node --test tests/arena*.test.js tests/conversations.test.js` to check the input contract, conversion, numerical solution and resampling. [Independent numerical checks](../tests/arena-oracle.test.js) solve two-model cases by bisection and test the score equations on generated comparison graphs.
