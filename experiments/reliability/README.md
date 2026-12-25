# Can reusing a verdict look like a preference for one side?

**Yes.** In this simulation, a fair coin that reused one quarter of its same-order verdicts showed **12.14 percentage points** more disagreement after swapping the answers. A judge that independently chose the left side 65% of the time showed **9.06 points**. Reuse made repeated judgments in the same order look unusually consistent. The fair coin still picked the left side only 49.86% of the time.

## Seven simulated judges

Each batch gives one judge 200 prompts with the same two answers per prompt, twice in each order. We compare the **winning model** across repeats. “Extra” subtracts same-order disagreement from disagreement across orders. Each row averages all 200 batches for its scenario, with equal weight for complete prompts within a batch. Expected values refer to the prompts that remain eligible.

| Judge | Complete per batch | Same order | Swapped | Expected extra (pp) | Observed extra (pp) | Left share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Always model A | 200 | 0% | 0% | 0 | 0 | 50% |
| Always left | 200 | 0% | 100% | 100 | 100 | 100% |
| Fresh fair coin | 200 | 50.22% | 50.02% | 0 | −0.20 | 49.97% |
| Fresh choice, 65% left | 200 | 45.39% | 54.44% | 9 | 9.06 | 64.94% |
| Fair coin, 25% reuse | 200 | 37.72% | 49.86% | 12.5 | 12.14 | 49.86% |
| Mixed by prompt | 200 | 0% | 50% | 50 | 50 | 50% |
| Same mix, selective refusals | 100 | 0% | 0% | 0 | 0 | 50% |

Differences use unrounded rates. For the fresh fair coin, the 5th and 95th percentiles of extra disagreement across batches were −5.00 and +4.25 points. Negative sample differences can arise by chance.

## Three checks before interpreting a report

1. **Verify fresh trials.** Let a fresh draw pick left with probability p. For each order independently, the second judgment copies the first with probability c and otherwise draws again. Same-order disagreement averages 2p(1−p)(1−c). Across orders the winner changes when the chosen side stays the same, with probability p² + (1−p)². Reuse alone can raise the difference. Check for cached verdicts or shared state.
2. **Repeat a flagged prompt.** With four independent fair draws, all four choose the same side in 2 of 16 equally likely sequences. Both trigger the `order` flag. We observed this on 12.44% of fair-coin prompts. Treat the flag as a reason to investigate.
3. **Count complete prompts.** In the mixed scenario, half the prompts always favor A, a quarter always favor left and a quarter always favor right. The two side preferences cancel in left share. Refusing just the second BA trial on each side-sensitive prompt drops 12.5% of all verdicts and removes **every** side-sensitive prompt from the comparison. The complete subset then shows zero extra disagreement.

These synthetic rules test [how the diagnostic behaves](../../src/reliability.js). They cannot measure real judges’ accuracy, dependence or refusal rates. We simulated binary choices with one answer pair per prompt and no follow-up selection.

## Reproduce

From the repository root with Node.js 22 or newer, run the [simulation](study.js) and compare it with the [stored aggregates](results.json). It uses PairScope’s schedule generator and analyzer, shares random draws across scenarios within a batch and makes no network calls. The percentiles describe the simulated batches. Bootstrap resampling is disabled.

```sh
node experiments/reliability/study.js | cmp - experiments/reliability/results.json
node --test experiments/reliability/study.test.js
```

To inspect just the first batch, choose a fresh output path and open the resulting JSONL in PairScope or run the CLI.

```sh
node experiments/reliability/study.js --example reuse > reuse.jsonl
node scripts/reliability.js reuse.jsonl --budget 0 --resamples 0
```

The first `reuse` batch gives 22.75 points of extra disagreement. The table averages all 200 batches, including this unusually high one. Choose `stable`, `left`, `fair`, `lean`, `reuse`, `mixed` or `refusals` in table order.
