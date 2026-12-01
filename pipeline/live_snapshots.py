"""Hourly snapshots of the Open Baltimore statistics behind the City services (311) and Public safety dashboards.

The dashboards query Open Baltimore live from the browser, but its ArcGIS server can take 15+ seconds per query
on a busy morning. These snapshots (site/data/live/*.json) let the pages show numbers at once; the browser then
replaces them with the live answer when it arrives. Same queries and same shapes as the feeds in site/js/live.js.
Files are only rewritten when the numbers change, so the hourly job only republishes when the city's data moves.
"""
import json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

OB = "https://services1.arcgis.com/UWYHeuuJISiGmgXx/ArcGIS/rest/services"
OUT = os.path.join(os.path.dirname(__file__), "..", "site", "data", "live")
SR = "311_Customer_Service_Requests_current"
SR_REAL = "SRType NOT LIKE 'ECC-%' AND SRStatus NOT LIKE '%Duplicate%'"
SR_OPEN = "SRStatus IN ('New','Open','Pending','Hold')"
CFS, NIBRS = "CallsForService_CurrentYear", "NIBRS_GroupA_Crime_Data"
DAY = 86400000


def obq(svc, p, tries=3):
    q = urllib.parse.urlencode({"f": "json", **p})
    for i in range(tries):
        try:
            with urllib.request.urlopen(f"{OB}/{svc}/FeatureServer/0/query?{q}", timeout=90) as r:
                j = json.load(r)
            if "error" in j:
                raise RuntimeError(j["error"])
            return [f["attributes"] for f in j.get("features", [])]
        except Exception as e:
            if i == tries - 1:
                raise
            time.sleep(4 * (i + 1))


def stats(group, *s):
    d = {"outStatistics": json.dumps([{"statisticType": t, "onStatisticField": f, "outStatisticFieldName": n} for t, f, n in s])}
    if group:
        d["groupByFieldsForStatistics"] = group
    return d


def tsq(ms):
    return "TIMESTAMP '" + datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%d %H:%M:%S") + "'"


def run(jobs):
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {k: ex.submit(obq, *a) for k, a in jobs.items()}
        return {k: f.result() for k, f in futs.items()}


def sr311():
    d = lambda n: f"{SR_REAL} AND CreatedDate >= CURRENT_TIMESTAMP - {n}"
    closed = lambda n: f"{d(n)} AND CloseDate IS NOT NULL"
    C, AVG = ("count", "RowID", "n"), ("avg", "CloseDate - CreatedDate", "days")
    r = run({
        "daily": (SR, {"where": d(60), **stats("CAST(CreatedDate AS DATE)", C)}),
        "types": (SR, {"where": d(30), **stats("SRType", C), "orderByFields": "n DESC", "resultRecordCount": 40}),
        "typesClosed": (SR, {"where": closed(30), **stats("SRType", C, AVG), "resultRecordCount": 2000}),
        "agency": (SR, {"where": d(30), **stats("Agency", C)}),
        "agencyClosed": (SR, {"where": closed(30), **stats("Agency", C, AVG)}),
        "council": (SR, {"where": d(30), **stats("CouncilDistrict", C)}),
        "councilClosed": (SR, {"where": closed(30), **stats("CouncilDistrict", C, AVG)}),
        "councilOpen": (SR, {"where": f"{d(30)} AND {SR_OPEN}", **stats("CouncilDistrict", C)}),
        "openTypes": (SR, {"where": f"{d(180)} AND {SR_OPEN}", **stats("SRType", C), "orderByFields": "n DESC", "resultRecordCount": 15}),
        "method": (SR, {"where": d(30), **stats("MethodReceived", C)}),
        "nbhd": (SR, {"where": d(30), **stats("Neighborhood", C), "orderByFields": "n DESC", "resultRecordCount": 300}),
        "latest": (SR, {"where": SR_REAL, **stats("", ("max", "CreatedDate", "last"))}),
    })
    r["latest"] = (r["latest"] or [{}])[0].get("last")
    lite = {"daily": [x for x in r["daily"]], "latest": r["latest"]}
    return r, lite


