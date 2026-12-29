import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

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
        message = result.stdout + result.stderr
        self.assertEqual(result.returncode, 1, message)
        self.assertIn(expected, result.stdout)

    def test_a_small_comparison_is_clean(self):
        result = self.changed_run([])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("same: 18 answers and talks", result.stdout)

    def test_compare_notices_an_answer_for_another_question(self):
        self.noticed([(
            "src/lib/home.ts",
            "&& answer.contract === 'cave-home-2' && answer.site === site && answer.ask === word;",
            "&& answer.contract === 'cave-home-2' && answer.site === site;",
        )], "other-question")

    def test_compare_notices_new_at_the_exact_age_limit(self):
        self.noticed([(
            "src/lib/home.ts", "old < 1000 * holds!", "old <= 1000 * holds!",
        )], "boundary:good")

    def test_compare_notices_a_duplicate_key(self):
        self.noticed([(
            "src/lib/strictJson.ts", "const reason = notSeenByParse(text);", "const reason = null;",
        )], "duplicate-key")

    def test_compare_notices_a_five_thousand_digit_number(self):
        self.noticed([
            (
                "src/lib/strictJson.ts",
                "if (isWhole && !Number.isSafeInteger(Number(piece))) return 'a whole number that is too large';",
                "if (false) return 'a whole number that is too large';",
            ),
            (
                "src/lib/strictJson.ts",
                "if (!Number.isFinite(Number(piece))) return 'a number that is not finite';",
                "if (false) return 'a number that is not finite';",
            ),
        ], "huge-number")

    def test_compare_notices_a_no_after_giving_up(self):
        self.noticed([(
            "src/lib/home.ts", "if (no) this.#ends(no);",
            "if (no && this.#open === word) this.#ends(no);",
        )], "late_no")

    def test_compare_says_where_a_truncated_panel_ended(self):
        old = "const client = new HomeClient(one.site, one.room);"
        self.noticed([(
            "night/panel.mjs", old, "if (one.n === 7) break;\n    " + old,
        )], "panel ended after line 7")

    def test_seed_repeats_bytes_and_changes_them(self):
        command = [sys.executable, str(ROOT / "night" / "answers.py")]
        first = subprocess.check_output(command + ["7", "24"])
        again = subprocess.check_output(command + ["7", "24"])
        other = subprocess.check_output(command + ["8", "24"])
        self.assertEqual(first, again)
        self.assertNotEqual(first, other)
        cases = [json.loads(line) for line in first.splitlines()]
        self.assertEqual(sum(case["kind"] == "good" for case in cases), 12)
        required = {
            "wrong-sign", "missing-field", "extra-field", "large-number",
            "duplicate-key", "bad-utf8", "other-question", "huge-number",
        }
        self.assertTrue(required.issubset({case["kind"] for case in cases}))


if __name__ == "__main__":
    unittest.main()
