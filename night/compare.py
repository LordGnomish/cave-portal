import json
import math
import subprocess
import sys
from collections import Counter
from pathlib import Path

import answers

ROOT = Path(__file__).resolve().parent.parent
LOOKS = ("good", "lost", "signed_out", "not_allowed", "nothing")
STANDS = ("new", "old", "unknown", "strange")
BLOCK = 2000
TIMEOUT = 120
PROGRAMS = (
    ("panel", ["node", "--experimental-strip-types", "--no-warnings", str(ROOT / "night" / "panel.mjs")]),
    ("reference", [sys.executable, str(ROOT / "night" / "reference.py")]),
)

def same_values(left, right):
    if type(left) is bool or type(right) is bool:
        return left is right
    if type(left) in (int, float) and type(right) in (int, float):
        return left == right
    if type(left) is not type(right):
        return False
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(same_values(left[key], right[key]) for key in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(same_values(a, b) for a, b in zip(left, right))
    return left == right

def has_case_number(value, number):
    return type(value) is dict and type(value.get("n")) is int and value["n"] == number

def named_once(pairs):
    if len(dict(pairs)) < len(pairs):
        raise ValueError("a name stands twice")
    return dict(pairs)

def no_number(word):
    raise ValueError(word)

def finite(word):
    return float(word) if math.isfinite(float(word)) else no_number(word)

def matching_reference(data, panel_line, reference_line):
    try:
        panel, reference = (json.loads(line, object_pairs_hook=named_once, parse_constant=no_number, parse_float=finite)
                            for line in (panel_line, reference_line))
    except (ValueError, TypeError, RecursionError):
        return None
    if not has_case_number(panel, data["n"]) or not has_case_number(reference, data["n"]):
        return None
    return reference if same_values(panel, reference) else None

def report(data, panel_line, reference_line):
    print(f"number: {data['n']}\nplace: {data['place']}")
    print(f"answer (base64): {data['answer']}")
    print("panel: " + (panel_line.strip() or "<ended>"))
    print("reference: " + (reference_line.strip() or "<ended>"))

def run_program(name, command, payload, block):
    try:
        result = subprocess.run(command, input=payload, capture_output=True,
                                text=True, encoding="utf-8", timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        print(f"{name} timed out in block {block} after {TIMEOUT} seconds")
        return None
    if result.returncode:
        print(f"{name} exited with {result.returncode} in block {block}")
        print(f"{name} stderr, last lines:")
        print("\n".join(result.stderr.splitlines()[-8:]) or "<empty>")
        return None
    return result.stdout.splitlines()

def compare(seed, count):
    if count == 0:
        print("nothing to compare")
        return 2
    differences = complete = 0
    kinds, looks, things = Counter(), Counter(), Counter()
    for first in range(0, count, BLOCK):
        cases = [answers.make_case(seed, number) for number in range(first, min(first + BLOCK, count))]
        block = first // BLOCK + 1
        payload = "".join(json.dumps(case, separators=(",", ":")) + "\n" for case in cases)
        output = {}
        for name, command in PROGRAMS:
            output[name] = run_program(name, command, payload, block)
            if output[name] is None:
                return 1
        panel, reference = output["panel"], output["reference"]
        last_right = 0
        for index in range(min(len(cases), len(panel), len(reference))):
            data = cases[index]
            value = matching_reference(data, panel[index], reference[index])
            if value is None:
                report(data, panel[index], reference[index])
                differences += 1
                if differences >= 10:
                    return 1
                continue
            last_right = index + 1
            complete += 1
            kinds[data["kind"]] += 1
            for entry in value["trace"]:
                if isinstance(entry, dict):
                    looks[entry["state"]] += 1
                    things.update(thing["stands"] for thing in entry["things"])
        for name, lines in output.items():
            if len(lines) != len(cases):
                print(f"{name}: {len(lines)} lines for {len(cases)} cases in block {block}; "
                      f"last line that was right: {last_right}")
                differences += 1
                if differences >= 10:
                    return 1
    if differences:
        return 1
    print(f"same: {complete} answers and talks")
    print("answers: " + ", ".join(f"{name}={kinds[name]}" for name in ("good", "bent")))
    print("looks: " + ", ".join(f"{name}={looks[name]}" for name in LOOKS))
    print("things: " + ", ".join(f"{name}={things[name]}" for name in STANDS))
    missing = ["looks/" + name for name in LOOKS if not looks[name]]
    missing += ["things/" + name for name in STANDS if not things[name]]
    if count >= 2000 and missing:
        print("missing: " + ", ".join(missing))
        return 1
    return 0

def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: compare.py NUMBER COUNT")
    seed, count = int(sys.argv[1]), int(sys.argv[2])
    if count < 0:
        raise SystemExit("COUNT must not be negative")
    raise SystemExit(compare(seed, count))

if __name__ == "__main__":
    main()
