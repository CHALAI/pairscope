# PairScope

**Compare model answers blind, resolve disagreements and check whether the ranking predicts new votes.** PairScope runs offline in one HTML file. No account, server or model API is needed.

**[Download PairScope 1.2.0](https://github.com/CHALAI/pairscope/releases/download/v1.2.0/pairscope-1.2.0.html)** · [Rankings guide](docs/ranking-guide.md) · [Team reviews](docs/panel.md) · [Held-out validation](docs/validation.md)

![Six fictional models and a selected head-to-head comparison](docs/ranking.png)

## What changes when you filter by task?

Open **Rankings** in the downloaded app. The fictional example gives Aster an estimated 57.5% share against Orchid, with a 95% interval of about 49.0–65.8%. Switch the group to **Code** and Aster’s estimate falls to 29.1%. For **Writing** it rises to 67.4%. The mix of tasks matters.

- **Compare** shuffles answers for a blind review. Start with [eight prompts](examples/sample.jsonl).
- **Panel** aligns [independently shuffled sessions](examples/panel/) and shows where the reviewers disagree.
- **Rankings** accepts [a JSONL file](examples/ranking.jsonl) or 2–100 sessions. Fit up to 50 models, inspect each matchup, change the tie policy and export the estimates. Disconnected sets of opponents get separate rankings.

## Check predictions with your own data

Run these commands in a source checkout with Node.js 22 or newer. The first fits the example judgments. The second reserves whole prompts, fits on the remaining votes and compares predictions against three baselines. Open `validation.html` locally.

```sh
node scripts/rank.js examples/ranking.jsonl --seed 73129 --resamples 2000 > ranking.json
node scripts/validate.js examples/ranking.jsonl --fraction 0.2 --html > validation.html
```

[Convert session files](docs/conversations.md) · [Input format and estimation](docs/ranking.md) · [Test on later votes](docs/validation.md) · [Data handling](docs/privacy.md)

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

1. Give each person the same [prompt file](examples/sample.jsonl). Have them start independently via **Import set**. Ask reviewers to agree on a criterion before judging.
2. Collect one **Download session** JSON file from each reviewer. A session contains model identities, prompts, answers and notes. Use a private channel to share it.
3. After blind judging is complete, select **Panel → Load sessions**. Choose 2–20 files together, check the file order and open the panel. You can inspect each disagreement and filter by prompt or ID.
4. Select **Export panel JSON** for all decisions, coverage counts and statistics. This export excludes the original answers, prompt text and notes.

You can also analyze the three shipped sessions from the project root with Node.js 22 or newer.

```sh
node scripts/panel.js examples/panel/*.json > panel-report.json
```

See [how sessions are reconciled](docs/panel.md) for partial assignments, duplicate checks, ties, blind voting and the output schema.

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
5. Select **Export judgments** to download JSONL. The export identifies each model and records the displayed order, winner and note.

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

- Keep the same two distinct model names in the same order across the file. PairScope randomizes the displayed order of each pair independently.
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

Turn off single-key shortcuts from the shortcuts dialog. Shortcuts are suspended in the reviewer panel and while any dialog is open.

## Interpreting results

A and B are display positions. Model shares use all preferences and ties as the denominator. Skips count toward review progress only. A single person's preferences on a selected prompt set do not establish general model quality. Reviewers exchange files manually. PairScope reports descriptive agreement and an exploratory interval. It cannot establish whether a particular model is better for every audience. See [method and export fields](docs/method.md) for a worked example.

## Development

The page uses classic scripts so it can open from disk. [src/session.js](src/session.js) contains parsing, validation, assignment and aggregation. [src/app.js](src/app.js) handles individual reviews. The browser and CLI share [src/panel.js](src/panel.js) for session reconciliation and statistics. The [demo pairs](src/demo.js) are also available as the downloadable JSONL fixture.

Run the tests from the project root with Node.js 22 or newer.

```sh
node --test tests/*.test.js experiments/*.test.js experiments/arena/*.test.js experiments/transfer/*.test.js
```

For a manual smoke test, import [the two-pair sample](examples/tiny.json). Vote for A once, download a session and reload the page. Import the downloaded session, verify the first answer stayed on the same side, then tie the second pair. The results should show 50% for A and 50% for ties. Reveal and check that the first exported winner equals the first row’s `left_model`.

## Build a portable HTML file

Run the following command from the project root with Node.js 22 or newer.

```sh
node scripts/build.js
```

Open `dist/pairscope-1.2.0.html` directly in a browser. This one file includes all scripts, styles, SVG artwork, demo data, the downloadable sample and the MIT license. Its content security policy allows the exact embedded script and style hashes. Rebuild after editing the source. To choose an output path, supply it as the first argument to the script.

## License

[MIT](LICENSE). Include the copyright and license notice in redistributed copies or substantial portions of the software.
