"""Watch the simulator's app container with independent, bounded deadlines."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time


def screenshot(name):
    subprocess.run(["xcrun", "simctl", "io", os.environ["DEVICE"], "screenshot",
                    f"evidence/{name}.png"], timeout=75, check=True)


def validate(report, pid):
    if report["native"]["bundle"] != "com.picfinder.ios" or report["native"]["pid"] != pid:
        raise ValueError("Wrong app or stale test session")
    if report["scheme"] != "capacitor:" or report["platform"] != "ios":
        raise ValueError("Expected the installed iOS web view")
    if report["prompt"] != "Tillåt alla bilder":
        raise ValueError("Unexpected permission prompt")
    if len(report["tests"]) != 32 or not all(t["ok"] and t["expected"] == t["actual"] for t in report["tests"]):
        raise ValueError("Unexpected search results")
    if len(report["index"]) != 6 or not all(a["model"].endswith("lokal v5") for a in report["index"]):
        raise ValueError("Expected local analysis on every image")
    if report["reused"] < 5 or report["total"] != report["initial"] + 1 or report["fileChanges"] != 0:
        raise ValueError("Camera roll didn't update incrementally")
    if len(set(report["assets"])) != 5 or set(report["blocked"]) - {"odml.pa.googleapis.com"} or report["errors"]:
        raise ValueError("Unexpected model loading, external request or runtime error")


def watch(folder, pid):
    path = folder / "search.json"
    previous = None
    analyzed = 0
    start = changed = time.monotonic()
    while time.monotonic() - start < 660:
        time.sleep(0.4)
        if time.monotonic() - changed > (275 if previous == "index" else 185):
            raise TimeoutError(f"No progress after {previous or 'launch'}")
        if not path.exists():
            continue
        report = json.loads(path.read_bytes())
        phase = report["phase"]
        completed = report.get("analyzed", 0)
        if previous == phase and completed == analyzed:
            continue
        analyzed = completed
        previous = phase
        changed = time.monotonic()
        line = f"+{changed-start:.1f}s PicFinder {phase}, {analyzed} analyzed, {len(report.get('tests', []))} searches"
        print(line)
        with open("evidence/timeline.txt", "a") as log:
            print(line, file=log)
        Path("evidence/report.json").write_text(json.dumps(report, ensure_ascii=False))
        if phase == "addphoto":
            subprocess.run(["xcrun", "simctl", "addmedia", os.environ["DEVICE"],
                            "ios/App/App/public/test-assets/P5.jpg"], timeout=90, check=True)
        if phase in ("access", "gallery", "animals", "laptop", "three", "group", "results", "perspectives"):
            time.sleep(0.6)
            screenshot(phase)
            (folder / (phase + ".ack")).touch()
        if phase in ("passed", "failed"):
            print(json.dumps(report, ensure_ascii=False))
            if phase != "passed":
                raise RuntimeError("Search test failed")
            validate(report, pid)
            screenshot(phase)
            return
    raise TimeoutError("App test exceeded 11 minutes")


if __name__ == "__main__":
    try:
        watch(Path(sys.argv[1]), sys.argv[2])
    except Exception:
        if Path("evidence/report.json").exists():
            print(Path("evidence/report.json").read_text())
        screenshot("diagnostic")
        raise
