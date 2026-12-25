# What changes when the same judge sees the same answers again?

A judge can switch winners after a swap simply because their verdict varies from one trial to the next. **Judge check** measures both kinds of change on the same questions. It requires at least two usable trials with A on the left (AB) and two with B on the left (BA) from the same judge and version. A and B follow answer identity, even when an answer moves.

| Synthetic example | Same order | Swapped order | Extra change | 95% interval for extra change |
| --- | ---: | ---: | ---: | ---: |
| [Repeatable](../examples/reliability/repeatable.jsonl) | 0% | 50% | +50 pp | +25 to +75 pp |
| [Variable](../examples/reliability/variable.jsonl) | 50% | 50% | 0 pp | −21.875 to +21.875 pp |

Both judges give the left side 50% credit. Each example has 16 prompts and 64 decisions. The variable example enumerates all sixteen sequences of four binary verdicts. The repeatable example copies the first judgment in each order to the next trial in that order. They illustrate the calculation. The intervals describe resampling these constructed prompts.

Open **Judge check** in PairScope to switch examples, filter **Review prompts** by pattern and open the evidence. [Follow the browser walkthrough](reliability-guide.md) or use Node.js 22 or newer in a source checkout.

```sh
node scripts/reliability.js --demo repeatable
node scripts/reliability.js --demo variable
node scripts/reliability.js --demo variable --rows > votes.jsonl
node scripts/reliability.js votes.jsonl --resamples 2000 --budget 8 > report.json
```

## Collect four fresh trials

Start from [raw pairs](../examples/reliability/pairs.jsonl). Use **Create tasks** or run the following command. Write private exports to fresh paths.

```sh
node scripts/reliability.js examples/reliability/pairs.jsonl --template \
  --judge reviewer-7 --judge-version v1 --rubric-version accuracy-2 --seed 73129 > tasks.jsonl
```

1. Use a stable, unique pseudonym for each person or judge. Change the judge version for a new checkpoint, system instruction, sampling configuration or other change to the judging process. Identify the rubric with a version. The browser can include this in the judge version.
2. Each input pair becomes four tasks with unique IDs and `winner` set to `null`. In each of four shuffled passes, every prompt appears once. A complementary pass reverses each assignment. Each pass puts the source's first model on the left for half the pairs, within one for odd totals. Use a different seed for another round. Keep the same seed and input order to reproduce a schedule.
3. Run each task independently in the recorded order. Show only the prompt, the rubric and the left and right answers. Hide model names, earlier votes and other metadata. Reset judge state between trials. Disable cached verdicts. Space human repeats apart to limit recall. PairScope prepares files and never sends data to a judge.
4. Fill only `winner` on each returned row. Use **Load votes** to open the completed file, or merge returned rows into the original tasks. A partial return preserves unanswered rows as pending.

```sh
node scripts/reliability.js tasks.jsonl --returns completed.jsonl > round-one.jsonl
node scripts/reliability.js round-one.jsonl --budget 8 > round-one.json
```

## Vote format

Use UTF-8 JSON Lines with one flat object per line or a JSON array. Here are the two orientations of a question. Two additional trials, one in each orientation, are still needed.

