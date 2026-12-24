# Check whether display order affects a ranking

Open **Rankings → Position check** in PairScope. The check uses the judgments, group, tie policy, resample count and seed already selected in **Scores**. Switch between the two views without reloading your file.

![PairScope shows a fitted left share of 45.2% and a 0.69 percentage point change for Orchid against Vela.](order.png)

## Follow one comparison

Start with the [fictional example](../examples/ranking.jsonl) and **All groups**. Keep the default tie policy, 500 prompt resamples and seed 73129.

1. **Read the votes.** Left won 188 of 425 decisive votes (44.2%). Giving half credit for each of the 115 draws raises the left share to 45.5% of the 540 judgments.
2. **Account for who appeared on each side.** The fitted left share for two equally strong models is 45.2%. Its 95% interval runs from 41.5% to 48.8%. The [example generator](../src/arena-demo.js) gives neither side a bonus. A sample can still suggest a preference by chance.
3. **Open Orchid vs Vela.** Orchid appeared on the left 20 times and on the right 17 times. The standard estimate gives Orchid 51.19% of the credit. Averaging the fitted predictions for the two display orders gives 51.88%. The change is +0.69 percentage points (pp). Its paired interval spans −0.15 to +2.05 points, so even the direction of that change is uncertain.
4. **Choose Vela under First model.** This shows its five opponents with Vela listed first. The change against Orchid becomes −0.69 points. The paired interval reverses too. The model selector changes only the display.
5. **Set Group to Code.** The check now uses 180 judgments on 60 prompts. The estimated left share at equal strength is 45.7% with an interval from 39.3% to 53.0%. Return to **Scores** to inspect the same group.

Each connected set of models gets a separate fit. Open **Model positions, ranks and resampling** to see assignments after filtering, changes in rank and how many resamples were usable. If model and side cannot be separated, balanced estimates appear as dashes. Collect fresh judgments with the same pair in both orders.

## Inspect repeated matchups

The example shows all 15 model pairs in both orders across different prompts. No pair appeared in both orders **on the same prompt**. This is why **Left credit on repeated matchups** is blank even though the fitted position estimate is available.

To see a direct repeat, choose **Load judgments** and select the three [sample sessions](../examples/panel/) together. Choose **Open rankings** and switch to **Position check** if necessary. Four of eight prompts showed Heron and Linden both ways. Those 12 judgments yield 46.9% left credit after giving each order equal weight within a prompt and then averaging across the four prompts. The interval spans 12.5% to 78.1%. Different people can judge each order. You cannot infer that any one person switched preferences.

For your own [judgment file](ranking-guide.md#use-your-own-judgments), record the actual displayed order and a fresh judgment ID for every vote. Preserve prompt IDs across repeats. To test position, keep the answers and rubric fixed and randomize which order is shown first. Duplicating a vote with the columns reversed creates misleading evidence.

## Save or reproduce the check

**Export check** saves `pairscope-order.json` with all matchups for the chosen group, including those hidden by **First model**. It contains model names, group selection, settings and aggregates. Prompt IDs, individual judgments, answers, notes and filenames stay out of the report. Small groups may still be recognizable. **Clear data** drops the working copy from Rankings.

From a checkout with Node.js 22 or newer, run the following commands and open `order.html` locally. The standalone report needs no scripts or network access. Expand any matchup to see its counts and intervals.

```sh
node scripts/order.js examples/ranking.jsonl --html > order.html
node scripts/order.js examples/ranking.jsonl --group Code > code-order.json
```

See the [method, CLI options and limitations](order.md) for details on repeated matchups, indirect estimates, resampling and confounding.
