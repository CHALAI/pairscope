# Check a judge with four votes per prompt

Open [Judge check](https://chalai.github.io/pairscope/#reliability) or select **Judge check** in the downloaded HTML file. On a narrow screen the tab reads **Judge**. The browser analyzes local files and synthetic examples. It makes no model calls.

## See how missing votes affect the answer

Open the [missing votes demo](https://chalai.github.io/pairscope/#coverage) or select **Missing votes**. In this synthetic example a judge named Harbor compares support replies by Aspen and Birch. A prompt needs two usable votes per order on at least one case to count. A case holds the judge, prompt, rubric and answers fixed.

![With eight refusals the gap is zero on the covered tickets. Eight more votes could raise it to 50 percentage points.](coverage.png)

1. **With refusals** shows 56 usable votes out of 64 rows. Open **Counts by order and assumptions**. All 32 votes in AB are usable. In BA, eight refusals leave 24 of 32. Each affected ticket loses one required vote. The other three votes on that ticket cannot enter the estimate, so only 32 of the 56 usable votes count.
2. Choose **Inspect missing prompts** and open `ticket-109`. In AB, Aspen wins twice. In BA, Birch wins once and the judge refuses the second vote. If a fresh BA vote favors Aspen, this case has zero extra change. If it favors Birch, the case has 100 percentage points of extra change.
3. Switch to **All 64 votes**. The complete synthetic file contains verdicts for the eight trials where Harbor abstained. On all eight the preferred answer changes when the order changes. The overall gap rises from 0 to +50 percentage points (pp).
4. Return to **With refusals → Plan follow-ups**. Set **Vote budget** to 4, check **Cover missing prompts first** and select **Update → Try 4 example results**. Coverage reaches 12 of 16 prompts. The measured gap becomes +33.3 pp. The remaining four votes could move it to between +25 and +50 pp.

The preview uses prewritten synthetic decisions. It retains the refusals and adds new rows. **With refusals** resets the example. To exercise the file workflow, use **Load votes** with [selective.jsonl](../examples/reliability/selective.jsonl), keep the default budget of eight and choose **Add results** with [recovery.jsonl](../examples/reliability/recovery.jsonl). The combined output contains 72 rows and 64 usable votes. [complete.jsonl](../examples/reliability/complete.jsonl) is an alternative version of the original 64 trials with the same IDs. Open it separately.

### Read coverage on your own data

- **Covered prompts** counts prompt IDs with at least one qualifying case. If only some cases qualify, the prompt is partly covered. Use the review filters **Missing prompts**, **Partly covered prompts** or **Has a refusal** to see the evidence. Prompts missing from the file entirely cannot be counted. Keep pending, skipped and refused rows in the input.
- **Possible extra change after a swap** keeps the usable verdicts and varies just enough new votes to meet the repeat minimum in every case. For the initial example the range is 0 to +50 pp. The broader calculation in **Counts by order and assumptions** ignores partial evidence on wholly missing prompts and gives −25 to +50 pp. [See the assumptions](reliability.md#two-sensitivity-checks).
- **95% intervals** resample covered prompts only. With refusals, every covered ticket has the same gap of zero. Resampling them always gives zero, even though the missing tickets could change the conclusion.
- **Cover missing prompts first** schedules the fewest votes needed to qualify one case per missing prompt, then returns to the usual plan. The preview assumes every scheduled task returns a usable vote. A fresh refusal can leave a prompt missing.

## Try the same swap rate with two different judges

![The repeatable judge changes picks on 50% of comparisons across orders and never within an order. The prompt list shows the individual picks.](reliability.png)

1. Select **Repeatable judge**. In **Review prompts**, search for `q10` and open the water travel question. With A on the left and B on the right (AB), the judge picks B twice. In BA it picks A twice. Both times the judge favors the answer on the right.
2. Select **Variable judge**. Open the library question. The BA order now has one A vote and one B vote. These picks changed without moving either answer.
3. Compare the two charts. Across all 16 synthetic prompts, **both judges change verdicts on 50% of comparisons across orders**. Within the same order the repeatable judge changes verdicts 0% of the time and the variable judge 50%. Subtracting this baseline gives +50 and 0 percentage points (pp), respectively.
4. Expand **Side, length & other judges** and choose **Compare both example judges**. On identical material in the same order, the judges disagree 25% of the time. Choose a judge to recompute the check and the next round for that judge alone. Return to **All judges** for the cross-judge result.

The dots show the observed change rates. The thin lines show 95% intervals from 500 resamples of whole prompts. For the variable judge the interval for extra changes runs from −21.9 to +21.9 pp. A zero estimate leaves room for a meaningful difference. The examples illustrate arithmetic on constructed trials. They cannot tell you how a real judge will behave.

Download the [repeatable votes](../examples/reliability/repeatable.jsonl) and [variable votes](../examples/reliability/variable.jsonl) separately. Their trial IDs overlap. The browser gives them separate judge labels and unique IDs when comparing both examples.

## Use your own pairs

Already have repeated votes? Skip to **Load votes** below. A single decision per prompt cannot distinguish ordinary variation from a change after a swap.

1. **Create tasks → Choose pairs.** Try [these 16 answer pairs](../examples/reliability/pairs.jsonl) or supply a UTF-8 JSON array or JSONL file. Give each question a stable ID. Here is a complete one-pair file.

   ```json
   [{
     "id": "fruit",
     "prompt": "Name a fruit.",
     "model_a": "Cedar",
     "answer_a": "Pear",
     "model_b": "Elm",
     "answer_b": "Mango"
   }]
   ```

2. **Set Judge and Version.** Identify the reviewer and the exact judging setup, including the rubric. Use different judge IDs for different reviewers. The seed controls the shuffled schedule. Choose **Download tasks** to save `pairscope-judge-tasks.jsonl`. Each prompt appears twice per order.
3. **Run the tasks independently.** Show the judge the same rubric and prompt, followed by `answer_left` and `answer_right` in that order. Hide the model names and past decisions. Start each trial with fresh state and disable response caching. Fill only `winner` with `left`, `right`, `tie`, `both_bad`, `refusal` or `skip`. Keep unanswered rows as JSON `null`.
4. **Load votes → Choose votes → Open check.** Open the completed file. If your active blind comparison overlaps, finish it and reveal its models in **Results** first. One case needs at least two usable votes in each order with unchanged content, judge and versions. Refusals, skips and pending rows do not qualify. A dash means the estimate is unavailable.
5. **Review prompts.** Filter by **Changes on swap only**, **Changes on repeat** or **Insufficient votes**. A and B follow the model labels, with A assigned to the first label in lexical order. The compact list shows up to two votes in each order. T means tie, × means both bad, R means refusal, S means skip and … means pending. Open a row to read the actual responses and verdicts.

## Allocate and verify one follow-up round

Under **Next evaluation round**, set **Vote budget** and choose **Update**. With the repeatable example and five votes, the plan spends four votes on two conflicting cases. One unit remains because another balanced repeat needs two votes. Missing votes take priority over extra repeats. **Show planned cases** filters the review list.

Choose **Download tasks** and collect fresh decisions. Save the original votes and report. Return completed rows from one plan together, changing only `winner`. Keep the same source file, judge selection, priority and budget. Choose **Add results → Choose votes → Download & open**. PairScope verifies IDs and task contents, fills pending rows and appends new trials. The downloaded `pairscope-judge-combined.jsonl` preserves other judges even when the plan covered just one. After any partial return, generate a fresh plan.

Targeted repeats favor questions with gaps or conflicts. Treat the updated check as exploratory. For confirmation, collect an independent batch chosen before seeing the results.

## Save only what you need

- **Export coverage** saves `pairscope-coverage.json` with aggregate counts, rates, ranges, settings and the plan totals. It omits names, IDs, text and individual cases. Small groups may still be recognizable.
- **Export report** saves `pairscope-judge-report.json` for the chosen judges, regardless of review filters. It includes IDs, model names, versions, counts, rates and intervals. It omits prompt and answer text. On mobile this control is at the bottom of the page.
- **Export review list** saves `pairscope-judge-review.json` with all matching cases across pages, including full prompts, answers and individual votes. Review files, tasks, returns and combined votes can contain private material.
- **Clear data** removes the current judge check from the tab. Closing the tab also discards the working copy. Downloaded files remain on your device.

The input and combined files must fit 32 MiB and 50,000 vote rows. The pair limit is 12,500 before expansion. For larger sets, keep every trial for a given prompt together when splitting files. See the [full schema, command-line workflow and estimation details](reliability.md) for version fields, prompt weighting, intervals and limitations.
