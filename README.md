# PairScope

Compare two language models without seeing their names until you decide to reveal them. PairScope shows two answers to the same prompt, records a preference, tie or skip, and exports one judgment per prompt. Everything runs in one browser tab.

[Download PairScope for offline use](https://github.com/CHALAI/pairscope/releases/latest/download/pairscope-1.0.0.html) · [Sample input](examples/sample.jsonl)

![PairScope blind comparison of two explanations of orbit](docs/preview.png)

## Try an eight-pair review

Open [index.html](index.html) in a modern browser. The included demo uses fictional model names and handcrafted responses. It works offline with no installation, account or API key.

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

Turn off single-key shortcuts from the shortcuts dialog. Shortcuts are suspended while a dialog is open.

## Interpreting results

A and B are display positions. Model shares use all preferences and ties as the denominator. Skips count toward review progress only. A single person's preferences on a selected prompt set do not establish general model quality. PairScope has no hosted backend, multi-reviewer coordination or statistical significance test. See [method and export fields](docs/method.md) for a worked example.

## Development

The page uses classic scripts so it can open from disk. [src/session.js](src/session.js) contains parsing, validation, assignment and aggregation. [src/app.js](src/app.js) handles browser interaction. The [demo pairs](src/demo.js) are also available as the downloadable JSONL fixture.

Run the tests from the project root with Node.js 22 or newer.

```sh
node --test tests/*.test.js
```

For a manual smoke test, import [the two-pair sample](examples/tiny.json). Vote for A once, download a session and reload the page. Import the downloaded session, verify the first answer stayed on the same side, then tie the second pair. The results should show 50% for A and 50% for ties. Reveal and check that the first exported winner equals the first row’s `left_model`.

## Build a portable HTML file

Run the following command from the project root with Node.js 22 or newer.

```sh
node scripts/build.js
```

Open `dist/pairscope-1.0.0.html` directly in a browser. This one file includes all scripts, styles, SVG artwork, demo data, the downloadable sample and the MIT license. Its content security policy allows the exact embedded script and style hashes. Rebuild after editing the source. To choose an output path, supply it as the first argument to the script.
