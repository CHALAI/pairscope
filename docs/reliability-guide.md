# Check a judge with four votes per prompt

Open [Judge check](https://chalai.github.io/pairscope/#reliability) or select **Judge check** in the downloaded HTML file. On a narrow screen the tab reads **Judge**. The browser analyzes local files and synthetic examples. It makes no model calls.

![The repeatable judge changes picks on 50% of comparisons across orders and never within an order. The prompt list shows the individual picks.](reliability.png)

## Try the same swap rate with two different judges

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

Choose **Download tasks** and collect fresh decisions. Save the original votes and report. Return completed rows from one plan together, changing only `winner`. Keep the same source file, judge selection and budget. Choose **Add results → Choose votes → Download & open**. PairScope verifies IDs and task contents, fills pending rows and appends new trials. The downloaded `pairscope-judge-combined.jsonl` preserves other judges even when the plan covered just one. After any partial return, generate a fresh plan.

Targeted repeats favor questions with gaps or conflicts. Treat the updated check as exploratory. For confirmation, collect an independent batch chosen before seeing the results.

## Save only what you need

- **Export report** saves `pairscope-judge-report.json` for the chosen judges, regardless of review filters. It includes IDs, model names, versions, counts, rates and intervals. It omits prompt and answer text. On mobile this control is at the bottom of the page.
- **Export review list** saves `pairscope-judge-review.json` with all matching cases across pages, including full prompts, answers and individual votes. Review files, tasks, returns and combined votes can contain private material.
- **Clear data** removes the current judge check from the tab. Closing the tab also discards the working copy. Downloaded files remain on your device.

The input and combined files must fit 32 MiB and 50,000 vote rows. The pair limit is 12,500 before expansion. For larger sets, keep every trial for a given prompt together when splitting files. See the [full schema, command-line workflow and estimation details](reliability.md) for version fields, prompt weighting, intervals and limitations.
