# Does the ranking predict new votes?

A fitted ranking summarizes the votes you already collected. To check predictions, set aside entire prompts before fitting. For a prospective test, choose the models, time boundary, tie policy, metric and comparisons before opening the evaluation data. Treat later changes as exploratory.

## Quick check on the fictional example

Run from a source checkout with Node.js 22 or newer. Use fresh output paths. Redirection can truncate an existing report before an error is detected.

```sh
node scripts/validate.js examples/ranking.jsonl --fraction 0.2 --html > check.html
node scripts/validate.js examples/ranking.jsonl --fraction 0.2 > check.json
```

Open the HTML locally. The seed selects 36 of 180 prompt IDs without replacement and reserves all three judgments for each selected prompt. This estimates performance on other prompts drawn from a similar mix. A random split cannot simulate a shift in the population over time.

## Use a separate test file

```sh
node scripts/validate.js train.jsonl later.jsonl --ties half --resamples 5000 --seed 73129 > validation.json
```

- Follow the [judgment schema](ranking.md). Use distinct ballot IDs across files and **the same prompt ID for repeated questions**. PairScope matches IDs exactly. Keep paraphrases, related items and multiple versions of a question together yourself if appropriate.
- For [native sessions](conversations.md), convert all sessions in one invocation, then reserve a fraction or split the converted rows using your own assignment manifest. Two independent conversions reuse local IDs.
- The single-file form takes a decimal fraction such as `0.2`. It rounds to the nearest number of prompts, keeping at least one prompt in each set. The default seed is 73129. Each file may have up to 200,000 judgments and 50 models. Optional group labels remain pooled here.
- Choose `half` for half credit on both kinds of draw, `drop_bad` to discard both-bad votes, or `decisive` to retain wins alone. The policy applies to both files. The default is `half`. Avoid comparing absolute errors across policies, since they score different outcomes.
- Append `--html` for a standalone report. Both formats include aggregate results and model names. Prompt IDs, individual votes, questions and answer bodies are omitted. A small group can still be recognizable.

## Who enters the comparison?

Training uses the [same fit as Rankings](ranking.md), with a penalty of 1. A repeated ballot ID fails the entire run. The report counts excluded test rows once, in the following order.

1. Any prompt ID present in training, including on a discarded tie.
2. A vote discarded by the chosen tie policy.
3. A model absent from the training fit.
4. Two opponents in different connected components.

The script requires at least one scorable row. Always report scored and excluded counts together. A model pair with no direct votes can be scored when an indirect path connects its members.

## Reading the error

For each pair, the first model receives 1 for a win, 0 for a loss, and 0.5 for a retained tie, regardless of presentation order. The forecast is its expected credit. Mean squared error (MSE) averages the squared difference between forecast and credit over individual test ballots. Frequent matchups have more weight. The difference between fitted and observed **mean shares** alone cannot recover MSE.

All four methods score exactly the same ballots.

| Method | Forecast for A against B |
| --- | --- |
| Ranking | Bradley–Terry preference from the two fitted scores |
| Even split | 0.5 for every pair |
| Pooled odds | For each model compute `p = (credit + 1)/(votes + 2)` across all opponents. Divide A's odds by the sum of the two models' odds. |
| Head to head | Use `(credit + 1)/(votes + 2)` on A's direct comparisons with B. This gives 0.5 when they have never met. |

A negative `rankingMinus` favors the ranking. We resample held-out prompt clusters with replacement, retaining all of each prompt's ballots and each method's forecast together. For each draw we recompute the difference of per-ballot MSEs. Intervals use the 2.5th and 97.5th percentiles, rounded up to the next order statistic. Default 2,000 draws, maximum 10,000. Fewer than two draws or two test clusters yield a null interval.

The training fit stays fixed. Intervals do not account for training variability, multiple comparisons, dependence across prompt IDs, repeated raters or future distribution shifts. Interpret small test sets cautiously. See the [chronological study](../experiments/transfer/) for a worked example.