```jsonl
{"id":"v1","prompt":"q1","prompt_text":"Name a fruit.","judge":"J","judge_version":"1","left":"Oak","right":"Pine","answer_left":"Pear","answer_right":"Apple","winner":"left"}
{"id":"v2","prompt":"q1","prompt_text":"Name a fruit.","judge":"J","judge_version":"1","left":"Pine","right":"Oak","answer_left":"Apple","answer_right":"Pear","winner":"right"}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique trial ID across the file. A copied vote with a new ID cannot be detected automatically. |
| `prompt` | Stable question ID. Keep the same ID across judges, repeats and versions to resample them together. |
| `prompt_text`, `prompt_version` | Optional exact text and version. If omitted, the question ID must identify an unchanged prompt and context. |
| `judge`, `judge_version` | Required identity and configuration labels. |
| `rubric_version` | Optional grading protocol label. Keep the protocol fixed within a comparison. |
| `left`, `right` | Distinct model labels in the order presented. |
| `answer_left`, `answer_right` | Required verbatim response texts in display order. Whitespace differences count as changes. |
| `answer_left_version`, `answer_right_version` | Optional response identifiers. Provide both or neither. Move each with its model and response text. |
| `winner` | `left`, `right`, `tie`, `both_bad`, `refusal`, `skip` or JSON `null` for pending. |

A **case** is one exact prompt ID, text and version, rubric, unordered pair of models with their exact responses and versions, and judge ID and version. Presence or absence of optional labels matters. Different reviewers never count as repeat judgments by one person. Existing [ranking rows](ranking.md) and [panel sessions](panel.md) lack some of this provenance. Supply original records only when you can establish the match. Avoid filling in a shared judge for independent reviewers.

The raw pair format uses `id` for the prompt ID, `prompt` for the question text and `model_a`, `model_b`, `answer_a`, `answer_b`. Optional fields are `prompt_version` and both `answer_a_version` and `answer_b_version`. Missing IDs become one-based row numbers. Supply explicit IDs when combining separate schedules. Unknown and duplicate fields are rejected.

Files are limited to 32 MiB, 50,000 judgments or 12,500 raw pairs. The generated task file and a merged file must fit the judgment limits. Reserve space for follow-ups. Use trimmed nonempty string labels up to 256 UTF-16 code units and nonempty question and answer text up to 100,000 code units each.

## Reading the numbers

1. Map each usable verdict to A, B, tie or both bad. A is the lexicographically first model label. A tie and both bad are distinct verdicts. Count refusals, skips and pending tasks separately. Exclude these three from comparisons. Cases with fewer than two usable votes in either order have missing rates (`null`).
2. For **same order**, compare all distinct pairs within AB. If three votes read A, A, B, two of the three pairs disagree. Repeat for BA and average the two proportions equally.
3. For **swapped order**, compare every AB vote to every BA vote. Two votes each give four comparisons. No pairing depends on row order.
4. **Extra change** is swapped minus same order. The JSON uses fractions. Multiply the difference by 100 for percentage points. A negative sample difference is possible.
5. Average eligible cases equally within each prompt ID, then average prompts equally. That gives a prompt with many versions or frequent retries the same weight as one with a single complete case.

Side and length statistics give half credit to either kind of tie and equal weight to the two display orders. **Left credit** measures how often the first answer won this credit. **Longer answer credit** counts Unicode code points, including spaces. It omits equal lengths. A longer answer may also be better. All-tie samples give split credit without evidence about decisive choices.

**Different judges disagree** compares distinct judge IDs on identical material and rubric. For each pair of eligible cases, it compares every AB vote from one judge with every AB vote from the other. It does the same for BA and averages the rates. It then averages over eligible case pairs within prompt and over eligible prompts. Different versions of one judge never form a cross-judge pair. Each version may be compared to other judges. Check `matchedPrompts`, `lengthPrompts` and `sharedPrompts` for the three denominators.

The 95% percentile intervals resample whole eligible prompt IDs with replacement. Every version, order, judge and trial for a selected prompt stays together. Extra change uses the paired difference in each draw. Intervals require at least two prompts and two draws. The default is 500 draws and seed 73129. Choose 0–10,000 draws and a seed from 1 through 2147483646. Use `--resamples 0` for point estimates only.

Intervals assume independent prompts. They can be narrow with few prompts, duplicated material, similar questions or highly selected samples. They describe the observed judge configurations. They do not address generalization to new judges, answer quality, shared state or shifts in the task mix. Inspect missing cases, run fresh controls and [see how cached votes and selective refusals affect the result](../experiments/reliability/).

## Could missing votes hide a change?

Consider a fictional support desk with 16 tickets. In the [complete file](../examples/reliability/complete.jsonl) the judge picks Aspen on eight tickets, the left answer on four and the right answer on four. The judge repeats each verdict in the same order. The gap between swapped and same-order disagreement is **+50 percentage points**.

The [selective file](../examples/reliability/selective.jsonl) replaces the second BA judgment with a refusal on just the eight side-sensitive tickets. That leaves **56 of 64 usable votes**. Only 32 contribute to the rates. The other 24 belong to eight tickets with just one usable BA vote each. Every remaining ticket has a gap of zero. Resampling these eight tickets always gives zero, too.

```sh
node scripts/reliability.js --demo selective --coverage --priority coverage
node scripts/reliability.js --demo complete --coverage
```

### Read the denominators

The `coverage` object uses the distinct prompt IDs present in the selected input. A prompt is **covered** if at least one case has two usable votes in each order. It is **fully covered** when all its cases qualify, **partial** if some qualify, and **missing** when none qualify. Every case records its `promptCoverage`. A prompt with no rows anywhere is invisible. Keep rows with pending or refused votes so the analysis can count them.

- `promptRate` is the fraction of prompt IDs covered. `usableRate` is the fraction of rows with a usable verdict. `includedVotes` counts usable judgments in qualifying cases and `excludedUsable` counts the rest.
- `ab` and `ba` show rows, usable judgments, refusals, skips, pending tasks and the remaining vote deficit by order. They pool across cases, using the lexicographically first model as A in each case. An order with no rows has a `null` usable rate.
- `needed` sums the additional usable votes required across **all** cases. `unassigned` counts slots with no recorded trial even if every refusal, skip and pending task had been usable. `missingWithRefusals` counts missing prompts with at least one refusal. A missing prompt can have several reasons for exclusion.
- `minimumToCover` sums the smallest deficit per **missing** prompt. It assumes all new judgments are usable and ignores file limits.

### Two sensitivity checks

The ranges below answer different questions about the **recorded prompt set**. Neither range carries a confidence level. The bootstrap interval describes sampling variability among covered prompts only.

| Question | How PairScope calculates the range | Selective example |
| --- | --- | ---: |
| How far could the overall gap move if wholly missing prompts had arbitrary results? | `extraRange` keeps the current mean for each covered prompt, including partial prompts. Each missing prompt can contribute any gap between −50 and +100 percentage points. | −25 to +50 pp |
| What gaps are possible if we retain every usable vote and fill each case just to the required counts? | `completionRange` enumerates the possible new verdicts in each deficient order. It averages the resulting case bounds within each prompt, then averages the prompt bounds equally. | 0 to +50 pp |

For the first check, if the sum of current prompt gaps is S and m of N prompts are missing, the endpoints in fractions are `(S − 0.5m) / N` and `(S + m) / N`. This deliberately discards any partial evidence on wholly missing prompts.

The lower limit follows from comparing distinct trials within each order. Let p and q be the proportions of the four verdicts in the two orders, with counts n and k of usable votes respectively. The gap equals

```text
½ Σᵢ (pᵢ − qᵢ)² − ½ [(1 − Σᵢ pᵢ²)/(n − 1) + (1 − Σᵢ qᵢ²)/(k − 1)].
```

With n votes, the sum of the squared proportions is at least 1/n because the integer counts each have square at least as large as the count. Each term in brackets is therefore at most 1/2 for at least two votes. Splitting two votes between the same two verdicts in each order achieves the lower limit of −1/2. Consistent but opposite winners achieve +1.

For the second check, the added verdicts can be A, B, tie or both bad. PairScope adds exactly the deficit in each order, holds existing verdicts fixed and leaves any excess repeats in place. For example, with A and A in AB and only B in BA, adding A in BA gives a gap of zero. Adding B gives +100 pp. The range covers both possibilities. Completing a partial prompt can change its mean, so the two checks need not nest. Neither predicts whether a new trial will also be refused. Extra retries on complete cases, changes to judge settings or newly added prompts change the question.

### Verify a recovery round

The next three commands schedule eight new BA trials, merge [synthetic returns](../examples/reliability/recovery.jsonl) matching that plan and inspect the updated coverage. The merged file keeps the original eight refusals. It contains 72 rows, 64 usable votes, all 16 tickets and a +50 pp gap. These returns demonstrate one possible outcome.

```sh
node scripts/reliability.js --demo selective --priority coverage --budget 8 --plan > desk-next.jsonl
node scripts/reliability.js examples/reliability/selective.jsonl --priority coverage --budget 8 \
  --returns examples/reliability/recovery.jsonl > desk-combined.jsonl
