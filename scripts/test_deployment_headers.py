import hashlib, http.client, http.server, importlib.util, tempfile, threading, unittest
from functools import partial
from pathlib import Path
spec=importlib.util.spec_from_file_location('cave_headers',Path(__file__).resolve().parents[1]/'deployment/headers.py');h=importlib.util.module_from_spec(spec);spec.loader.exec_module(h)
GOOD='<html><head><link href="./_app/immutable/entry/start.js" rel="modulepreload"></head><body><div class="cave-root"><script>__sveltekit_aaa = {}; const element = document.currentScript.parentElement; kit.start(app,element);</script></div></body></html>'
HOME = GOOD.replace('kit.start(app,element)', 'kit.start(app,element,3)') # every other page has another script
SIGN_IN = GOOD.replace('kit.start(app,element)', 'kit.start(app,element,4)')
NEW = GOOD.replace('kit.start(app,element)', 'kit.start(app,element,5)')
PAGES = {'index.html': GOOD, 'home.html': HOME, 'sign-in.html': SIGN_IN, 'new.html': NEW}
class Contract(unittest.TestCase):
 def setUp(self):
    self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name);p=self.root/'_app/immutable/entry/start.js';p.parent.mkdir(parents=True);p.write_text('export const start=1;')
    for name, page in PAGES.items(): (self.root/name).write_text(page)
 def tearDown(self):self.tmp.cleanup()
 def replace(self,original,new): (self.root/'index.html').write_text(GOOD.replace(original,new))
 def test_valid(self):
    d=h.build_contract(self.root);self.assertEqual(d['headers']['X-Frame-Options'],'DENY');self.assertEqual(d['server_banner'],'absent');self.assertNotIn("'unsafe-inline'",d['headers']['Content-Security-Policy']);self.assertIn("style-src-attr 'none'",d['headers']['Content-Security-Policy']);self.assertNotIn("'unsafe-hashes'",d['headers']['Content-Security-Policy']);self.assertIn('        -Server',h.render_caddy(d))
 def test_script_hash_changed(self):
    old=h.build_contract(self.root);self.replace('kit.start(app,element)','kit.start(other,element)');self.assertNotEqual(old['headers']['Content-Security-Policy'],h.build_contract(self.root)['headers']['Content-Security-Policy'])
 def test_second_script(self):
    self.replace('</body>','<script>alert(1)</script></body>');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_unknown_style(self):
    self.replace('class="cave-root"','class="cave-root" style="display:contents"');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_missing_wrapper(self):
    self.replace('class="cave-root"','class="wrong-wrapper"');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_event(self):
    self.replace('<div class','<div onclick="x()" class');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_external(self):
    self.replace('./_app/immutable/entry/start.js','https://example.invalid/start.js');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_new_page(self):
    (self.root/'secondary.html').write_text('x');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_symlink(self):
    (self.root/'other').symlink_to(self.root/'index.html');self.assertRaises(ValueError,h.build_contract,self.root)
 def test_missing_asset(self):
    (self.root/'_app/immutable/entry/start.js').unlink();self.assertRaises(ValueError,h.build_contract,self.root)
 def test_checksums_of_all_pages(self):
    contract = h.build_contract(self.root)
    scripts = [h.sha(PAGES[name].split('<script>')[1].split('</script>')[0]) for name in sorted(PAGES)]
    self.assertIn("; script-src 'self' " + ' '.join(scripts) + ';', contract['headers']['Content-Security-Policy'])
    self.assertEqual(contract['page_sha256'], {name: hashlib.sha256(page.encode()).hexdigest() for name, page in PAGES.items()})
 def test_page_with_another_name(self):
    for path in ('about.html', '_app/home.html'): # also when it has a name that is known
        (self.root/path).write_text(HOME)
        with self.subTest(path): self.assertRaises(ValueError, h.build_contract, self.root)
        (self.root/path).unlink()
 def test_missing_page(self):
    for name, page in PAGES.items():
        (self.root/name).unlink()
        with self.subTest(name): self.assertRaises(ValueError, h.build_contract, self.root)
        (self.root/name).write_text(page)
 def test_each_added_page_goes_through_every_check(self):
    for name in ('home.html', 'sign-in.html', 'new.html'):
        for right, wrong in (
            ('</body>', '<script>alert(1)</script></body>'), # a script that nobody knows, beside the right one
            ('kit.start(', 'other('), # and in its place
            ('class="cave-root"', 'class="cave-root" style="color:red"'),
            ('class="cave-root"', 'class="wrong-wrapper"'),
            ('<div class', '<div onclick="x()" class'),
            ('entry/start.js', 'entry/gone.js'),
            ('<body>', '<body>\r'),
        ):
            path = self.root/name
            path.write_text(PAGES[name].replace(right, wrong))
            with self.subTest(name=name, wrong=wrong): self.assertRaises(ValueError, h.build_contract, self.root)
            path.write_text(PAGES[name])
 def test_serve_and_verify(self):
    contract = h.build_contract(self.root)
    asked = set()
    h.Handler.log_message = lambda handler, *_: asked.add((handler.command, handler.path))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), partial(h.Handler, contract=contract, directory=str(self.root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    self.addCleanup(server.server_close)
    self.addCleanup(server.shutdown)
    verify = partial(h.verify, self.root, contract, server.server_port)
    verify()
    paths = (
        '/', '/index.html', '/home', '/home.html', '/sign-in', '/sign-in.html', '/new', '/new.html',
        '/missing-fixture', '/_app/immutable/entry/start.js',
    )
    self.assertEqual(asked, {(method, path) for method in ('GET', 'HEAD') for path in paths})
    for name, page in PAGES.items():
        (self.root/name).write_text(page + ' ')
        with self.subTest(name): self.assertRaises(ValueError, verify)
        (self.root/name).write_text(page)
    client = http.client.HTTPConnection('127.0.0.1', server.server_port)
    for path, name in (('/home', 'home.html'), ('/sign-in', 'sign-in.html'), ('/new', 'new.html')):
        client.request('GET', path + '?invented')
        self.assertEqual(client.getresponse().read().decode(), PAGES[name])
 def test_caddy_finds_home(self):
    self.assertIn('\n    try_files {path} {path}.html\n', h.render_caddy(h.build_contract(self.root)))
if __name__=='__main__':unittest.main()
