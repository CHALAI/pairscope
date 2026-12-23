# How a review works

## Set a criterion first

Decide what you value before looking at answers. For a tutoring task, you might prioritize correctness, then whether the explanation suits the audience. Use a tie for equally good or equally poor answers. Skip when you cannot assess the pair. A note can record which constraint mattered.

## Assignment and review order

Each new session draws a random 32-bit seed. A deterministic hash of the seed and pair ID selects which model occupies display position A (left on desktop, first on narrow screens). B gets the other response. The input prompt order stays fixed. A short set may give one model more appearances in A.

A downloaded session keeps the same seed and assignments. Importing the original dataset starts a fresh draw. **Reset** erases the votes and notes and draws a new seed. Knowing a model's identity from a previous review can still influence your decisions.

**Reveal models** makes names visible in both the chart and comparison view. A vote recorded or replaced from then on carries `after_reveal: true`. Editing only the note leaves the vote's flag unchanged. The export contains the current judgment per pair and no edit history.

## Read the chart

Suppose you prefer North three times, prefer South once, tie twice and skip four pairs. Ten pairs are reviewed, six are judged. North has 3/6 = 50%, South has 1/6 ≈ 17% and ties have 2/6 ≈ 33%. Shares are rounded independently. With no judgments the chart shows a dash.

The blind chart uses display positions. A strong preference for the first response can warrant a second review with a different assignment. A positional imbalance alone does not establish bias.

## Judgment export

Each line of `pairscope-judgments.jsonl` is a JSON object. Original row order is preserved, including unanswered rows.

| Field | Meaning |
| --- | --- |
| `id` | Pair identifier for joining to the input |
| `seed` | Unsigned integer used for display assignment |
| `left_model`, `right_model` | Model names in displayed A and B order |
| `choice` | `left`, `right`, `tie`, `skip` or JSON `null` for unanswered |
| `winner` | Preferred model, or `null` for a tie, skip or unanswered pair |
| `note` | Free text, empty by default |
| `after_reveal` | Whether the current vote was recorded after reveal |

The first two choices refer to screen positions, even on mobile. Use the winner field for model-level aggregation. Keep the input file if you need to recover response text later.