def safety():
    C, K = ("count", "ESRI_OID", "n"), ("count", "RowID", "n")
    first = run({"c": (CFS, stats("", ("max", "callDateTime", "last"))), "n": (NIBRS, stats("", ("max", "CrimeDateTime", "last")))})
    now = int(time.time() * 1000)
    cL = (first["c"] or [{}])[0].get("last") or now
    L = (first["n"] or [{}])[0].get("last") or now
    Y, W = 365 * DAY, 28 * DAY
    yr = datetime.fromtimestamp(L / 1000, timezone.utc).year
    jan = lambda y: int(datetime(y, 1, 1, 5, tzinfo=timezone.utc).timestamp() * 1000)
    win = lambda a, b: f"CrimeDateTime >= {tsq(a)} AND CrimeDateTime < {tsq(b + 1000)}"
    cw = lambda n: f"callDateTime >= {tsq(cL - n * DAY)}"
    r = run({
        "callsDaily": (CFS, {"where": cw(30), **stats("CAST(callDateTime AS DATE)", C)}),
        "callsPri": (CFS, {"where": cw(7), **stats("priority", C)}),
        "callsTop": (CFS, {"where": cw(7), **stats("description", C), "orderByFields": "n DESC", "resultRecordCount": 20}),
        "callsDist": (CFS, {"where": cw(7), **stats("PoliceDistrict", C)}),
        "crimeDaily": (NIBRS, {"where": win(L - 182 * DAY, L), **stats("CAST(CrimeDateTime AS DATE)", K)}),
        "cur": (NIBRS, {"where": win(L - W, L), **stats("Description", K)}),
        "prev": (NIBRS, {"where": win(L - 2 * W, L - W), **stats("Description", K)}),
        "ytd": (NIBRS, {"where": win(jan(yr), L), **stats("Description", K)}),
        "ytdLY": (NIBRS, {"where": win(jan(yr - 1), L - Y), **stats("Description", K)}),
        "shootYTD": (NIBRS, {"where": f"Shooting = 'Y' AND {win(jan(yr), L)}", **stats("", K)}),
        "shootLY": (NIBRS, {"where": f"Shooting = 'Y' AND {win(jan(yr - 1), L - Y)}", **stats("", K)}),
        "dist": (NIBRS, {"where": win(L - W, L), **stats("New_District", K)}),
    })
    full = {"callsLatest": cL, "crimeLatest": L, **{k: v for k, v in r.items() if k not in ("shootYTD", "shootLY")},
            "shootYTD": (r["shootYTD"] or [{}])[0].get("n"), "shootLY": (r["shootLY"] or [{}])[0].get("n")}
    cutoff = L - 84 * DAY
    lite = {"latest": L, "daily": [x for x in r["crimeDaily"] if (next((v for k, v in x.items() if k != "n"), 0) or 0) >= cutoff - DAY],
            "hom": next((x["n"] for x in r["ytd"] if x.get("Description") == "HOMICIDE"), 0),
            "homLY": next((x["n"] for x in r["ytdLY"] if x.get("Description") == "HOMICIDE"), 0)}
    return full, lite


def write(name, obj):
    path = os.path.join(OUT, f"{name}.json")
    body = json.dumps(obj, separators=(",", ":"), sort_keys=True)
    try:
        if open(path).read() == body:
            print(f"{name}: unchanged")
            return
    except FileNotFoundError:
        pass
    open(path, "w").write(body)
    print(f"{name}: written ({len(body):,} bytes)")


def main():
    os.makedirs(OUT, exist_ok=True)
    ok = True
    for label, fn, names in (("311", sr311, ("sr311", "sr311lite")), ("safety", safety, ("safety", "safetylite"))):
        try:
            full, lite = fn()
            write(names[0], full)
            write(names[1], lite)
        except Exception as e:   # keep the last good snapshot; the browser still asks Open Baltimore live
            ok = False
            print(f"{label}: failed, keeping the previous snapshot ({e})", file=sys.stderr)
    return 0 if ok else 0


if __name__ == "__main__":
    sys.exit(main())
