"""Prepare chronological ballots, without exporting raw identifiers or text."""

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import unicodedata

from experiments.arena.prepare import check, choose, normalized

SOURCE = "https://huggingface.co/datasets/lmarena-ai/arena-human-preference-100k"
REVISION = "72e85b3ddc9c81bf7b659d6b03d4126dfd8fb34a"
DIGEST = "d4c95e481b42920a19ff10eeaf1d81310b7feefb69433dffdb3af39c2c9291df"
CUTOFF = datetime(2024, 8, 1, tzinfo=timezone.utc).timestamp()
OUTCOMES = {"model_a": "left", "model_b": "right", "tie": "tie", "tie (bothbad)": "both_bad"}


def cohort(rows):
    # This function deliberately accepts no outcome columns.
    counts = Counter()
    for a, b, ts in rows:
        if ts < CUTOFF and a != b:
            counts.update((a, b))
    return choose(counts)


def question(conversation):
    for turn in conversation:
        if turn["role"] == "user":
            text = turn["content"]
            return normalized(text) if isinstance(text, str) else ""
    return ""


def prepare(source, folder):
    import pyarrow.parquet as pq

    check(source, DIGEST)
    data = pq.ParquetFile(source)

    def read(*columns):
        for batch in data.iter_batches(batch_size=512, columns=list(columns), use_threads=False):
            yield from batch.to_pylist()

    columns = ["model_a", "model_b", "tstamp"]
    selected, next_count = cohort((r["model_a"], r["model_b"], r["tstamp"]) for r in read(*columns))
    split = {"train": [], "test": []}
    groups, totals = {}, Counter()
    for i, r in enumerate(read(*columns, "anony", "winner", "conversation_a", "conversation_b"), 1):
        a, b = r["model_a"], r["model_b"]
        name = "train" if r["tstamp"] < CUTOFF else "test"
        totals[name + "_source"] += 1
        if not r["anony"] or a == b or a not in selected or b not in selected:
            continue
        totals[name + "_selected"] += 1
        text = question(r["conversation_a"])
        if not text or text != question(r["conversation_b"]):
            totals[name + "_ambiguous"] += 1
            continue
        cluster = groups.setdefault(text, f"p{len(groups)+1}")
        split[name].append(dict(id=f"b{i}", prompt=cluster, left=a, right=b, winner=OUTCOMES[r["winner"]]))
    # Assign IDs jointly to ensure a repeated question shares a cluster across months.
    folder.mkdir(parents=True, exist_ok=False)
    for name, rows in split.items():
        with (folder / (name + ".jsonl")).open("x", encoding="utf-8") as out:
            for row in rows:
                print(json.dumps(row), file=out)
        totals[name + "_written"] = len(rows)
    return dict(source=SOURCE, revision=REVISION, sha256=DIGEST, unicode=unicodedata.unidata_version,
                cutoff="2024-08-01T00:00:00Z", counts=totals, train_appearances=selected,
                next_train_count=next_count, clusters=len(groups))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    print(json.dumps(prepare(args.source, args.output), indent=2))
