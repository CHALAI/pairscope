# Does the ranking travel to the next month?

[Download the offline report](https://github.com/CHALAI/pairscope/releases/download/v1.2.0/august-validation.html) · [Selection](selection.json) · [Main results](half.json) · [Scoring method](../../docs/validation.md)

We used June and July 2024 preferences to forecast August ballots for the same eight models on new first questions. The ranking beat an even split on this sample. **A simple baseline using each model’s overall win and tie counts was just as competitive.**

| Predictor | August MSE ↓ | Ranking minus predictor | Paired 95% interval |
| --- | ---: | ---: | ---: |
| Bradley–Terry | 0.146794 | | |
| Even split | 0.149425 | −0.002631 | −0.005254 to −0.000102 |
| Pooled odds | 0.146668 | +0.000127 | −0.000176 to +0.000432 |
| Head to head | 0.146992 | −0.000198 | −0.000819 to +0.000400 |

We predicted the first model’s credit on each ballot, counting both kinds of tie as half a point. The intervals resample 1,452 test prompt clusters 5,000 times with the fitted models held fixed. They are exploratory and unadjusted for the three comparisons. The even-split interval barely excludes zero. Against either empirical baseline, the interval allows either direction.

## Where did the voters and models come from?

The [pinned Arena release](https://huggingface.co/datasets/lmarena-ai/arena-human-preference-100k/tree/72e85b3ddc9c81bf7b659d6b03d4126dfd8fb34a) contains 106,134 rows. We used its timestamps with a UTC boundary at August 1, 2024.

| Stage | June and July | August |
| --- | ---: | ---: |
| Source judgments | 73,477 | 32,657 |
| Eligible anonymous matchups in the training slate | 11,124 | 1,530 |
| After excluding questions seen in training | 11,124 | 1,479 |
| Distinct normalized first questions | 10,437 | 1,452 |

1. Count appearances of distinct opponents on both sides before August. Take the eight most frequent models using only names and times. Eighth place had 4,809 appearances, ninth had 3,938.
2. Keep anonymous votes between two different selected models. Require a nonempty first user question shared by both conversations after Unicode NFKC normalization, case folding and whitespace collapse. Assign a cluster ID jointly across months.
3. Remove all 51 August ballots whose first question also appeared in selected training. The remaining test set covers all 28 matchups but only **4.53% of August source judgments**. Every retained ballot has the same weight.

This design tests future ballots within an established slate. It cannot measure performance on new models or represent the full Arena population. Near paraphrases may cross the boundary. Reused opening questions can also group conversations that later diverge. Repeated users, evolving tasks and uneven matchups can affect results. The earlier [matchup study](../arena/) asks a different question on a different sample and weights each matchup equally.

## What if ties are discarded?

| Policy | Train | Test | Ranking | Even split | Pooled odds | Head to head |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [All votes](half.json) | 11,124 | 1,479 | 0.146794 | 0.149425 | 0.146668 | 0.146992 |
| [Omit both bad](drop_bad.json) | 9,386 | 1,162 | 0.185778 | 0.190189 | 0.185630 | 0.186098 |
| [Wins only](decisive.json) | 6,938 | 884 | 0.242583 | 0.250000 | 0.242315 | 0.243049 |

The 317 both-bad votes and 278 ordinary ties affect the model fit and the evaluation target. Compare methods within a row. An even split gets zero loss on a tie, so removing ties mechanically raises its average error here.

## Reproduce from the project root

Use Node.js 22 and a Python 3.11 virtual environment with PyArrow 19.0.1. The converter checks the file digest before reading it. Keep raw data and intermediate ballots private. Only aggregate results and code ship here.

```sh
umask 077
D=$(mktemp -d)
curl -fsSL 'https://huggingface.co/datasets/lmarena-ai/arena-human-preference-100k/resolve/72e85b3ddc9c81bf7b659d6b03d4126dfd8fb34a/data/arena-explorer-preference-100k.parquet' -o "$D/arena.parquet"
python -m experiments.transfer.prepare "$D/arena.parquet" "$D/time" > "$D/selection.json"
cmp "$D/selection.json" experiments/transfer/selection.json
for policy in half drop_bad decisive
do
  node scripts/validate.js "$D/time/train.jsonl" "$D/time/test.jsonl" \
    --ties "$policy" --resamples 5000 --seed 73129 > "$D/$policy.json"
  cmp "$D/$policy.json" "experiments/transfer/$policy.json"
done
node scripts/validate.js "$D/time/train.jsonl" "$D/time/test.jsonl" --resamples 5000 --html > "$D/report.html"
node --test experiments/transfer/results.test.js
```

The saved run used CPython 3.11.15, Unicode 14.0 and Node.js 22.22.1. Floating-point and Unicode differences may affect byte comparisons. The [tests](results.test.js) check the aggregate losses and model fit without downloading conversations. Reproducing the resampling intervals requires preparing the ballots again.

Data credit goes to Kelly Tang, Wei-Lin Chiang and Anastasios N. Angelopoulos, *Arena Explorer* (2025). See the [dataset card and terms](https://huggingface.co/datasets/lmarena-ai/arena-human-preference-100k) and [Chiang et al., ICML 2024](https://proceedings.mlr.press/v235/chiang24b.html).
