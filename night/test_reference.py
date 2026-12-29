"""Every example of contracts/home-2.json goes through the second reader. How they are read stands in that file."""
import base64
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def example_body(example, texts, word):
    if "open" in example:
        raw = b"[" * example["open"]
    elif "bytes" in example:
        raw = base64.b64decode(example["bytes"])
    else:
        raw = texts[example["text"]].replace("@ASK@", word).encode("utf-8")
    return raw.ljust(example["fill"], b" ") if "fill" in example else raw


def heard_answer(answer, texts):
    result = {name: answer[name] for name in ("status", "type", "problem") if name in answer}
    if "problem" not in answer:
        word = answer.get("word", "")
        raw = texts[answer["text"]].replace("@ASK@", word).encode("utf-8") if "text" in answer else b""
        result["bytes"] = base64.b64encode(raw).decode("ascii")
    return result


class ReferenceTests(unittest.TestCase):
    def test_every_values_and_talks_example_in_the_contract(self):
        contract = json.loads((ROOT / "contracts" / "home-2.json").read_text(encoding="utf-8"))
        texts = contract["texts"]
        word = "this-word-is-for-one-question"
        cases = []
        checks = []
        for example in contract["values"]:
            raw = example_body(example, texts, word)
            answer = {"status": 200, "type": "application/json", "bytes": base64.b64encode(raw).decode("ascii")}
            cases.append({
                "n": len(cases), "site": "site-1", "room": example.get("room", "room-1"),
                "steps": [
                    {"do": "ask", "word": word, "time": [0, 0]},
                    {"do": "hear", "word": word, "answer": answer},
                    {"do": "show", "time": [0, 0]},
                ],
            })
            checks.append(("values", example, None))
        for example in contract["talks"]:
            steps = []
            expected = []
            for event in example["talk"]:
                if "asks" in event:
                    steps.append({"do": "ask", "word": event["asks"], "time": event["at"]})
                elif "hears" in event:
                    answer = dict(event["answer"])
                    answer["word"] = event["hears"]
                    steps.append({"do": "hear", "word": event["hears"], "answer": heard_answer(answer, texts)})
                elif "was_away" in event:
                    steps.append({"do": "away"})
                elif "gives_up" in event:
                    steps.append({"do": "giveUp"})
                elif "shows" in event:
                    steps.append({"do": "show", "time": event["at"]})
                    expected.append(event)
                else:
                    self.fail(f"unknown talk step in {example['name']}: {event}")
            cases.append({
                "n": len(cases), "site": "site-1", "room": example.get("room", "room-1"),
                "steps": steps,
            })
            checks.append(("talks", example, expected))
        payload = "".join(json.dumps(case, separators=(",", ":")) + "\n" for case in cases)
        result = subprocess.run(
            [sys.executable, str(ROOT / "night" / "reference.py")],
            input=payload, capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        results = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual([one["n"] for one in results], list(range(147 + 77)))
        for (kind, example, expected), output in zip(checks, results):
            shows = [entry for entry in output["trace"] if isinstance(entry, dict)]
            if kind == "values":
                self.assertEqual(len(shows), 1, example["name"])
                wanted = "good" if example["good"] else "nothing"
                self.assertEqual(shows[0]["state"], wanted, example["name"])
                continue
            self.assertEqual(len(shows), len(expected), example["name"])
            for shown, wanted in zip(shows, expected):
                self.assertEqual(shown["state"], wanted["shows"], example["name"])
                compact = [[thing["id"], thing["stands"], thing["age"]] for thing in shown["things"]]
                self.assertEqual(compact, wanted["things"], example["name"])


if __name__ == "__main__":
    unittest.main()
