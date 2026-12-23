# From saved reviews to model rankings

A ranking can include several model pairs. For three models, collect blind sessions for A versus B and B versus C. Add A versus C for direct evidence on that pair. Keep the question set, scoring rubric and model versions consistent. Vary the presentation order by starting each review independently.

## Convert the included sessions

Use Node.js 22 or newer from the project root. Choose fresh output filenames because shell redirection can overwrite files even if validation fails.

```sh
node scripts/conversations.js examples/panel/*.json > judgments.jsonl
node scripts/rank.js judgments.jsonl --resamples 1000 --seed 73129 > ranking.json
```

The [three sample sessions](../examples/panel/) cover two models. From 23 assigned rows, conversion retains 20 blind judgments on 8 distinct prompts. One question was unanswered, one was skipped and one decision was recorded after reveal. Counts go to standard error. Standard output contains one JSON object per eligible judgment. You can also open the JSONL file in the offline ranking view.

For a multi-model comparison, replace the example files with snapshots from all your planned matchups in **one conversion**. Check the [ranking guide](ranking.md) before comparing models with little direct evidence or disconnected opponents.

## What counts as a judgment?

Use **Download session** once per review. Send the snapshot to the analyst only when the reviewer is finished. The converter accepts 2–100 downloaded UTF-8 session files, up to 16 MiB each and 32 MiB combined. Each file must have its own session seed. Supplying two snapshots of the same review can count votes twice. Distinct seeds cannot prove independent review.

| Current review state | Conversion |
| --- | --- |
| Left or right chosen while blind | Store the chosen side and the model shown on each side |
| Tie chosen while blind | Store a tie |
| Answer skipped while blind | Count as skipped and omit |
| No answer or decision cleared | Count as open and omit |
| Nonempty decision made or changed after reveal | Count as after reveal and omit |

Revealing the results preserves decisions already made while blind. A reviewer can choose a tie or skip, but the session format has no separate “both bad” decision. Treating skips as ties would change the comparison.

PairScope reconstructs the presentation order from the saved seed and pair ID. Use unmodified files. Editing identifiers, names or seeds can invalidate a session even when its JSON structure passes validation. A missing original ID or a batch without any blind judgments stops conversion before a report is printed.

## Clustering and privacy

A prompt cluster contains all votes on the **exact same prompt text** across files and model pairs. Source IDs are local to a session. Reusing an ID with different text creates distinct clusters. Conversely, different IDs with identical text share a cluster. Case, punctuation, whitespace and Unicode spelling matter. Distinct variants of the same question may still be correlated. If you have a better grouping variable, supply your own opaque cluster labels in the [ranking input](ranking.md).

The converter gives clusters and votes fresh sequential identifiers. Cluster order follows first appearance after sorting sessions by seed. The same files in a different argument order produce identical output. IDs have meaning only within that conversion. Reconvert the full set when adding sessions. Concatenating outputs from separate runs would reuse labels.

The output contains model names, side assignments, decisions and opaque IDs. It excludes prompts, answer text, source IDs, titles, notes, filenames and seeds. Someone who knows the study design may still recognize a distinctive voting pattern. Protect the output and the raw snapshots as described in [privacy notes](privacy.md). Keep a private record of the source snapshots, settings and protocol.

The [panel](panel.md) averages each prompt's preference margin equally within a single model matchup. Ranking fits one comparison per retained vote and resamples **whole prompt clusters**. A prompt judged many times therefore carries more weight in the ranking fit. Overlapping reviewer assignments and preference shifts across tasks still need consideration when interpreting the result.
