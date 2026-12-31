#!/usr/bin/env python3
"""Move the one inline SvelteKit bootstrap of every built page into /_app/immutable/first/."""
import argparse, hashlib, re, sys
from pathlib import Path

SCRIPT = re.compile(r"<script([^>]*)>(.*?)</script>", re.DOTALL)

def plan_page(page):
    """Gives back (new page text, script text, file name) for one freshly built page."""
    try:
        text = page.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError(f"{page.name}: the page is not UTF-8")
    found = list(SCRIPT.finditer(text))
    if not found: raise ValueError(f"{page.name}: the page has no script")
    if len(found) > 1: raise ValueError(f"{page.name}: the page has more than one script")
    m = found[0]
    if m.group(1).strip():
        raise ValueError(f"{page.name}: the script tag has attributes, the page has gone through already")
    body = m.group(2)
    name = hashlib.sha256(body.encode("utf-8")).hexdigest()[:16]
    moved = f'<script src="/_app/immutable/first/{name}.js"></script>'
    return text[:m.start()] + moved + text[m.end():], body, name

def main():
    a = argparse.ArgumentParser(description="Move the inline bootstrap of every built page into its own file.")
    a.add_argument("root", type=Path, help="the static build folder")
    p = a.parse_args()
    root = p.root.resolve(strict=True)
    if not root.is_dir(): raise SystemExit(f"{p.root}: no build folder")
    pages = sorted(q for q in root.iterdir() if q.is_file() and q.suffix.lower() == ".html")
    try:
        plans = [(page, *plan_page(page)) for page in pages]
    except ValueError as e:
        print(e, file=sys.stderr)  # one sentence, naming the page
        return 1
    first = root / "_app" / "immutable" / "first"
    for page, new_text, body, name in plans:
        target = first / (name + ".js")
        if target.exists() and target.read_bytes() != body.encode("utf-8"):
            print(f"{page.name}: /_app/immutable/first/{name}.js already holds other text", file=sys.stderr)
            return 1
    if plans:
        first.mkdir(parents=True, exist_ok=True)
        for page, new_text, body, name in plans:
            (first / (name + ".js")).write_bytes(body.encode("utf-8"))
            page.write_bytes(new_text.encode("utf-8"))
    return 0

if __name__ == "__main__":
    sys.exit(main())
