#!/usr/bin/env python3
"""Build-bound static response policy for local Cave Portal, not deployed by this script."""
import argparse, base64, hashlib, html.parser, http.server, json, pathlib, re, urllib.request, urllib.error
from functools import partial
from pathlib import Path

# The addresses of the pages, and their files. Every other page is refused.
PAGES = {"/": "index.html", "/index.html": "index.html", "/home": "home.html", "/home.html": "home.html", "/sign-in": "sign-in.html", "/sign-in.html": "sign-in.html", "/new": "new.html", "/new.html": "new.html"}

def sha(value):
    return "'sha256-"+base64.b64encode(hashlib.sha256(value.encode("utf-8")).digest()).decode("ascii")+"'"

class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts=[]; self.active=False; self.refs=[]; self.wrapper_count=0
    def handle_starttag(self,tag,attrs):
        if len(attrs)!=len(dict(attrs)):raise ValueError("duplicate HTML attribute")
        a=dict(attrs)
        if any(k.startswith("on") for k in a):raise ValueError("inline event handler")
        if "style" in a:raise ValueError("inline style attribute forbidden")
        if tag=="div" and a.get("class")=="cave-root":self.wrapper_count+=1
        if tag in {"base","iframe","frame","object","embed"}:raise ValueError("unsupported active element")
        if tag=="style":raise ValueError("unreviewed inline style block")
        if tag=="script":
            if "src" in a:self.refs.append(a["src"])
            else:
                if self.active or attrs:raise ValueError("unreviewed inline script attributes")
                self.active=True;self.scripts.append("")
        if tag=="link" and a.get("rel") in ("modulepreload","stylesheet"):self.refs.append(a.get("href"))
        for k in ("src","href","action"):
            if k in a and a[k] and (a[k].strip().lower().startswith(("javascript:","data:","http:","https:","//"))):raise ValueError("external or active URI")
    def handle_endtag(self,tag):
        if tag=="script":self.active=False
    def handle_data(self,data):
        if self.active:self.scripts[-1]+=data

def build_contract(root):
    root=root.resolve(strict=True)
    if not root.is_dir():raise ValueError("missing static build root")
    files=list(root.rglob("*"))
    if any(p.is_symlink() or not (p.is_file() or p.is_dir()) for p in files):raise ValueError("nonregular build file")
    htmls=[p for p in files if p.is_file() and p.suffix.lower()==".html"]
    names = sorted(set(PAGES.values()))
    if sorted(htmls) != [root / name for name in names]:
        raise ValueError("review new HTML pages before publication")
    checked = {name: check_page(root, name) for name in names}
    pages = {name: page for name, (page, script) in checked.items()}
    scripts = " ".join(script for page, script in checked.values())
    csp="; ".join(["default-src 'none'","script-src 'self' "+scripts,"script-src-attr 'none'","style-src 'self'","style-src-attr 'none'","img-src 'self'","font-src 'self'","connect-src 'self'","object-src 'none'","base-uri 'none'","frame-ancestors 'none'","frame-src 'none'","form-action 'none'"])
    return {"schema":2,"scope":"static-local-deployment-proposal","page_sha256":pages,"headers":{"Content-Security-Policy":csp,"X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Permissions-Policy":"camera=(), microphone=(), geolocation=()"},"server_banner":"absent"}

def check_page(root, name):
    """Gives back two checksums: the one of the page, and the one of its only script."""
    body = (root / name).read_bytes()
    if b"\r" in body:raise ValueError("review non-LF HTML normalization")
    page=Page();page.feed(body.decode("utf-8"));page.close()
    if page.active or len(page.scripts)!=1 or page.wrapper_count!=1:raise ValueError("review changed Svelte hydration layout")
    # Hash only the single reviewed build-generated Svelte hydration block.
    # This is integrity authorization, not a substitute for source review/SAST.
    script=page.scripts[0]
    if not re.search(r"__sveltekit_[a-z0-9]+\s*=\s*\{",script) or "document.currentScript.parentElement" not in script or ".start(" not in script:raise ValueError("unexpected hydration bootstrap")
    for value in page.refs:
        if not isinstance(value,str) or not re.fullmatch(r"\./_app/immutable/[a-zA-Z0-9_./-]+\.(?:js|css)",value) or ".." in value.split("/"):raise ValueError("unexpected static resource")
        if not (root/value).is_file():raise ValueError("missing referenced asset")
    return hashlib.sha256(body).hexdigest(), sha(script)

