# Comparing review sessions

The [three example sessions](../examples/panel) represent independent assessments of a fictional visitor center writing task. The same sessions power **Panel → Try three reviewers**. You can also load the three JSON files together through **Load sessions**.

## Before you collect reviews

Choose two model versions and a rubric. Give reviewers the same prompt set, or assign overlapping subsets with **explicit, stable IDs**. Each reviewer should open the original input independently, then send you one session snapshot using **Download session**. Sending everyone copies of an already started session gives them identical ordering seeds.

PairScope assigns R1, R2 and so on in the file order shown when opening the panel. In the CLI, command-line argument order determines the labels. The first file sets the model order and therefore the sign of the reported margin.

The panel reveals model names. It refuses a set whose exact prompt text overlaps the currently active, still-blind comparison. Finish the review and reveal its models in **Results** first. Previously viewed results, other tabs and variations of the same prompt may still influence a reviewer.

## What matches

- The join key is the trimmed prompt ID. A session requires a unique ID per row. An original input without IDs receives string row numbers, which can change when reordered or split.
- All files must represent the same two model names. A reviewer may have loaded a file whose model columns were reversed. We recover each vote from that session’s saved left/right assignment, then map it to the corresponding model in the first file.
- For a shared ID, the prompt and both answers must match exactly after reconciling model order. Different whitespace counts as a change. A mismatch stops the entire import before replacing a panel.
- The table includes the union of IDs. Repeated prompt text under different IDs triggers a warning. Inspect those rows with **Repeated prompt text**. They remain separate observations.
- Duplicate session seeds are rejected, including edited copies of a snapshot. A seed can collide by chance. Different seeds do not prove that reviewers are independent people.
- A panel takes 2–20 sessions, up to 16 MiB each, 32 MiB combined and 2,000 distinct prompt IDs. Each session also follows the [individual input limits](../README.md#bring-your-own-comparisons).

## Which judgments count

| Cell | Meaning | Included in metrics |
| --- | --- | --- |
| Model name | Reviewer selected that model while blind | Yes |
| Tie | Both answers rated equally while blind | Yes |
| Skipped | Reviewer explicitly declined to judge while blind | No |
| Unanswered | Assigned but no current decision | No |
| Unassigned | The session does not contain this ID | No |
| After reveal | The current decision was made or changed after model identities were shown | No |

Revealing a completed session preserves votes already cast. Clearing a decision produces an unanswered item. Notes can be edited independently. The inspector displays the model shown in each original position to help interpret comments such as “A is more concise.”

## Interpreting the panel

**Preference margin.** On a judged prompt, subtract the number of second-model wins from the number of first-model wins. Divide by the total number of wins and ties on that prompt. Average the resulting scores equally across all prompts with at least one blind judgment. The app displays the score multiplied by 100 in percentage points. A positive value favors the first model.

In the example, the eight prompt margins are 0, 1, −⅓, −1, 0, 1, ½ and 1. Their average is 13/48, or +27.1 percentage points. Pooling all votes instead would yield (9 − 6) / 20, or +15 percentage points. These differ because the example includes unequal numbers of judgments per prompt.

**Agreement.** A prompt with three blind judgments contributes three unordered reviewer pairs. A prompt with two contributes one. Count each pair once per prompt. Two equal outcomes agree, including two ties. Divide the total agreements by the total comparisons. In the example this is 11/17, or 64.7%. This is a raw share without chance correction. Prompts with more overlapping assignments carry greater weight in this measure.

**Split decisions.** A shared prompt has at least two eligible judgments. Any difference among them marks it split. This includes a tie versus a model preference. A unanimous prompt may have skips or missing assignments in addition to its unanimous eligible votes. A limited prompt has fewer than two eligible votes. No overlap leaves agreement undefined.

**Uncertainty.** With at least two judged prompts, the app draws an equal-size sample of prompt scores with replacement 2,000 times. Each draw contributes its mean. The empirical 2.5th and 97.5th percentiles by nearest rank form the displayed interval. We sort scores before sampling and use the same deterministic random stream for reproducibility. See the [coverage experiment](../experiments/README.md).

The interval assumes independent prompts and conditions on the observed reviewers and their judgments. It does not capture reviewer recruitment, effects of missing responses, model sampling variability or selection of an evaluation set. Repeated variations of a single question may make it overconfident. Very small samples can have unstable endpoints. Identical prompt scores produce zero width even when the population effect is uncertain. Use a representative prompt sample for generalization.

## Analysis and export

```sh
node scripts/panel.js examples/panel/*.json > panel-report.json
```

The CLI checks all files before writing JSON to standard output. Invalid input gives a nonzero exit and a diagnostic on standard error. Shell redirection can truncate an existing file before the command runs. Choose a fresh destination.

Both the CLI and the browser export `pairscope-panel/v1`. Search, filters and paging affect the display only.

| Field | Contents |
| --- | --- |
| `models` | Names keyed by `a` and `b`, following the first session’s model order |
| `reviewers` | Ordered anonymous labels and assignment counts |
| `summary` | Prompt, vote and exclusion counts, agreement and margin in fractional units, and interval endpoints or null |
| `bootstrap` | Sampling unit, fixed simulation seed, resample count and nominal level |
| `rows` | Each ID, status, repeated-text flag, category counts, comparisons, agreements, margin and one decision per reviewer |

Each `decisions` array follows the reviewer order. Values are `a`, `b`, `tie`, `skipped`, `open`, `absent` or `afterReveal`. Outcomes are `split`, `unanimous` or `sparse`. Only the browser inspector shows the chosen outcome of a post-reveal vote. The export carries its exclusion category. See [privacy notes](privacy.md) before sharing.
