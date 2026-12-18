import json, re, pathlib
root = pathlib.Path(__file__).parent
for t in ["delimitation", "christmas"]:
    key = json.loads((root / f"key-{t}.json").read_text())
    res = (root / "judge" / f"result-{t}.md").read_text()
    sec = lambda name: (re.search(rf"## {name}(.*?)(?=\n## |\Z)", res, re.S) or [None, ""])[1]
    kills = set(re.findall(r"\b[DC]\d\d\b", sec("Kills")))
    rank = re.findall(r"\|\s*(\d)\s*\|\s*([DC]\d\d)\s*\|", sec("Final ranking"))
    print(f"== {t}")
    for arm in "AB":
        ids = [i for i, v in key.items() if v["arm"] == arm]
        k = [i for i in ids if i in kills]
        top = [(int(r), i) for r, i in rank if key[i]["arm"] == arm]
        print(f" arm {arm}: {len(ids)} concepts, killed-or-merged {len(k)}, in top 8: {len(top)}, ranks {sorted(r for r,_ in top)}")
    print(" top3:", [(i, key[i]["arm"], key[i]["seat"]) for r, i in rank[:3]])
    print(" top8 seats:", [(i, key[i]["arm"]+key[i]["seat"]) for r, i in rank])
