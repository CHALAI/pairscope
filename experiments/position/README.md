# What happens when the same answers switch places?

[Turn 1 report](https://github.com/CHALAI/pairscope/releases/download/v1.3.0/turn1.html) · [Turn 2 report](https://github.com/CHALAI/pairscope/releases/download/v1.3.0/turn2.html) · [Aggregate results](results.json) · [Order diagnostic](../../docs/order.md)

On the first turn of a historical GPT-4 evaluation, the judge chose the first displayed answer in **both games 170 times**, compared with 37 choices of the second position in both games. On the follow-up turn the corresponding counts were 105 and 101. Swapping sides made the identity of the preferred model change in all these cases.

This is a reanalysis of judgments in [Zheng et al., MT-Bench](https://arxiv.org/abs/2306.05685). [Shi et al.](https://arxiv.org/abs/2406.07791) distinguish preference for a position from consistency under reordering and repetition. The distinction matters here. On turn two the average nearly balances, but 206 complete comparisons still switch winners between two decisive votes.

## Same question and opponents, both orders

Each comparison presents the same pair twice, once per order. The first position receives 1 for a win, 0 for a loss and half a point for a tie. Average within a comparison, then across comparisons. Each column uses 80 question clusters, with up to 30 opponents per question.

| Outcome across both games | First turn | Follow-up |
| --- | ---: | ---: |
| Valid comparisons | 2,397 | 2,399 |
| Same model won twice | 1,774 | 1,851 |
| First position won twice | 170 | 105 |
| Second position won twice | 37 | 101 |
| Both games tied | 223 | 166 |
| Only one game tied | 193 | 176 |
| First position credit | 52.62% | 49.52% |
| 95% interval over questions | 51.33–53.90% | 48.55–50.51% |
| Credit if both games must be decisive | 53.36% | 50.10% |

We kept 2,396 comparisons with valid results on both turns for a separate paired check. First-turn credit exceeded follow-up credit by **3.10 percentage points** (95% interval 1.70–4.49). This comparison resampled 80 question IDs 10,000 times, preserving the entire set of opponents, both turns and both orders within each draw. Differences are weighted by matched comparisons. Omitting any one question gave 2.88–3.29 points. Omitting any one opponent gave 2.86–3.24 points. These last two ranges are sensitivity checks.

## Why the fitted numbers differ

The reports also fit an additive position term to a Bradley–Terry model. At **equal fitted model strength**, the estimated first-position shares were 53.62% and 49.19%. Actual opponents varied in strength. The experiment balances both positions within every complete match, which can limit the change to average model shares even with a first-position preference. Every opponent faced a single common reference model. Other head-to-head comparisons in the reports are indirect predictions.

These runs used one historical GPT-4 judge and several prompt templates. Second turns change the task, response content and context. Repeated same-order runs would be needed to isolate ordinary judge variability. Neither a flip nor the difference between turns establishes a causal effect of changing position. The question bootstrap treats this question set as exchangeable. It cannot measure uncertainty over judges, model versions or future tasks.

## Reproduce

Download the [pinned source file](https://huggingface.co/spaces/lmsys/mt-bench/tree/a4b674ca573c24143824ac7f60d9173e7081e37d/data/mt_bench/model_judgment) into a private directory. Use Node.js 22 from the checkout root. No judge calls are made.

```sh
umask 077
D=$(mktemp -d)
curl -fsSL 'https://huggingface.co/spaces/lmsys/mt-bench/resolve/a4b674ca573c24143824ac7f60d9173e7081e37d/data/mt_bench/model_judgment/gpt-4_pair.jsonl' -o "$D/pair.jsonl"
node experiments/position/study.js "$D/pair.jsonl" "$D/votes" > "$D/results.json"
cmp "$D/results.json" experiments/position/results.json
for turn in 1 2
do
  node scripts/order.js "$D/votes/turn$turn.jsonl" --seed 73129 --resamples 2000 --html > "$D/turn$turn.html"
done
node --test experiments/position/study.test.js
```

The [script](study.js) checks the input hash and rejects duplicate question, opponent and turn combinations. The data use 30 opponents against `gpt-3.5-turbo`. Four of 4,800 comparisons contain a parsing error and were excluded as entire pairs. The [FastChat implementation](https://github.com/lm-sys/FastChat/blob/587d5cfa1609a43d192cedb8441cac3c17db105d/fastchat/llm_judge/common.py#L325-L336) maps the second game winner back to model identity. We checked the stored winner against the first A, B or C verdict marker for each game. One second-turn judgment contains conflicting markers. Removing it changes the paired difference from 3.099 to 3.100 points. Only aggregates are included here.