node scripts/reliability.js desk-combined.jsonl --coverage --budget 0
```

Generate the three example files independently with `--demo selective --rows`, `--demo complete --rows` and `--demo recovery --rows`. The first two represent alternative versions of the same trials and share IDs. The recovery file contains new IDs.

## Spend a follow-up budget

Use **Vote budget → Update → Download tasks**, or issue a plan from the original vote file. Each vote costs one unit. Reuse the same source, seed, budget and priority to verify a return.

```sh
node scripts/reliability.js votes.jsonl --budget 8 --plan > next.jsonl
node scripts/reliability.js votes.jsonl --budget 8 --returns next-completed.jsonl > combined.jsonl
node scripts/reliability.js combined.jsonl --budget 0 > updated.json
node scripts/reliability.js combined.jsonl --cases > private-review.jsonl
```

- The default `--priority cases` completes sparse cases first, cheapest first. A case with two AB judgments and one BA needs one BA. A case with no usable votes needs four trials.
- With `--priority coverage`, the planner first chooses the cheapest case for each wholly missing prompt, smallest deficit first. It then spends any remaining budget on the ordinary case queue. `plan.newPrompts` counts distinct newly covered prompt IDs if every scheduled task returns a usable verdict. The planner makes no assumption about which judges will refuse again.
- For remaining conflicts, issue one fresh trial in each order. Prioritize the larger of the two observed disagreement rates, highest first. Prompt and case IDs break ties. Consistent complete cases receive no new votes. Unspent units remain when no complete bundle fits. The budget ranges from 0 to 10,000 and defaults to 8.
- Reuse pending tasks in the needed orientation before creating new IDs. Shuffling affects only the order of the selected tasks. A zero-task plan produces an empty file.
- The planner reserves room for the longest allowed verdict on each task. If the combined rows would exceed the import limits, the planner skips that bundle and sets `plan.capacityLimited`. Split large files by whole prompt IDs before planning. With a browser judge filter, leave room for the other judges in the combined file.
- Return only completed rows. **Add results** or `--returns` accepts a subset of pending rows and tasks in the current plan. A previously answered ID, changed answer, altered metadata or unrecognized task is rejected. Combine returns for one plan before merging. After a partial merge, generate a fresh plan from the updated file.
- Retain the original analysis. Targeted follow-ups prioritize gaps and conflicts, which can change the mix of prompts and judgments. Use a preplanned independent batch for confirmation.

## Export and audit

The default `pairscope-reliability/v1` JSON report includes settings, summary rates and intervals, warnings, case-level counts, vote IDs and planned counts. Case IDs refer to the current report. Track individual decisions by their original trial IDs. States are `sparse`, `stable`, `order` (changes only across orders) and `unstable` (at least one within-order change).

Use `--coverage` to write a smaller `pairscope-coverage/v1` report with aggregate statistics, sensitivity ranges, planning counts and warnings. It omits individual cases, judge names and IDs.

**Export report** omits question and answer texts. IDs, version labels, model names, judge names and lengths can still reveal sensitive information. **Export review list** includes all matching cases across pages with full text and votes. The CLI `--cases` writes all cases to JSONL. Task, return and review files contain private material. Check exports before sharing.

```sh
node --test tests/reliability.test.js tests/reliability-oracle.test.js tests/reliability-coverage.test.js
```

The tests compare against direct enumeration of all 2,401 four-trial combinations, check completion bounds on 529 configurations, exercise unequal repeat counts and multiple judges, and verify prompt resampling, offline worker behavior and the CLI round trip.
