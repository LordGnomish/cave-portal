import hashlib, http.client, http.server, importlib.util, json, re, subprocess, sys, tempfile, threading, unittest
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('cave_headers', ROOT / 'deployment' / 'headers.py')
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)
NO_INLINE = ROOT / 'deployment' / 'no_inline.py'
PANEL = ROOT / 'contracts' / 'panel-1.json'
PANEL_SHA256 = 'bf7ed13525354f2690592c2b1696c34f63313a45135eba1d17f01093b7efe5f4'

BOOT = '__sveltekit_aaa = {}; const element = document.currentScript.parentElement; kit.start(app,element);'
LINK = '/_app/immutable/entry/start.js'

def script_name(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]

def inline_page(text=BOOT, link=LINK):
    return ('<html><head><link href="' + link + '" rel="modulepreload"></head><body>'
            '<div class="cave-root"><script>' + text + '</script></div></body></html>')

def external_page(root, text, link=LINK):
    """A page as no_inline.py leaves it, with the script file beside it."""
    name = script_name(text)
    first = root / '_app/immutable/first'
    first.mkdir(parents=True, exist_ok=True)
    (first / (name + '.js')).write_text(text)
    return ('<html><head><link href="' + link + '" rel="modulepreload"></head><body>'
            '<div class="cave-root"><script src="/_app/immutable/first/' + name + '.js"></script></div></body></html>')

def make_root():
    tmp = tempfile.TemporaryDirectory()
    root = Path(tmp.name)
    entry = root / '_app/immutable/entry'
    entry.mkdir(parents=True)
    (entry / 'start.js').write_text('export const start=1;')
    return tmp, root

def fixture_pages(root):
    """Four pages, each with its own bootstrap text, as they stand after no_inline.py."""
    pages = {}
    for name, tail in (('index.html', ''), ('home.html', ',3'), ('sign-in.html', ',4'), ('new.html', ',5')):
        text = BOOT.replace('kit.start(app,element)', 'kit.start(app,element' + tail + ')')
        pages[name] = external_page(root, text)
        (root / name).write_text(pages[name])
    return pages

class NoInline(unittest.TestCase):
    def setUp(self):
        self.tmp, self.root = make_root()
        self.addCleanup(self.tmp.cleanup)
        self.pages = {'index.html': inline_page(),
                      'home.html': inline_page(BOOT.replace('element)', 'element,3)'))}
        for name, page in self.pages.items():
            (self.root / name).write_text(page)

    def run_no_inline(self):
        cmd = [sys.executable, '-I', str(NO_INLINE), str(self.root)]
        return subprocess.run(cmd, capture_output=True, text=True)

    def snapshot(self):
        return {p.relative_to(self.root).as_posix(): p.read_bytes()
                for p in self.root.rglob('*') if p.is_file()}

    def test_moves_each_script_into_its_own_file(self):
        result = self.run_no_inline()
        self.assertEqual(result.returncode, 0, result.stderr)
        for name, page in self.pages.items():
            inner = page.split('<script>')[1].split('</script>')[0]
            digest = script_name(inner)
            js = self.root / '_app/immutable/first' / (digest + '.js')
            self.assertEqual(js.read_text(), inner)
            moved = '<script src="/_app/immutable/first/' + digest + '.js"></script>'
            self.assertEqual((self.root / name).read_text(),
                             page.replace('<script>' + inner + '</script>', moved))

    def test_same_script_in_two_pages_is_one_file(self):
        (self.root / 'home.html').write_text(self.pages['index.html'])
        result = self.run_no_inline()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / 'home.html').read_text(), (self.root / 'index.html').read_text())
        self.assertEqual(len(list((self.root / '_app/immutable/first').iterdir())), 1)

    def test_each_mistake_stops_the_run_and_changes_nothing(self):
        mistakes = {
            'no script': self.pages['index.html'].replace('<script>' + BOOT + '</script>', ''),
            'two scripts': self.pages['index.html'].replace('</body>', '<script>alert(1)</script></body>'),
            'attribute': self.pages['index.html'].replace('<script>', '<script type="module">'),
            'already moved': self.pages['index.html'].replace(
                '<script>' + BOOT + '</script>',
                '<script src="/_app/immutable/first/' + script_name(BOOT) + '.js"></script>'),
        }
        for label, page in mistakes.items():
            with self.subTest(label):
                (self.root / 'index.html').write_text(page)
                before = self.snapshot()
                result = self.run_no_inline()
                self.assertEqual(result.returncode, 1)
                self.assertIn('index.html', result.stderr + result.stdout)
                self.assertEqual(self.snapshot(), before)
                (self.root / 'index.html').write_text(self.pages['index.html'])

    def test_one_bad_page_never_leaves_the_other_changed(self):
        (self.root / 'home.html').write_text(self.pages['home.html'].replace('<script>', '<script defer>'))
        before = self.snapshot()
        result = self.run_no_inline()
        self.assertEqual(result.returncode, 1)
        self.assertIn('home.html', result.stderr + result.stdout)
        self.assertEqual(self.snapshot(), before)

