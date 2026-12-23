"""Reduce the pinned human preference file to model choices and anonymous cluster numbers."""
import argparse
from collections import Counter
import csv
import hashlib
import json
from pathlib import Path
import unicodedata

REVISION = "18c298340948c0e7f7727399fd459cca6ce0ca6f"
DATASET = "https://huggingface.co/datasets/lmarena-ai/arena-human-preference-55k"
DIGEST = "0692154aaf20fc6649090c3f49b6b5dd1e693a765ecb5f0856ae0da5946f5be2"


def normalized(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def check(path, expected):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise ValueError("Data digest mismatch. Download the pinned revision.")


def choose(counts, k=8):
    if len(counts) <= k:
        raise ValueError("Unexpectedly few models")
    order = sorted(counts.items(), key=lambda x: (-x[1], x[0]))
    return dict(order[:k]), order[k][1]


def prepare(path, dest):
    check(path, DIGEST)
    csv.field_size_limit(16 * 1024 * 1024)
    counts = Counter()
    with path.open(newline="", encoding="utf-8") as stream:
        for item in csv.DictReader(stream):
            a, b = item["model_a"], item["model_b"]
            if a != b:
                counts.update((a, b))
    selected, following = choose(counts)
    decisions = {("1", "0", "0"): "left", ("0", "1", "0"): "right", ("0", "0", "1"): "tie"}
    pairs, groups, prompts = Counter(), Counter(), {}
    with path.open(newline="", encoding="utf-8") as stream, dest.open("x", encoding="utf-8") as out:
        for index, item in enumerate(csv.DictReader(stream), 1):
            a, b = item["model_a"], item["model_b"]
            if a == b or a not in selected or b not in selected:
                continue
            turns = json.loads(item["prompt"])
            if not isinstance(turns, list) or not turns or not isinstance(turns[0], str):
                raise ValueError("Malformed conversation")
            key = normalized(turns[0])
            if not key:
                raise ValueError("Empty or malformed prompt")
            group = "Single" if len(turns) == 1 else "Multi"
            winner = decisions[item["winner_model_a"], item["winner_model_b"], item["winner_tie"]]
            prompt = prompts.setdefault(key, f"q{len(prompts)+1}")
            groups[group] += 1
            pairs[tuple(sorted((a, b)))] += 1
            print(json.dumps(dict(id=f"r{index}", prompt=prompt, group=group,
                                  left=a, right=b, winner=winner)), file=out)
    return dict(revision=REVISION, sha256=DIGEST, unicode=unicodedata.unidata_version,
                eligible=sum(counts.values())//2, models=len(counts), appearances=selected,
                nextCount=following, retained=sum(groups.values()), groups=groups, clusters=len(prompts),
                matchups=len(pairs), smallestObservedPair=min(pairs.values()))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("input", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    print(json.dumps(prepare(args.input, args.output), indent=2))
