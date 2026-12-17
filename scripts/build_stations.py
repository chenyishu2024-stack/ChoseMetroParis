#!/usr/bin/env python3
"""Build data/stations.json from Île-de-France Mobilités open data.

Run from anywhere:  python3 -I scripts/build_stations.py

Sources (both on data.iledefrance-mobilites.fr):
  - emplacement-des-gares-idf  (one row per station x line, Licence Ouverte v2.0)
  - referentiel-des-lignes     (line names, colours and status, ODbL)

Only lines whose status is "active" are kept, so a line that is announced but
not yet open (e.g. line 18 in Dec 2026) is left out until the data says it runs.
Rows are grouped by correspondence zone (id_ref_zdc): an interchange such as
Châtelet is one station, with one point per line for the location check.
"""
import json
import pathlib
import urllib.parse
import urllib.request
from collections import Counter, defaultdict

API = "https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets"
OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "stations.json"


def export(dataset, where, fields):
    q = urllib.parse.urlencode({"where": where, "select": ",".join(fields)})
    with urllib.request.urlopen(f"{API}/{dataset}/exports/json?{q}", timeout=60) as r:
        return json.load(r)


def clean(name):
    # The source has stray zero-width spaces and doubled spaces in some names.
    return " ".join(name.replace("\u200b", "").split())


def line_sort_key(short):
    digits = "".join(c for c in short if c.isdigit())
    return (int(digits), short)


def main():
    lines = export(
        "referentiel-des-lignes",
        'transportmode="metro"',
        ["id_line", "shortname_line", "colourweb_hexa", "textcolourweb_hexa", "status"],
    )
    active = {
        l["id_line"]: {
            "id": l["shortname_line"].replace("B", "bis"),
            "color": "#" + l["colourweb_hexa"].lower(),
            "text": "#" + l["textcolourweb_hexa"].lower(),
        }
        for l in lines
        if l["status"] == "active"
    }

    rows = export(
        "emplacement-des-gares-idf",
        'mode="METRO"',
        ["id_ref_zdc", "nom_gares", "idrefligc", "geo_point_2d"],
    )

    groups = defaultdict(list)
    skipped = Counter()
    for r in rows:
        if r["idrefligc"] not in active:
            skipped[r["idrefligc"]] += 1
            continue
        groups[r["id_ref_zdc"]].append(r)

    stations = []
    for zdc, rs in groups.items():
        names = Counter(clean(r["nom_gares"]) for r in rs)
        name = names.most_common(1)[0][0]
        line_ids = sorted({active[r["idrefligc"]]["id"] for r in rs}, key=line_sort_key)
        points = sorted(
            {(round(r["geo_point_2d"]["lat"], 6), round(r["geo_point_2d"]["lon"], 6)) for r in rs}
        )
        stations.append(
            {"id": str(zdc), "name": name, "lines": line_ids, "points": [list(p) for p in points]}
        )
    stations.sort(key=lambda s: s["name"])

    line_table = sorted(active.values(), key=lambda l: line_sort_key(l["id"]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "source": "Île-de-France Mobilités open data (emplacement-des-gares-idf, referentiel-des-lignes)",
                "lines": line_table,
                "stations": stations,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"{len(stations)} stations on {len(line_table)} lines -> {OUT}")
    if skipped:
        print("left out (line not active):", dict(skipped))


if __name__ == "__main__":
    main()