class Headers(unittest.TestCase):
    def setUp(self):
        self.tmp, self.root = make_root()
        self.addCleanup(self.tmp.cleanup)
        self.pages = fixture_pages(self.root)

    def replace(self, original, new):
        (self.root / 'index.html').write_text(self.pages['index.html'].replace(original, new))

    def test_panel_file_is_pinned(self):
        self.assertEqual(hashlib.sha256(PANEL.read_bytes()).hexdigest(), PANEL_SHA256)

    def test_headers_are_the_ones_of_the_file(self):
        panel = json.loads(PANEL.read_text())
        d = h.build_contract(self.root)
        self.assertEqual(d['contract'], panel['contract'])
        self.assertEqual(d['never'], panel['never'])
        without_tls = {k: v for k, v in panel['headers'].items() if k != 'Strict-Transport-Security'}
        self.assertEqual(d['headers'], without_tls)
        self.assertNotIn('Strict-Transport-Security', d['headers'])

    def test_page_sha256_of_all_pages(self):
        d = h.build_contract(self.root)
        self.assertEqual(d['page_sha256'],
                         {name: hashlib.sha256(page.encode()).hexdigest() for name, page in self.pages.items()})

    def test_the_contract_names_the_script_of_each_page_and_every_script_and_style(self):
        (self.root / '_app/immutable/entry/main.css').write_text('p{}')
        d = h.build_contract(self.root)
        scripts = {name: re.search(r'<script src="([^"]*)"', page).group(1) for name, page in self.pages.items()}
        self.assertEqual(d['first_script'], scripts)
        self.assertEqual(len(set(scripts.values())), 4)
        files = [LINK, '/_app/immutable/entry/main.css', *scripts.values()]
        self.assertEqual(d['asset_sha256'], {f: hashlib.sha256((self.root / f[1:]).read_bytes()).hexdigest() for f in files})

    def test_new_page_goes_through_every_check(self):
        page = external_page(self.root, BOOT.replace('element)', 'element,9)'))
        (self.root / 'about.html').write_text(page)
        self.assertIn('about.html', h.build_contract(self.root)['page_sha256'])
        for right, wrong in (
            ('<script src=', '<script>alert(1)</script><script src='),
            ('</body>', '<script src="/_app/immutable/first/0000000000000000.js"></script></body>'),
            ('class="cave-root"', 'class="cave-root" style="color:red"'),
            ('class="cave-root"', 'class="wrong-wrapper"'),
            ('<div class', '<div onclick="x()" class'),
            ('entry/start.js', 'entry/gone.js'),
            ('<body>', '<body>\r'),
        ):
            (self.root / 'about.html').write_text(page.replace(right, wrong))
            with self.subTest(wrong=wrong):
                self.assertRaises(ValueError, h.build_contract, self.root)
            (self.root / 'about.html').write_text(page)

    def test_inline_script_refused_in_every_page(self):
        for name, page in self.pages.items():
            with self.subTest(name=name):
                path = self.root / name
                path.write_text(re.sub(r'<script src="[^"]*"></script>', '<script>alert(1)</script>', page))
                self.assertRaises(ValueError, h.build_contract, self.root)
                path.write_text(page)

    def test_script_name_must_match_its_text(self):
        for name, page in self.pages.items():
            with self.subTest(name=name):
                src = re.search(r'src="([^"]*)"', page).group(1)
                js = self.root / src.lstrip('/')
                original = js.read_text()
                js.write_text(original + ' ')
                self.assertRaises(ValueError, h.build_contract, self.root)
                js.write_text(original)

    def test_bootstrap_text_is_reviewed(self):
        text = 'alert(1)'
        first = self.root / '_app/immutable/first'
        first.mkdir(exist_ok=True)
        (first / (script_name(text) + '.js')).write_text(text)
        old = re.search(r'src="[^"]*"', self.pages['index.html']).group(0)
        self.replace(old, 'src="/_app/immutable/first/' + script_name(text) + '.js"')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_second_script(self):
        self.replace('</body>', '<script src="/_app/immutable/first/aaaaaaaaaaaaaaaa.js"></script></body>')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_unknown_style(self):
        self.replace('class="cave-root"', 'class="cave-root" style="display:contents"')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_missing_wrapper(self):
        self.replace('class="cave-root"', 'class="wrong-wrapper"')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_event(self):
        self.replace('<div class', '<div onclick="x()" class')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_external(self):
        self.replace(LINK, 'https://example.invalid/start.js')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_symlink(self):
        (self.root / 'other').symlink_to(self.root / 'index.html')
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_missing_asset(self):
        (self.root / '_app/immutable/entry/start.js').unlink()
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_missing_script_file(self):
        src = re.search(r'src="([^"]*)"', self.pages['index.html']).group(1)
        (self.root / src.lstrip('/')).unlink()
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_html_in_a_folder_is_a_mistake(self):
        (self.root / '_app/home.html').write_text(self.pages['home.html'])
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_missing_index(self):
        (self.root / 'index.html').unlink()
        self.assertRaises(ValueError, h.build_contract, self.root)

    def test_serve_and_verify(self):
        contract = h.build_contract(self.root)
        asked = set()
        h.Handler.log_message = lambda handler, *_: asked.add((handler.command, handler.path))
        handler = partial(h.Handler, contract=contract, directory=str(self.root))
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        verify = partial(h.verify, contract, server.server_port)
        said = verify()
        self.assertEqual(said['first_script'], {name: {'path': path, 'sha256': contract['asset_sha256'][path]}
                                                for name, path in contract['first_script'].items()})
        paths = {'/', '/index', '/index.html', '/home', '/home.html',
                 '/sign-in', '/sign-in.html', '/new', '/new.html', '/missing-fixture'}
        paths |= {'/' + p.relative_to(self.root).as_posix() for p in self.root.rglob('*')
                  if p.is_file() and p.suffix in ('.js', '.css')}
        self.assertEqual(asked, {(method, path) for method in ('GET', 'HEAD') for path in paths})
        client = http.client.HTTPConnection('127.0.0.1', server.server_port)
        for path, name in (('/', 'index.html'), ('/index.html', 'index.html'), ('/home', 'home.html'),
                           ('/sign-in', 'sign-in.html'), ('/new', 'new.html')):
            client.request('GET', path + '?invented')
            response = client.getresponse()
            self.assertEqual(response.read().decode(), self.pages[name])
            self.assertIsNone(response.getheader('Strict-Transport-Security'))
            self.assertIsNone(response.getheader('Server'))
            self.assertIsNone(response.getheader('Alt-Svc'))
        # The server sends one other byte in a page or in a script, and everything else is as it was.
        for name in [*self.pages, *(path[1:] for path in contract['asset_sha256'])]:
            file = self.root / name
            right = file.read_bytes()
            file.write_bytes(right[:-1] + b'?')
            with self.subTest(name=name):
                self.assertRaisesRegex(ValueError, 'served file differs', verify)
            file.write_bytes(right)

if __name__ == '__main__':
    unittest.main()
