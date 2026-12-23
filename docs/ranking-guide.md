# Compare more than two models offline

Open PairScope in a modern browser and select **Rankings**. This workspace fits a model to pairwise judgments. It works independently of the two-answer **Compare** tab and the multi-reviewer **Panel**. No server or account is required.

![Relative model scores and head-to-head comparison of two fictional models](ranking.png)

## Try the six fictional models

The [downloadable example](../examples/ranking.jsonl) contains 540 synthetic judgments, three per prompt, on 180 prompts in three groups. These labels and judgments were [generated for teaching](../src/arena-demo.js). They have no bearing on any deployed model.

1. Start with **All groups**. Aster leads the table. Look at **Head to head** for Aster versus Orchid. Aster won 15 times, Orchid won 12 times and one judgment rejected both answers. Splitting this last judgment gives Aster 15.5 of 28 direct credits, or 55.4%.
2. The fitted share is about 57.5%. It uses the other matchups too. Its default paired 95% bootstrap interval spans roughly 49.0% to 65.8%. An interval spanning an even split is a reason for caution about the apparent lead.
3. Change **Group** to **Code**. Orchid leads on this selection. Choose **Reasoning** and Vela moves ahead. This example gives the models different strengths by design. Decide which tasks and weights matter before comparing results across groups.
4. Pick a score row to change the first model. Use the two model selectors to examine any connected pair. **Swap** reverses the comparison. Open **Position checks and model coverage** for prompt counts, rank intervals and presentation-side counts.

## Use your own judgments

**Load judgments** accepts one of the following inputs at a time.

- **One UTF-8 JSONL file.** Each line has a unique judgment ID, stable prompt ID, models in the displayed order, the outcome and an optional group. The file may contain up to 200,000 judgments on 50 models, at most 64 MiB. Only these fields are accepted. Use opaque IDs and omit sensitive text.
- **2–100 downloaded PairScope session JSON files.** Select all files at once, up to 16 MiB each and 32 MiB combined. Use **Download session** after each independent review. Votes made after reveal, skipped items and open items are excluded. The [session conversion guide](conversations.md) describes how exact prompt text forms clusters, and how to prepare several model pairs. The separate **Export judgments** format includes notes and different columns, so use the original session files here.

```jsonl
{"id":"v01","prompt":"p01","left":"Cedar","right":"Elm","winner":"right","group":"Code"}
{"id":"v02","prompt":"p01","left":"Elm","right":"Lime","winner":"tie","group":"Code"}
{"id":"v03","prompt":"p02","left":"Lime","right":"Cedar","winner":"both_bad","group":"Writing"}
```

Use one of `left`, `right`, `tie`, `both_bad` for the outcome. Keep the model names consistent across files. When several people judge the same prompt, reuse its prompt ID and issue a fresh judgment ID for each row. Prompt clusters affect uncertainty. Each retained judgment has equal weight in the fit, so repeated comparisons can also change the point estimates.

Finish any blind reviews before opening overlapping model names. When importing native sessions the app checks for identical prompts against the active blind comparison. It cannot make this check on a JSONL file with opaque IDs.

## Choose an analysis

- **Group** runs an independent fit on one slice. The browser lists up to 1,000 distinct groups. Use the [ranking CLI](ranking.md) for higher-cardinality slices. Blank group fields are invalid. Omit the field for ungrouped judgments.
- **Tie policy** splits both kinds of draw by default. **Skip both bad** keeps ordinary ties as half credit. **Wins only** excludes both kinds of draw. Counts under **Direct judgments** show all submitted outcomes in the selected sample, including rows excluded from the fit.
- **Prompt resamples** defaults to 500. Choose 2,000 for a more stable estimate of the interval endpoints. Use **Off** for point estimates alone. Set a positive integer seed, then leave the field to refit. Large imports may take time. **Cancel fit** lets you change settings and run again.
- **Export analysis** saves the current fit, settings, sample source, group selection if applicable, component diagnostics and direct counts for every matchup in that fit. The JSON includes model names and may identify a small group. It omits prompt IDs, individual judgments, answers and reviewer notes. Keep the original input separately to reproduce the results.

The ranking workspace uses a local worker and needs a browser that allows it. Use the CLI if local workers are disabled. No ranking import is saved in browser storage. **Clear data** removes the working copy. Replacing or resetting the active comparison clears imported rankings as well. If the **Compare** tab has its own saved session, that copy is managed separately.

## Interpret the chart

A point is a centered Bradley–Terry score in Elo units. Its horizontal line shows a 95% percentile interval from resampling prompt clusters. Larger scores indicate higher fitted preference. A model can have strong indirect support and few direct comparisons. Check the specific head-to-head estimate, the number of direct judgments and the opponents that connected those models.

The order of rows summarizes point estimates. Rank intervals can be wide and overlap. Intervals for individual scores do not supply a paired test. Examine the fitted share interval for a preselected pair. It includes the same prompts in each resampled fit for both competitors, which retains their dependence. Treat exploratory searches over many pairs and groups cautiously.

Disconnected components each have their own zero point. The interface restricts head-to-head choices to a single component. A tie policy that drops bridge comparisons can split an otherwise connected graph. Missing or unstable intervals and models with only wins or losses have explicit diagnostic messages. See the [full estimator and limitations](ranking.md).
