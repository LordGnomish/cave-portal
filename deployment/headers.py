#!/usr/bin/env python3
"""Build-bound static response policy for local Cave Portal, not deployed by this script."""
import argparse, hashlib, html.parser, http.server, json, re, urllib.request, urllib.error
from functools import partial
from pathlib import Path

# Shared byte for byte with the house repository, which serves these headers itself.
PANEL = Path(__file__).resolve().parent.parent / "contracts" / "panel-1.json"
FIRST = re.compile(r"/_app/immutable/first/([0-9a-f]{16})\.js")
ASSET = re.compile(r"/_app/immutable/[a-zA-Z0-9_./-]+\.(?:js|css)")

def load_panel():
    panel = json.loads(PANEL.read_text())
    if not isinstance(panel.get("headers"), dict) or not isinstance(panel.get("never"), list):
        raise ValueError("broken contracts/panel-1.json")
    return panel

class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []; self.active = False; self.refs = []; self.wrapper_count = 0
    def handle_starttag(self, tag, attrs):
        if len(attrs) != len(dict(attrs)): raise ValueError("duplicate HTML attribute")
        a = dict(attrs)
        if any(k.startswith("on") for k in a): raise ValueError("inline event handler")
        if "style" in a: raise ValueError("inline style attribute forbidden")
        if tag == "div" and a.get("class") == "cave-root": self.wrapper_count += 1
        if tag in {"base", "iframe", "frame", "object", "embed"}: raise ValueError("unsupported active element")
        if tag == "style": raise ValueError("unreviewed inline style block")
        if tag == "script":
            if set(a) != {"src"}: raise ValueError("a page must hold exactly one script with only a src")
            self.scripts.append(a["src"]); self.refs.append(a["src"]); self.active = True
        if tag == "link" and a.get("rel") in ("modulepreload", "stylesheet"): self.refs.append(a.get("href"))
        for k in ("src", "href", "action"):
            value = a.get(k)
            if value and value.strip().lower().startswith(("javascript:", "data:", "http:", "https:", "//")):
                raise ValueError("external or active URI")
    def handle_endtag(self, tag):
        if tag == "script": self.active = False
    def handle_data(self, data):
        if self.active: raise ValueError("script element is not empty")

def check_page(root, name):
    """The checksum of the page and the address of its script; refuses anything but the one reviewed external bootstrap."""
    body = (root / name).read_bytes()
    if b"\r" in body: raise ValueError("review non-LF HTML normalization")
    page = Page(); page.feed(body.decode("utf-8")); page.close()
    if len(page.scripts) != 1 or page.wrapper_count != 1: raise ValueError("review changed Svelte hydration layout")
    src = page.scripts[0]
    named = FIRST.fullmatch(src)
    if not named: raise ValueError("bootstrap script is not /_app/immutable/first/<16 hex>.js")
    for value in page.refs:
        if not isinstance(value, str) or not ASSET.fullmatch(value) or ".." in value.split("/"):
            raise ValueError("unexpected static resource")
        if not (root / value.lstrip("/")).is_file(): raise ValueError("missing referenced asset")
    script = (root / src.lstrip("/")).read_bytes()
    # The file name is the start of the checksum of its own text.
    if hashlib.sha256(script).hexdigest()[:16] != named.group(1):
        raise ValueError("script name does not match its text")
    text = script.decode("utf-8")
    # Integrity authorization only, not a substitute for source review/SAST.
    looks_right = re.search(r"__sveltekit_[a-z0-9]+\s*=\s*\{", text) \
        and "document.currentScript.parentElement" in text and ".start(" in text
    if not looks_right: raise ValueError("unexpected hydration bootstrap")
    return hashlib.sha256(body).hexdigest(), src

