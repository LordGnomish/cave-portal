import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def launch(seed, count, command):
    generator = subprocess.Popen(
        [sys.executable, str(ROOT / "night" / "answers.py"), str(seed), str(count)],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    runner = subprocess.Popen(
        command, stdin=generator.stdout, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True,
    )
    generator.stdout.close()
    return generator, runner


def parsed_form(line):
    try:
        value = json.loads(line)
        form = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        return value, form
    except (ValueError, TypeError):
        return None, None


def report(line_number, panel_line, reference_line):
    data = {}
    for line in (reference_line, panel_line):
        try:
            candidate = json.loads(line)
            if isinstance(candidate, dict):
                data = candidate
                break
        except ValueError:
            pass
    print(f"number: {data.get('n', line_number - 1)}")
    print(f"place: {data.get('place', 'unknown')}")
    print(f"answer (base64): {data.get('answer', '')}")
    print("panel: " + (panel_line.strip() or "<ended>"))
    print("reference: " + (reference_line.strip() or "<ended>"))


def cleanup(pairs):
    for pair in pairs:
        for process in pair:
            if process.poll() is None:
                process.kill()
    for pair in pairs:
        for process in pair:
            process.wait()


def compare(seed, count):
    panel_command = [
        "node", "--experimental-strip-types", "--no-warnings",
        str(ROOT / "night" / "panel.mjs"),
    ]
    reference_command = [sys.executable, str(ROOT / "night" / "reference.py")]
    pairs = [
        launch(seed, count, panel_command),
        launch(seed, count, reference_command),
    ]
    complete = 0
    differences = 0
    normal_end = False
    kinds = Counter()
    talks = Counter()
    try:
        while True:
            panel_line = pairs[0][1].stdout.readline()
            reference_line = pairs[1][1].stdout.readline()
            if not panel_line or not reference_line:
                if not panel_line and not reference_line and complete == count:
                    normal_end = True
                else:
                    if not panel_line:
                        print(f"panel ended after line {complete}")
                    if not reference_line:
                        print(f"reference ended after line {complete}")
                    report(complete + 1, panel_line, reference_line)
                    differences += 1
                break
            complete += 1
            panel_value, panel_form = parsed_form(panel_line)
            reference_value, reference_form = parsed_form(reference_line)
            different = panel_form is None or reference_form is None or panel_form != reference_form
            if different:
                report(complete, panel_line, reference_line)
                differences += 1
                if differences == 10:
                    break
            else:
                kinds[reference_value["kind"]] += 1
                talks[reference_value["place"].split(":", 1)[0]] += 1
        if normal_end:
            for pair in pairs:
                for process in pair:
                    process.wait()
                    if process.returncode != 0:
                        detail = process.stderr.read()
                        if isinstance(detail, bytes):
                            detail = detail.decode("utf-8", "replace")
                        print(f"process exited with {process.returncode}: {detail.strip()}")
                        differences += 1
        if differences:
            return 1
        print(f"same: {complete} answers and talks")
        print("answers: " + ", ".join(f"{name}={kinds[name]}" for name in sorted(kinds)))
        print("talks: " + ", ".join(f"{name}={talks[name]}" for name in sorted(talks)))
        return 0
    finally:
        cleanup(pairs)


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: compare.py NUMBER COUNT")
    seed = int(sys.argv[1])
    count = int(sys.argv[2])
    if count < 0:
        raise SystemExit("COUNT must not be negative")
    raise SystemExit(compare(seed, count))


if __name__ == "__main__":
    main()
