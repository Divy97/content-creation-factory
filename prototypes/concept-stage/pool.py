import re, random, json, sys, pathlib
root = pathlib.Path(__file__).parent
for topic in ["delimitation", "christmas"]:
    cards = []
    for f in sorted((root / "concepts").glob(f"*-{topic}.md")):
        arm, seat = f.name.split("-")[:2]
        text = f.read_text()
        parts = re.split(r"(?m)^(?=#{1,3} )", text)
        parts = [p.strip() for p in parts if "Logline" in p]
        assert len(parts) == 5, (f.name, len(parts))
        for p in parts:
            p = re.sub(r"(?im)^.*probability.*$\n?", "", p)
            cards.append({"arm": arm, "seat": seat, "card": p})
    random.Random(topic).shuffle(cards)
    key, out = {}, [f"# Pooled concepts: {topic}\n\nAnonymous IDs, shuffled. Origin hidden.\n"]
    for i, c in enumerate(cards, 1):
        cid = f"{topic[0].upper()}{i:02d}"
        key[cid] = {"arm": c["arm"], "seat": c["seat"]}
        body = re.sub(r"^#{1,3} (Concept )?\d*[.:]?\s*", "", c["card"], count=1)
        out.append(f"## {cid}. {body}\n")
    (root / "judge" / f"pool-{topic}.md").write_text("\n".join(out))
    (root / f"key-{topic}.json").write_text(json.dumps(key, indent=1))
    print(topic, len(cards))
