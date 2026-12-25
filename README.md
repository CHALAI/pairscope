# PairScope

**Check whether a judge changes its verdict when answers switch places.** Compare answers blind, inspect disagreements and plan fresh votes in one offline HTML file. No account, server or model API is needed.

**[Try the missing votes demo](https://chalai.github.io/pairscope/#coverage)** · [Compare two judges](https://chalai.github.io/pairscope/#reliability) · [Run a blind review](https://chalai.github.io/pairscope/) · **[Download PairScope 1.5.0](https://github.com/CHALAI/pairscope/releases/download/v1.5.0/pairscope-1.5.0.html)** · [Use your own votes](docs/reliability-guide.md)

## Can eight missing votes hide half the prompts?

A fictional judge rates answers to 16 support tickets twice in each order. It refuses the last vote on eight tickets. That leaves **56 of 64 usable votes**, but only **8 of 16 tickets** have enough repeats to count. On those eight, the judge never changes its verdict.

[![Eight prompts are left out. Completing the missing votes could move the gap from 0 to +50 percentage points.](docs/coverage.png)](https://chalai.github.io/pairscope/#coverage)

1. Select **All 64 votes**. The judge changes winners after a swap on every ticket that the refusals hid. The gap between swapped and same-order disagreement rises from **0 to +50 percentage points**.
2. Choose **With refusals → Plan follow-ups**. Set **Vote budget** to 4 and choose **Update → Try 4 example results**. The scripted results bring 12 tickets into the check. Four still need a vote.
3. Open **Counts by order and assumptions**. The possible range now spans +25 to +50 points. It varies the remaining missing decisions. The 95% interval measures sampling uncertainty among the covered tickets only.

[Observed votes](examples/reliability/selective.jsonl) · [Complete example](examples/reliability/complete.jsonl) · [Eight follow-up results](examples/reliability/recovery.jsonl) · [How the ranges work](docs/reliability.md#could-missing-votes-hide-a-change)

From a source checkout, these commands produce the aggregate report and a four-vote follow-up plan.

```sh
node scripts/reliability.js --demo selective --coverage
node scripts/reliability.js --demo selective --budget 4 --priority coverage --plan > next.jsonl
```

## Did the judge change its mind because we swapped the answers?

Switch between **Repeatable judge** and **Variable judge**. Each synthetic judge gives the left answer half the votes. Both change winners on 50% of comparisons across orders. Ask again in the **same** order and the first judge never switches, while the second switches half the time. The estimated extra disagreement after a swap is **+50 vs 0 percentage points**.

[![Repeat and swap disagreement with intervals, individual votes and a follow-up budget](docs/reliability.png)](https://chalai.github.io/pairscope/#reliability)

Open a prompt to inspect the four votes. Use **Load votes** with [example judgments](examples/reliability/repeatable.jsonl) or choose **Create tasks** to prepare repetitions for your own answer pairs. Set a vote budget and download follow-up tasks. Run those tasks with your judge separately. PairScope never calls a model.

```sh
node scripts/reliability.js --demo repeatable
node scripts/reliability.js --demo variable --budget 8 --plan > follow-up.jsonl
```

The [method](docs/reliability.md) compares winners by answer identity and resamples prompts. A [simulation](experiments/reliability/) shows how cached verdicts and selective refusals can distort the difference. Inspect repeat coverage before interpreting it as an order effect.

[Position check](docs/order-guide.md) · [Rankings](docs/ranking-guide.md) · [Team reviews](docs/panel.md) · [Held-out validation](docs/validation.md)

## Does showing an answer first matter?

Open the downloaded file and select **Rankings → Position check**. In the fictional example, the left answer won 44.2% of decisive votes. After accounting for which models appeared on each side, the fitted left share for equally strong models is 45.2%. The [example generator](src/arena-demo.js) gives neither side an advantage. A sample can still suggest one by chance.

Open **Orchid vs Vela**. Giving each display order equal weight moves Orchid’s estimated share from 51.19% to 51.88%. This is the largest change among the 15 matchups. Its 95% interval runs from −0.15 to +2.05 percentage points, so the direction remains uncertain.

![PairScope compares standard and balanced shares for Orchid against Vela](docs/order.png)

For a direct check, the same two models must appear in both orders **on the same prompt**. The ranking example has no such repeats. Use **Load judgments** to open the [three sample sessions](examples/panel/) together and see four repeated matchups. Follow the [position check guide](docs/order-guide.md) to try a different group, reverse a matchup or export the results.

## What changes when you filter by task?

In **Rankings → Scores**, choose **Restore example** if you loaded your own files. Under **All groups**, Aster has an estimated 57.5% share against Orchid, with a 95% interval of about 49.0–65.8%. Switch the group to **Code** and Aster’s estimate falls to 29.1%. For **Writing** it rises to 67.4%. The mix of tasks matters. [View the score chart](docs/ranking.png).

- **Compare** shuffles answers for a blind review. Start with [eight prompts](examples/sample.jsonl).
- **Panel** aligns [independently shuffled sessions](examples/panel/) and shows where the reviewers disagree.
- **Rankings** accepts [a JSONL file](examples/ranking.jsonl) or 2–100 sessions. Fit up to 50 models, inspect each matchup, change the tie policy and export the estimates. Disconnected sets of opponents get separate rankings.

## Check position and test predictions from the command line

Run these commands in a source checkout with Node.js 22 or newer. They fit the example judgments, check display order and test predictions on held-out prompts. Open `order.html` and `validation.html` locally. The validation compares the ranking against three baselines.

```sh
node scripts/rank.js examples/ranking.jsonl --seed 73129 --resamples 2000 > ranking.json
node scripts/order.js examples/ranking.jsonl --html > order.html
node scripts/validate.js examples/ranking.jsonl --fraction 0.2 --html > validation.html
```

[Convert session files](docs/conversations.md) · [Input format and estimation](docs/ranking.md) · [Order estimates and limitations](docs/order.md) · [Test on later votes](docs/validation.md) · [Data handling](docs/privacy.md)

## What happened when MT-Bench answers switched places?

In a [reanalysis of 4,796 historical MT-Bench comparisons](experiments/position/), a GPT-4 judge saw each pair of answers in both orders. The first position received **52.62%** of the credit on the first turn and **49.52%** on the follow-up, counting ties as half. Despite the near-even split, the judge picked different models after the swap in 206 of 2,399 follow-up comparisons. The first position won twice in 105 of them and the second position won twice in 101.

Across 2,396 comparisons with valid results on both turns, first-position credit fell by 3.10 percentage points (95% interval 1.70–4.49). The follow-up changes the task, answer text and context. With one historical judge and no repeats in the same order, we cannot separate the effect of position from ordinary variation in judgments.

[First-turn report](https://github.com/CHALAI/pairscope/releases/download/v1.5.0/turn1.html) · [Follow-up report](https://github.com/CHALAI/pairscope/releases/download/v1.5.0/turn2.html) · [Aggregate results](experiments/position/results.json)

## Two tests on historical Arena votes

| Question | Result | Explore offline |
| --- | --- | --- |
| [Can we infer a missing matchup?](experiments/arena/) | With each pair held out in turn, mean absolute share error was 4.51 percentage points for the ranking and 5.50 for pooled odds. | [Compare 28 pairs](https://github.com/CHALAI/pairscope/releases/download/v1.2.0/arena-study.html) |
| [Can we predict next month’s votes?](experiments/transfer/) | On 1,479 August ballots, the ranking beat an even split. Its advantage over two empirical baselines remained uncertain. | [Inspect the forecast](https://github.com/CHALAI/pairscope/releases/download/v1.2.0/august-validation.html) |

These use different historical model sets, holdout designs and metrics. Each study includes data preparation, aggregate results, limitations and reproduction commands.

![Comparing the votes of three fictional reviewers in the PairScope panel](docs/panel.png)

## Inspect disagreement in one minute

Open the downloaded HTML and select **Panel → Try three reviewers**. The panel uses fictional responses and votes. Choose **Split decisions**, then open the lobby sign prompt. The first two reviewers each preferred the answer shown on the left, yet chose different models. Inspect their notes alongside the order each reviewer saw.

The example includes 20 blind judgments, one skip, one decision after reveal, one unanswered item and one unassigned item. The two models differ by 27.1 percentage points in average preference, with an interval spanning zero. Seven prompts have at least two blind judgments. Reviewers disagree on three of those prompts.

## Run a team review

For independent shuffles, follow these steps. To guarantee both orders for every prompt, [prepare two opposite assignments](docs/counterbalance.md) before distributing files.

1. Give each person the same [prompt file](examples/sample.jsonl). Have them start independently via **Import set**. Ask reviewers to agree on a criterion before judging.
2. Collect one **Download session** JSON file from each reviewer. A session contains model identities, prompts, answers and notes. Use a private channel to share it.
3. After blind judging is complete, select **Panel → Load sessions**. Choose 2–20 files together, check the file order and open the panel. You can inspect each disagreement and filter by prompt or ID.
4. Select **Export panel JSON** for all decisions, coverage counts and statistics. This export excludes the original answers, prompt text and notes.

You can also analyze the three shipped sessions from the project root with Node.js 22 or newer.

```sh
node scripts/panel.js examples/panel/*.json > panel-report.json
```

See [how sessions are reconciled](docs/panel.md) for partial assignments, duplicate checks, ties, blind voting and the output schema.

### Give two reviewers opposite answer positions

[Reviewer 1](https://github.com/CHALAI/pairscope/releases/download/v1.5.0/reviewer-1.json) · [Reviewer 2](https://github.com/CHALAI/pairscope/releases/download/v1.5.0/reviewer-2.json)

Try these two ready-to-import sessions with eight original practice questions. They use different prompts from the built-in blind review. Open the returned files together in a fresh copy of PairScope using **Panel → Load sessions → Open panel**. If a real assignment overlaps a blind review still in progress, finish that review before opening the panel.

To generate [two counterbalanced sessions](docs/counterbalance.md), run this command from a checkout with Node.js 22 or newer. Choose a new directory in a private location.

```sh
node scripts/counterbalance.js examples/review-round.jsonl review-round --seed 73129
```

Give each reviewer only their own `reviewer-1.json` or `reviewer-2.json`. Keep `manifest.private.json` with the organizer. Each reviewer sees each model on the left four times in this eight-prompt example. The two reviewers see opposite orders on every prompt.

Have reviewers use **Import set** to open their assigned files and **Download session** to return their work privately. **Reset** reshuffles positions. Open both returned files together in **Panel** to compare decisions or **Rankings → Position check** to inspect repeats. A disagreement between two people cannot tell you whether either person would switch their own vote.

## Why resample prompts?

Four reviewers judging the same 40 prompts provide 160 votes. Counting the votes as independent can make an interval look too precise. In 1,000 **simulated** panels with a within-prompt score correlation of 0.50, nominal 95% intervals covered the true margin **77.2%** of the time when resampling votes and **93.1%** when resampling prompts. PairScope keeps all judgments about a prompt together.

[How prompt correlation affects interval coverage](experiments/README.md) · [Coverage chart](experiments/coverage.svg) · [Raw simulation summaries](experiments/coverage.json)

## Try an eight-pair review

![Two explanations of orbit in the blind review screen](docs/preview.png)

Open the downloaded HTML, or open [index.html](index.html) from a local checkout in a modern browser. The included demo uses fictional model names and handcrafted responses. It works offline with no installation, account or API key.

1. Read the first prompt. Press **N** and save a short note about what makes an explanation useful for a ten-year-old.
2. Press **1** or **2** to choose an answer, **T** for a tie or **S** to skip. Each decision advances to the next unanswered pair.
3. Use **Browse** to revisit a pair, filter skips or find your notes. Choosing again replaces your previous vote.
4. Open **Results** to inspect position preferences. Finish any remaining blind judgments before you select **Reveal models**.
5. Select **Export judgments** to download JSONL. The export identifies each model and records the displayed order, winner and note. To load a review into Panel or Rankings, use **Download session** instead.

For a consistent browser storage location, serve this directory on loopback with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). Keep the same address and port when returning to a saved session.

## Bring your own comparisons

Choose **Import set**, select a local UTF-8 file and review the validation result before selecting **Open set**. Opening a set replaces the current session. The file can be a [JSON array](examples/tiny.json), a single object or [JSON Lines](examples/sample.jsonl) with one object per line.

```json
{
  "id": "commute-1",
  "prompt": "A bike covers six miles in half an hour. What is its average speed?",
  "model_a": "North",
  "answer_a": "12 mph, since 6 divided by 0.5 is 12.",
  "model_b": "South",
  "answer_b": "It travels 6 miles per hour."
}
```

- Keep the same two distinct model names in the same order across the file. When you import raw comparisons, PairScope randomizes the display positions. Importing a saved session preserves its assignments.
- Use nonempty strings. The optional `id` must be unique. Without one, PairScope uses the one-based row number as a string. Supply IDs if you will reorder the data or join exports back to it.
- Limits are 2,000 rows, 16 MiB per file and 8 MiB of normalized pair data. Prompts and answers allow 100,000 UTF-16 code units each. IDs allow 128 and model names 100. Extra fields are ignored.
- Text appears literally with line breaks preserved. Remove model signatures or identifying phrases before importing if blinding matters.

## Keep or move your work

Progress lives in memory by default. Closing or refreshing the page discards unsaved reviews.

| Control | What it stores |
| --- | --- |
| Save in browser | One local session with every prompt, answer, model name and review. Switch off to remove it. |
| Download session | A portable JSON snapshot with the input data, seed, current position, judgments, notes and reveal state. Open it via **Import set** to resume. |
| Export judgments | JSONL for analysis after reveal. Contains identifiers, model names, notes and outcomes. Excludes prompts and answers. |

Session files contain model names even during a blind review. Read the [privacy notes](docs/privacy.md) before using sensitive data.

## Keyboard controls

| Keys | Action |
| --- | --- |
| **1**, **2** | Prefer A or B |
| **T**, **S** | Tie or skip |
| **←**, **→** | Browse without changing a vote |
| **N**, **G** | Write a note or browse pairs |
| **?**, **Esc** | Show shortcuts or dismiss a dialog |

You can turn off single-key shortcuts in the shortcuts dialog. They are suspended in Panel, Rankings, Judge check and open dialogs.

## Interpreting results

In **Compare**, A and B are display positions. On narrow screens A appears first. In **Judge check**, the letters follow the models across display orders. In **Results**, model shares use all preferences and ties as the denominator. Skips count toward review progress only. A single person's preferences on a selected prompt set do not establish general model quality. Reviewers exchange files manually. PairScope reports descriptive agreement and an exploratory interval. It cannot establish whether a particular model is better for every audience. See [method and export fields](docs/method.md) for a worked example.

## Development

The page uses classic scripts so it can open from disk. [src/session.js](src/session.js) contains parsing, validation, assignment and aggregation. [src/app.js](src/app.js) handles individual reviews. The browser and CLI share the engines for [session reconciliation](src/panel.js), [ranking](src/arena.js), [position checks](src/order.js) and [judge reliability](src/reliability.js). The [demo pairs](src/demo.js) are also available as the downloadable JSONL fixture.

Run the tests from the project root with Node.js 22 or newer.

```sh
node --test tests/*.test.js experiments/*.test.js experiments/*/*.test.js
```

For optional browser tests, run `node tests/reliability-browser.cjs` in an environment with `playwright-core` and Chromium. Set `CHROMIUM_PATH` to use an existing Chromium executable. The test checks the source page and a fresh portable build at desktop and mobile widths.

For a manual smoke test, import [the two-pair sample](examples/tiny.json). Vote for A once, download a session and reload the page. Import the downloaded session, verify the first answer stayed on the same side, then tie the second pair. The results should show 50% for A and 50% for ties. Reveal and check that the first exported winner equals the first row’s `left_model`.

## Build a portable HTML file

Run the following command from the project root with Node.js 22 or newer.

```sh
node scripts/build.js
```

Open `dist/pairscope-1.5.0.html` directly in a browser. This one file includes all scripts, styles, SVG artwork, demo data, the downloadable sample and the MIT license. Its content security policy allows the exact embedded script and style hashes. Rebuild after editing the source. To choose an output path, supply it as the first argument to the script.

## License

[MIT](LICENSE). Include the copyright and license notice in redistributed copies or substantial portions of the software.