def build_contract(root):
    root = root.resolve(strict=True)
    if not root.is_dir(): raise ValueError("missing static build root")
    files = list(root.rglob("*"))
    if any(p.is_symlink() or not (p.is_file() or p.is_dir()) for p in files):
        raise ValueError("nonregular build file")
    htmls = [p for p in files if p.is_file() and p.suffix.lower() == ".html"]
    if any(p.parent != root for p in htmls): raise ValueError("HTML page in a subfolder of the build")
    names = sorted(p.name for p in htmls)
    if "index.html" not in names: raise ValueError("missing index.html for /")
    panel = load_panel()
    # Plain HTTP here: the standard forbids HSTS without TLS, so it is neither sent nor expected.
    headers = {k: v for k, v in panel["headers"].items() if k != "Strict-Transport-Security"}
    pages = {name: check_page(root, name) for name in names}
    return {"contract": panel["contract"], "headers": headers, "never": panel["never"],
            "page_sha256": {name: checksum for name, (checksum, _) in pages.items()},
            "first_script": {name: src for name, (_, src) in pages.items()},
            "asset_sha256": {"/" + p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                             for p in files if p.is_file() and p.suffix in (".js", ".css")}}

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, contract, **kw):
        self.contract = contract
        super().__init__(*args, **kw)
    def send_response(self, code, message=None):
        self.log_request(code)
        self.send_response_only(code, message)
        self.send_header("Date", self.date_time_string())
    def end_headers(self):
        for k, v in self.contract["headers"].items(): self.send_header(k, v)
        super().end_headers()
    def translate_path(self, path):
        clean = path.partition("?")[0]
        name = None
        if clean in ("", "/"):
            name = "index.html"
        elif clean.startswith("/") and "/" not in clean[1:]:
            stem = clean[1:]
            name = stem if stem.endswith(".html") else stem + ".html"
        return super().translate_path("/" + name if name else path)
    def list_directory(self, path):
        self.send_error(404)
        return None

def verify(contract, port):
    """Asks for every page, script and style, byte for byte as they are in the build, and says which script each page has."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    wanted = dict(contract["asset_sha256"])  # the checksum of what each address has to give
    for name, checksum in contract["page_sha256"].items():
        wanted["/" + name[:-5]] = wanted["/" + name] = checksum
    wanted["/"] = contract["page_sha256"]["index.html"]
    paths = [*wanted, "/missing-fixture"]
    for path in paths:
        for method in ("GET", "HEAD"):
            url = f"http://127.0.0.1:{port}{path}"
            request = urllib.request.Request(url, method=method)
            try:
                response = opener.open(request, timeout=3)
            except urllib.error.HTTPError as e:
                response = e
            with response:
                if response.status != (404 if path == "/missing-fixture" else 200):
                    raise ValueError("unexpected response status")
                for k, v in contract["headers"].items():
                    if response.headers.get_all(k) != [v]: raise ValueError("wrong, absent or duplicate " + k)
                for k in contract["never"]:
                    if response.headers.get_all(k): raise ValueError("forbidden header sent: " + k)
                if method == "GET" and path in wanted and hashlib.sha256(response.read()).hexdigest() != wanted[path]:
                    raise ValueError("served file differs from the bound artifact: " + path)
    first = {name: {"path": src, "sha256": wanted[src]} for name, src in contract["first_script"].items()}
    return {"paths": len(paths), "method_checks": 2 * len(paths), "status": "pass", "first_script": first}

def main():
    a = argparse.ArgumentParser()
    a.add_argument("mode", choices=("generate", "serve", "verify"))
    a.add_argument("root", type=Path)
    a.add_argument("contract", type=Path)
    a.add_argument("--port", type=int, default=4173)
    p = a.parse_args()
    root = p.root.resolve(strict=True)
    actual = build_contract(root)
    if p.mode == "generate":
        p.contract.write_text(json.dumps(actual, indent=2, sort_keys=True) + "\n")
        return
    if json.loads(p.contract.read_text()) != actual:
        raise SystemExit("HOLD: contract does not match the build")
    if p.mode == "verify":
        print(json.dumps(verify(actual, p.port)))
        return
    handler = partial(Handler, contract=actual, directory=str(root))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", p.port), handler)
    with server:
        server.serve_forever()

if __name__ == "__main__":
    main()
