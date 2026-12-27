import json, tempfile, subprocess, unittest
from pathlib import Path
import security_gate as g
class GateTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.out=self.root/"out.json"
    def tearDown(self): self.temp.cleanup()
    def jsonfile(self,name,obj):
        p=self.root/name;p.write_text(json.dumps(obj));return p
    def repo(self):
        subprocess.run(["git","init","-q",str(self.root)],check=True)
    def commit_path(self,path,contents):
        p=self.root/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(contents)
        subprocess.run(["git","-C",str(self.root),"add",path],check=True)
    def sarif(self,results=None,driver="CodeQL",invocations=None):
        d=self.root/"sarif";d.mkdir()
        (d/"scan.sarif").write_text(json.dumps({"version":"2.1.0","runs":[{"tool":{"driver":{"name":driver}},"results":results or [],"invocations":invocations or [{"executionSuccessful":True}]}]}))
        return d
    def test_sarif_clean(self): g.sarif_gate(self.sarif(),self.out)
    def test_sarif_missing(self):
        with self.assertRaises(ValueError):g.sarif_gate(self.root,self.out)
    def test_sarif_findings(self):
        with self.assertRaises(ValueError):g.sarif_gate(self.sarif([{"ruleId":"test"}]),self.out)
    def test_sarif_wrong_tool(self):
        with self.assertRaises(ValueError):g.sarif_gate(self.sarif(driver="other"),self.out)
    def test_sarif_incomplete(self):
        with self.assertRaises(ValueError):g.sarif_gate(self.sarif(invocations=[{"executionSuccessful":False}]),self.out)
    def test_license_absent(self):
        self.repo()
        with self.assertRaises(ValueError):g.license_gate(self.root,self.out)
        self.assertEqual(json.loads(self.out.read_text())["first_party_license"],"HOLD")
    def test_license_untracked(self):
        self.repo();(self.root/"LICENSE").write_text("a"*101)
        with self.assertRaises(ValueError):g.license_gate(self.root,self.out)
    def test_license_declared(self):
        self.repo();self.commit_path("LICENSE","fixture owner-selected license text "+"a"*101)
        g.license_gate(self.root,self.out)
    def lock(self,**changes):
        import base64
        p={"version":"1.0.0","resolved":"https://registry.npmjs.org/fixture/-/fixture-1.0.0.tgz","integrity":"sha512-"+base64.b64encode(bytes(64)).decode(),"license":"MIT"}
        p.update(changes)
        return self.jsonfile("lock.json",{"lockfileVersion":3,"packages":{"":{"name":"cave-portal"},"node_modules/fixture":p}})
    def test_lock_valid(self):g.lock_inventory(self.lock(),self.out)
    def test_lock_unknown_license(self):
        with self.assertRaises(ValueError):g.lock_inventory(self.lock(license="unknown"),self.out)
    def test_lock_registry(self):
        with self.assertRaises(ValueError):g.lock_inventory(self.lock(resolved="https://fixture.invalid/pkg"),self.out)
    def test_lock_integrity(self):
        with self.assertRaises(ValueError):g.lock_inventory(self.lock(integrity="sha512-abc"),self.out)
    def test_sbom_valid(self):
        l=self.lock();bom=self.root/"bom.json";g.make_sbom(l,bom);g.sbom_gate(l,bom,self.out)
    def test_attestation_source_lock_serial_and_exact_content(self):
        import uuid
        l=self.lock();bom=self.root/"bom.json";g.make_sbom(l,bom)
        d=json.loads(bom.read_text());self.assertEqual(uuid.UUID(d["serialNumber"]).version,4)
        g.source_lock_attestation_gate(l,bom,self.out)
        verdict=json.loads(self.out.read_text())
        self.assertEqual(verdict["predicate_type"],"https://cyclonedx.org/bom")
        self.assertEqual(verdict["lock_entries"],1);self.assertFalse(verdict["attestation_created"])
        g.make_sbom(l,bom);updated=json.loads(bom.read_text())
        self.assertNotEqual(d.pop("serialNumber"),updated.pop("serialNumber"));self.assertEqual(d,updated)
    def test_attestation_rejects_missing_invalid_or_changed_source_lock(self):
        l=self.lock();bom=self.root/"bom.json";g.make_sbom(l,bom)
        original=json.loads(bom.read_text())
        for key,value in [("serialNumber",None),("serialNumber","urn:uuid:fake"),("specVersion","1.7"),("components",[]),("metadata",{"component":{"name":"fake"}})]:
            d=dict(original)
            if value is None:d.pop(key)
            else:d[key]=value
            bom.write_text(json.dumps(d))
            with self.subTest(key=key,value=value),self.assertRaises(ValueError):g.source_lock_attestation_gate(l,bom,self.out)
        d=json.loads(json.dumps(original));d["components"][0]["hashes"][0]["content"]="1"*128
        bom.write_text(json.dumps(d))
        with self.assertRaises(ValueError):g.source_lock_attestation_gate(l,bom,self.out)
    def test_sbom_omission(self):
        l=self.lock();bom=self.jsonfile("bom.json",{"bomFormat":"CycloneDX","components":[{"name":"other","version":"1"}]})
        with self.assertRaises(ValueError):g.sbom_gate(l,bom,self.out)
if __name__=="__main__":unittest.main()
