# Give two reviewers opposite answer positions

Use this when two people will independently judge the same two models. On every row, the answer one reviewer sees on the left appears on the right for the other. Each person sees each model on the left equally often, within one assignment for an odd number of rows. The prompt sequence stays the same.

## Prepare a round

[Reviewer 1](https://github.com/CHALAI/pairscope/releases/download/v1.3.1/reviewer-1.json) · [Reviewer 2](https://github.com/CHALAI/pairscope/releases/download/v1.3.1/reviewer-2.json)

Try these two ready-to-import sessions with eight original practice questions. They use different prompts from the built-in blind review. Open the returned files together in a fresh copy of PairScope using **Panel → Load sessions → Open panel**. If a real assignment overlaps a blind review still in progress, finish that review before opening the panel.

From the checkout with Node.js 22 or newer, choose a **new directory** in a private location. The parent directory must already exist. This command uses the eight fictional prompts.

```sh
node scripts/counterbalance.js examples/review-round.jsonl review-round --seed 73129
```

| File in `review-round` | Who gets it |
| --- | --- |
| `reviewer-1.json` | First reviewer only |
| `reviewer-2.json` | Second reviewer only |
| `manifest.private.json` | Organizer only. Maps `generatedId` back to `sourceId` and records both session seeds and assignment counts. |

Each reviewer gets eight unjudged pairs in a native `pairscope/v1` session. In this example, each sees Juniper on the left four times. Give both reviewers the same rubric and the reviewer instructions below. Ask them to work separately.

**Protect all three files.** The interface hides names while judging. The JSON contains model names in plain text, and an answer can identify its author. Remove signatures beforehand. Share sessions only with trusted reviewers who can receive the underlying material. Keep the organizer's mapping separate. Review the [privacy notes](privacy.md) before collecting feedback.

## Instructions for reviewers

1. Open PairScope. Save any prior work, then select **Import set**, choose your assigned JSON file and check that it shows zero reviewed. Select **Open set**.
2. Judge the pairs in **Compare**. Use **Download session** to save progress and **Import set** to resume from that snapshot. **Reset** reshuffles positions and breaks this assignment.
3. Keep names hidden. Return one final **Download session** file privately to the organizer. It includes your notes. You can download without revealing models. **Export judgments** produces a different format that cannot be opened as a session.

## Reconcile the returned files

Keep the two returned snapshots separate from the originals. Both downloads can be named `pairscope-session.json`. In this example the organizer has saved them as `returned-1.json` and `returned-2.json`.

- Open **Panel → Load sessions** with both returned files. Panel aligns the shared IDs and compares model identities. If both people chose the same model, they chose opposite screen sides. If both chose the left side, they preferred different models.
- Load both files together in **Rankings → Position check** to inspect repeated matchups. With eight distinct prompts and two complete blind reviews, the repeat count should be eight. Skips, unanswered rows and votes made or edited after reveal are excluded. Changing the tie policy can remove more votes.

The CLI workflow produces the same analyses. Use fresh output paths so redirection preserves earlier reports.

```sh
node scripts/panel.js returned-1.json returned-2.json > panel.json
node scripts/conversations.js returned-1.json returned-2.json > blind.jsonl
node scripts/order.js blind.jsonl --html > position.html
```

Panel reports generated IDs. Use the manifest to find the source rows. The [converter](conversations.md) creates its own prompt IDs from exact prompt text. If multiple rows share identical prompt text, Panel keeps distinct IDs while Rankings pools their votes. The generator warns about repeats. Use one fixed pair of answers per distinct prompt for the clearest [position check](order.md). Opposite assignments cannot isolate a reviewer's own change of mind. Reviewer preferences, omissions and task mix can all affect the result.

## Input and reproducibility

- Supply raw UTF-8 [comparison JSON Lines](../README.md#bring-your-own-comparisons), one object per line with `prompt`, `model_a`, `model_b`, `answer_a`, `answer_b` and optional `id`. Keep the two model labels in the same order throughout. Omitted IDs become one-based row numbers. The manifest uses the normalized source IDs. Saved sessions are rejected. Extra source metadata and prior decisions never populate reviews.
- Limits are 1–2,000 pairs, 16 MiB of input and 8 MiB of normalized pairs both before and after ID replacement. The script checks model labels against Rankings and validates both fresh sessions before writing. It refuses an existing destination, even an empty directory.
- Choose a seed from 1 through 2147483646. The default is 73129. The same input, row order, code version and seed reproduce the same round. Use a fresh seed for a new round. Keep the two outputs of each round together. Reusing a seed duplicates session identities.
- The two session seeds are the requested seed and that seed plus 2147483647. The script shuffles a balanced list of target positions with a seeded generator. For each row, it tries opaque IDs until the native `PairScope.sides` function returns the target orientation in the first session and its reverse in the second. The shared generated ID preserves Panel alignment. Editing IDs or seeds can change which answer a vote refers to.

Run `node --test tests/counterbalance.test.js` to exercise restoration, assignment balance, deliberate agreements and disagreements, exclusions, size limits and safe output handling.
