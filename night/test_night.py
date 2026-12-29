import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import compare

ROOT = Path(__file__).resolve().parent.parent

class NightTests(unittest.TestCase):
    def changed_run(self, changes, count=18):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "night").mkdir()
            (root / "src" / "lib").mkdir(parents=True)
            for name in ("answers.py", "reference.py", "compare.py", "panel.mjs"):
                shutil.copy(ROOT / "night" / name, root / "night" / name)
            for name in ("home.ts", "strictJson.ts"):
                shutil.copy(ROOT / "src" / "lib" / name, root / "src" / "lib" / name)
            shutil.copy(ROOT / "package.json", root / "package.json")
            for relative, old, new in changes:
                path = root / relative
                text = path.read_text(encoding="utf-8")
                self.assertIn(old, text)
                path.write_text(text.replace(old, new, 1), encoding="utf-8")
            return subprocess.run(
                [sys.executable, str(root / "night" / "compare.py"), "1", str(count)],
                cwd=root, capture_output=True, text=True, timeout=30,
            )

    def noticed(self, changes, expected):
        result = self.changed_run(changes)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(expected, result.stdout)

    def test_a_small_comparison_is_clean(self):
        result = self.changed_run([])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("same: 18 answers and talks", result.stdout)

    def test_compare_notices_an_answer_for_another_question(self):
        self.noticed([("src/lib/home.ts",
            "&& answer.contract === 'cave-home-2' && answer.site === site && answer.ask === word;",
            "&& answer.contract === 'cave-home-2' && answer.site === site;")], "other-question")

    def test_compare_notices_new_at_the_exact_age_limit(self):
        self.noticed([("src/lib/home.ts", "old < 1000 * holds!", "old <= 1000 * holds!")], "boundary:good")

    def test_compare_notices_a_duplicate_key(self):
        self.noticed([("src/lib/strictJson.ts", "const reason = notSeenByParse(text);",
                       "const reason = null;")], "duplicate-key")

    def test_compare_notices_a_five_thousand_digit_number(self):
        self.noticed([
            ("src/lib/strictJson.ts",
             "if (isWhole && !Number.isSafeInteger(Number(piece))) return 'a whole number that is too large';",
             "if (false) return 'a whole number that is too large';"),
            ("src/lib/strictJson.ts",
             "if (!Number.isFinite(Number(piece))) return 'a number that is not finite';",
             "if (false) return 'a number that is not finite';"),
        ], "huge-number")

    def test_compare_notices_a_no_after_giving_up(self):
        self.noticed([("src/lib/home.ts", "if (no) this.#ends(no);",
                       "if (no && this.#open === word) this.#ends(no);")], "late_no")

    def test_compare_says_where_a_truncated_panel_ended(self):
        old = "const client = new HomeClient(one.site, one.room);"
        new = "if (one.n === 7) break;\n    " + old
        result = self.changed_run([("night/panel.mjs", old, new)])
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("7 lines for 18 cases", result.stdout)
        self.assertIn("last line that was right: 7", result.stdout)

    def test_seed_repeats_bytes_and_changes_them(self):
        command = [sys.executable, str(ROOT / "night" / "answers.py")]
        first = subprocess.check_output(command + ["7", "24"])
        self.assertEqual(first, subprocess.check_output(command + ["7", "24"]))
        self.assertNotEqual(first, subprocess.check_output(command + ["8", "24"]))
        cases = [json.loads(line) for line in first.splitlines()]
        self.assertEqual(sum(case["kind"] == "good" for case in cases), 12)
        self.assertEqual({case["kind"] for case in cases}, {"good", "bent"})
        required = {"wrong-sign", "missing-field", "extra-field", "large-number",
                    "duplicate-key", "bad-utf8", "other-question", "huge-number"}
        self.assertTrue(required.issubset({case["bent"] for case in cases}))
        self.assertTrue(any(case["room"] is None for case in cases))
        for case in cases:
            steps = case["steps"]
            self.assertTrue(3 <= len(steps) // 2 <= 14)
            self.assertTrue(all(steps[index + 1]["do"] == "show" for index in range(0, len(steps), 2)))

    def test_compare_compares_values_not_their_text(self):
        self.assertTrue(compare.same_values(29, 29.0))
        self.assertFalse(compare.same_values(True, 1))
        self.assertFalse(compare.same_values({"value": None}, {}))

    def test_compare_checks_the_case_number_in_each_line(self):
        line = '{"n":4,"trace":[]}'
        self.assertIsNone(compare.matching_reference({"n": 3}, line, line))
        self.assertIsNotNone(compare.matching_reference({"n": 4}, line, line))

    def test_compare_takes_no_line_that_is_wrong_in_the_same_way_on_both_sides(self):
        for line in ('{"n":4,"trace":[],"trace":[]}', '{"n":4,"trace":[NaN]}', '{"n":4,"trace":[Infinity]}', '{"n":4,"trace":[1e999]}', '{"n":4', ""):
            with self.subTest(line=line):
                self.assertIsNone(compare.matching_reference({"n": 4}, line, line))

    def test_compare_reports_a_timeout_and_an_error(self):
        old = "const client = new HomeClient(one.site, one.room);"
        result = self.changed_run([("night/compare.py", "TIMEOUT = 120", "TIMEOUT = 1"),
                                   ("night/panel.mjs", old, "await new Promise(() => setInterval(() => {}, 1000));\n    " + old)])
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("panel timed out in block 1", result.stdout)
        error = "console.error('noise\\nlast stderr line'); process.exit(3);\n    " + old
        result = self.changed_run([("night/panel.mjs", old, error)])
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("panel exited with 3 in block 1", result.stdout)
        self.assertIn("last stderr line", result.stdout)

    def test_compare_rejects_more_lines_than_were_sent(self):
        old = "process.stdout.write(JSON.stringify(result) + '\\n');"
        new = "process.stdout.write(JSON.stringify(result) + '\\n'.repeat(one.n === 17 ? 2 : 1));"
        result = self.changed_run([("night/panel.mjs", old, new)])
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("19 lines for 18 cases", result.stdout)
        self.assertIn("last line that was right: 18", result.stdout)

    def test_compare_rejects_zero_cases(self):
        result = subprocess.run([sys.executable, str(ROOT / "night" / "compare.py"), "1", "0"],
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 2)
        self.assertIn("nothing to compare", result.stdout)

    def test_compare_stops_after_ten_differences_over_all_blocks(self):
        result = self.changed_run([
            ("night/compare.py", "BLOCK = 2000", "BLOCK = 6"),
            ("night/panel.mjs", "const result = {n: one.n, trace, over:",
             "const result = {n: one.n, trace: [], over:"),
        ])
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertEqual(result.stdout.count("number: "), 10)


if __name__ == "__main__":
    unittest.main()
