# How much can a ranking tell us about a specific matchup?

[Explore the study offline](https://github.com/CHALAI/pairscope/releases/download/v1.2.0/arena-study.html) · [Aggregate results](results.json) · [Estimation method](../../docs/ranking.md)

Removing **2,895 ties** from 9,452 historical votes left the same eight models in the same order. Yet seven of the 28 fitted pair intervals included an even split. For conversations with multiple user turns, that count rose to 18. A stable ordering can mask substantial uncertainty about a particular choice.

Try the reader with `gpt-4-0314` and `gpt-4-0613`. The first model took 165 wins, 159 losses and 236 ties. Its direct share was **50.54%** with half credit per tie. The fitted share, which uses comparisons with other models too, was **51.68%** with a 95% bootstrap interval of **49.65–53.67%**. Both models occupied positions 2–3 in the middle 95% of rank draws.

![All-vote centered ratings with bootstrap intervals and changes of rank after varying tie policy or conversation length](ranking.svg)

## Which votes entered the analysis?

The [Arena 55k release](https://huggingface.co/datasets/lmarena-ai/arena-human-preference-55k/tree/18c298340948c0e7f7727399fd459cca6ce0ca6f) contains pairwise human choices. [Chiang et al. (ICML 2024)](https://proceedings.mlr.press/v235/chiang24b.html) describe the broader platform. This study uses one historical file and its original model names. It makes no claim about current model performance.

- [Preprocessing](prepare.py) counted both sides of 57,477 comparisons across 64 distinct model names. We chose the eight most frequently shown models before inspecting outcomes. The eighth had 3,720 appearances and the ninth had 3,545. Tied counts would sort by name. We retained a vote only if **both** models were among the eight, holding the slate fixed throughout. See [selection counts and file digest](selection.json).
- All 28 unordered pairs appeared. The smallest had 52 votes and the largest had 1,073. A model’s raw share can reflect the opponents it faced. For example, `claude-2.1` faced `gpt-4-1106-preview` in 1,073 of 3,572 retained votes. `vicuna-33b` faced that opponent in 121 of 1,198. Their pooled shares were 40.48% and 45.91%, respectively. Fitting the entire comparison graph reversed their order, but their fitted pair interval still included 50%.
- We treat the source A and B columns as left and right in the input file. They received 3,334 and 3,223 wins. The remaining ballots have a single tie indicator. These fields cannot separate the reasons for a tie or establish a screen-position effect.
- We assigned the same cluster ID whenever the first user message matched after Unicode NFKC normalization, case folding and whitespace collapse. Each vote still has unit weight in the point estimate. The cluster ID groups related votes during resampling and withholding. We retained no answers, prompts or individual IDs in the published results.

## How stable were the comparisons?

| Fit | Votes used | First-question clusters | Pair intervals including 50% |
| --- | ---: | ---: | ---: |
| All votes, half credit for ties | 9,452 | 8,937 | 7 / 28 |
| Decisive votes only | 6,557 | 6,277 | 7 / 28 |
| One user turn, half credit | 8,157 | 7,711 | 7 / 28 |
| Two or more user turns, half credit | 1,295 | 1,254 | 18 / 28 |

Each fit uses the [released Bradley–Terry engine](../../src/arena.js) with a unit ridge penalty on natural log strengths. Ratings are centered within the fit. The fitted share estimates the expected points for the selected model under that fit’s credit rule. With half credit, a tie contributes 0.5. Omitting tied votes conditions the result on a decisive choice.

For each fit, we resampled whole clusters with replacement 2,000 times using seed 23719 and refitted the model. All draws remained connected. Each interval uses the 2.5th and 97.5th percentiles by nearest rank. Pair comparisons use the fitted shares within each draw, preserving the dependence between model estimates. The intervals are pointwise. We did not adjust for examining 28 pairs or multiple subsets. Discrete bootstrap ranks summarize sensitivity to these draws.

The same first question can appear in both turn groups, even when later messages differ. Similar questions with different wording can receive different IDs, and a voter can contribute to many questions. First-question resampling cannot correct all dependence. A user’s decision to continue may depend on the responses themselves. Different topics, sample sizes and model availability can also influence the comparison. The group differences provide no estimate of the causal effect of extra turns.

## Can comparisons with other opponents predict the missing pair?

In each of **28 folds**, we withheld all votes for one unordered pair in both orientations. We then removed every other training vote sharing a first-question cluster with that pair. This excluded 6–206 additional rows per fold. The eight models remained connected in each training graph. The fitted model had to infer the withheld pair’s share through other opponents.

Every vote was scored once in its pair’s test fold. We assigned a win one point, a tie half a point and a loss zero. All three predictors used the same folds.

| Predictor | Vote MSE | Pair MSE | Pair MAE |
| --- | ---: | ---: | ---: |
| Constant 50% | 0.17343 | 0.01401 | 9.55 pp |
| Pooled odds | 0.16111 | 0.00483 | 5.50 pp |
| Bradley–Terry | 0.16010 | 0.00289 | 4.51 pp |

**Vote MSE** averages squared error on individual points. **Pair MSE** and **pair MAE** compare predicted and observed mean points for each pair, then average squared or absolute errors equally over pairs. MAE is in percentage points. For pooled odds we sum each model’s training points `S` in `N` votes, compute `o = (S + 0.5) / (N − S + 0.5)` and predict `oA / (oA + oB)`. This baseline pools across opponents. The full fit estimates all eight strengths jointly.

**Where the fit struggled.** Bradley–Terry beat pooled odds on 16 of 28 pairs. Its largest absolute error was on the smallest matchup. The 52 direct votes for `gpt-4-0314` against `vicuna-33b` gave the former 30 wins, 6 losses and 16 ties. Its observed share was 73.08%, compared with a held-out prediction of 59.98%. Small direct samples also make the observed share noisy.

These figures describe missing matchups between familiar models. Exposure-based selection used the whole file and the training folds overlap. The small gap in individual vote error does not establish that one estimator will outperform the other for a new model, date or population. For a separate test on different inputs, use [the validation CLI](../../scripts/validate.js).

## Reproduce

The snapshot was processed with Python 3.11 (Unicode 14.0.0) and Node.js 22. The study uses standard libraries. From the project root, run these commands with a new temporary directory. The source file includes conversation text. Keep the raw and intermediate files private. The first script verifies the source digest before processing it.

```sh
D=$(mktemp -d)
curl -fLsS 'https://huggingface.co/datasets/lmarena-ai/arena-human-preference-55k/resolve/18c298340948c0e7f7727399fd459cca6ce0ca6f/train.csv' -o "$D/arena.csv"
python3.11 experiments/arena/prepare.py "$D/arena.csv" "$D/votes.jsonl" > "$D/selection.json"
node experiments/arena/study.js "$D/votes.jsonl" > "$D/results.json"
cmp "$D/selection.json" experiments/arena/selection.json
cmp "$D/results.json" experiments/arena/results.json
```

The [study script](study.js) runs the four fits and the 28 withheld matchups. To inspect one fit, open the prepared JSONL in PairScope or run `node scripts/rank.js "$D/votes.jsonl" --resamples 2000 --seed 23719`. For decisive votes append `--ties decisive`. For a turn subgroup append `--group Single` or `--group Multi` instead. Different Unicode versions or floating-point implementations can affect exact comparisons.

The following commands work offline using the saved aggregates and synthetic test fixtures. The tests reconstruct the withheld errors from direct tallies and check that changing excluded outcomes leaves the corresponding predictions unchanged.

```sh
node --test experiments/arena/*.test.js
node experiments/arena/figure.js > reproduced.svg
cmp reproduced.svg experiments/arena/ranking.svg
node experiments/arena/explore.js > arena-study.html
```

Open `arena-study.html` in your browser. Under **All votes**, swap sides to check the orientation or select another opponent. The fitted and direct shares use the full sample. The box below them shows how the prediction changes after withholding that matchup.