def render_caddy(contract,proxy=False):
    # Example only: loopback origin, operator-owned path; edge TLS/auth separate.
    lines=["# Generated from the exact built HTML; candidate, not deployed.","(cave_headers) {","    header {","        defer"]
    for k,v in contract["headers"].items():lines.append(f'        {k} "{v}"')
    lines+=["        -Server","    }","}","http://127.0.0.1:8080 {","    import cave_headers"]
    if proxy:lines.append("    reverse_proxy 127.0.0.1:8081") # the origin there has to find home.html for /home
    else:lines += ["    root * /srv/cave-portal", "    try_files {path} {path}.html", "    file_server"]
    lines += ["    handle_errors {","        import cave_headers","        respond {http.error.status_text} {http.error.status_code}","    }","}",""]
    return "\n".join(lines)

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*args,contract,**kw):
        self.contract=contract;super().__init__(*args,**kw)
    def send_response(self,code,message=None):
        self.log_request(code);self.send_response_only(code,message);self.send_header("Date",self.date_time_string())
    def end_headers(self):
        for k,v in self.contract["headers"].items():self.send_header(k,v)
        super().end_headers()
    def translate_path(self, path):
        name = PAGES.get(path.partition("?")[0])
        return super().translate_path("/" + name if name else path)
    def list_directory(self,path):
        self.send_error(404);return None

def verify(root,contract,port):
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    paths = [*PAGES, "/missing-fixture"]
    paths+=["/"+p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and p.suffix in (".js",".css")]
    for path in paths:
        for method in ("GET","HEAD"):
            try: response=opener.open(urllib.request.Request(f"http://127.0.0.1:{port}"+path,method=method),timeout=3)
            except urllib.error.HTTPError as e:response=e
            with response:
                if response.status!=(404 if path=="/missing-fixture" else 200):raise ValueError("unexpected response status")
                for k,v in contract["headers"].items():
                    if response.headers.get_all(k)!=[v]:raise ValueError("wrong, absent or duplicate "+k)
                if response.headers.get_all("Server"):raise ValueError("server banner not removed")
                if method == "GET" and path in PAGES:
                    page = hashlib.sha256(response.read()).hexdigest()
                    if page != contract["page_sha256"][PAGES[path]]:
                        raise ValueError("served HTML differs from CSP-bound artifact")
    return {"paths":len(paths),"method_checks":2*len(paths),"status":"pass"}

def main():
    a=argparse.ArgumentParser();a.add_argument("mode",choices=("generate","serve","verify"));a.add_argument("root",type=Path);a.add_argument("contract",type=Path);a.add_argument("--caddy",type=Path);a.add_argument("--caddy-proxy",type=Path);a.add_argument("--port",type=int,default=4173);p=a.parse_args()
    root=p.root.resolve(strict=True);actual=build_contract(root)
    if p.mode=="generate":
        p.contract.write_text(json.dumps(actual,indent=2,sort_keys=True)+"\n")
        if p.caddy:p.caddy.write_text(render_caddy(actual))
        if p.caddy_proxy:p.caddy_proxy.write_text(render_caddy(actual,proxy=True))
        return
    if json.loads(p.contract.read_text())!=actual:raise SystemExit("HOLD: contract does not match built HTML")
    if p.mode=="verify":print(json.dumps(verify(root,actual,p.port)));return
    server=http.server.ThreadingHTTPServer(("127.0.0.1",p.port),partial(Handler,contract=actual,directory=str(root)))
    with server:server.serve_forever()
if __name__=="__main__":main()
