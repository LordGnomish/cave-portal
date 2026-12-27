from __future__ import annotations
import argparse, base64, json, pathlib, re, subprocess, sys, uuid
from urllib.parse import urlsplit, quote
P=pathlib.Path
def load(path):
    def pairs(xs):
        d={}
        for k,v in xs:
            if k in d: raise ValueError(f"duplicate JSON key {k}")
            d[k]=v
        return d
    return json.loads(P(path).read_text(encoding="utf-8"), object_pairs_hook=pairs)
def save(path,data):
    P(path).write_text(json.dumps(data,indent=2,sort_keys=True)+"\n",encoding="utf-8")
def require(ok,msg):
    if not ok: raise ValueError(msg)
def tracked(root):
    p=subprocess.run(["git","-C",str(root),"ls-files","-z"],check=True,capture_output=True)
    return [x.decode("utf-8") for x in p.stdout.split(b"\0") if x]
def license_gate(root,out):
    choices=[n for n in tracked(root) if re.fullmatch(r"(LICENSE|LICENCE|COPYING)(\.(txt|md))?",n,re.I)]
    present=[n for n in choices if (root/n).is_file() and not (root/n).is_symlink() and (root/n).stat().st_size>100]
    save(out,{"first_party_license":"declared" if present else "HOLD","paths":present,"legal_review":"not_asserted"})
    require(bool(present),"HOLD: no owner-selected first-party license text; do not infer one")
def sarif_gate(path,out):
    files=sorted(P(path).rglob("*.sarif"))
    require(bool(files),"missing CodeQL SARIF")
    total=0;run_count=0;findings=0;files_count=0
    for p in files:
        d=load(p)
        require(d.get("version")=="2.1.0" and isinstance(d.get("runs"),list) and d["runs"],"malformed SARIF")
        for r in d["runs"]:
            require("codeql" in r.get("tool",{}).get("driver",{}).get("name","").lower(),"not CodeQL output")
            require(isinstance(r.get("results"),list),"missing SARIF results")
            for inv in r.get("invocations",[]):
                require(inv.get("executionSuccessful",True) is True,"analysis invocation unsuccessful")
            run_count+=1
            findings+=len(r["results"])
            files_count+=len(r.get("artifacts",[]))
    save(out,{"scanner":"CodeQL","files":len(files),"runs":run_count,"findings":findings,"sarif_artifact_entries":files_count,"scope":"configured supported language; extraction limitations apply"})
    require(run_count>0 and findings==0,"CodeQL security findings present")

ALLOW={"MIT","Apache-2.0","MPL-2.0","ISC","BSD-3-Clause"}
def lock_inventory(path,out):
    d=load(path)
    require(d.get("lockfileVersion")==3 and isinstance(d.get("packages"),dict),"expected npm lock v3")
    packages=d["packages"]
    require(packages.get("",{}).get("name")=="cave-portal","wrong root")
    records=[];bad=[]
    for name,p in packages.items():
        if not name: continue
        try:
            require(name.startswith("node_modules/"),"unsupported package location")
            require(isinstance(p,dict) and p.get("version"),"missing resolved package version")
            url=urlsplit(p.get("resolved",""))
            require(url.scheme=="https" and url.netloc=="registry.npmjs.org" and not url.query and not url.fragment,"noncanonical npm registry download")
            alg,data=p.get("integrity","").split("-",1)
            require(alg=="sha512" and len(base64.b64decode(data,validate=True))==64,"invalid SHA512")
            require(p.get("license") in ALLOW,"unknown/unreviewed declared license")
            records.append({"path":name,"version":p["version"],"license":p["license"]})
        except (ValueError,TypeError) as e:bad.append({"path":name,"reason":str(e)})
    require(bool(records),"no resolved dependencies")
    save(out,{"scope":"all resolved lock entries incl dev/optional","packages":records,"rejected":bad,"notice":"declared SPDX inventory only; MPL-2.0 file-level notice/source obligations require distribution review"})
    require(not bad,"dependency identity/integrity/license policy failure")
def source_lock_document(lockfile,serial):
    d=load(lockfile)
    require(d.get("lockfileVersion")==3 and isinstance(d.get("packages"),dict),"expected npm lock v3")
    records=[]
    for path,p in sorted(d["packages"].items()):
        if not path: continue
        name=path.rsplit("node_modules/",1)[-1]
        version=p["version"]
        require(path.startswith("node_modules/") and isinstance(version,str) and bool(version),"unresolved lock entry")
        require(p["license"] in ALLOW,"unreviewed declared license")
        alg,digest=p["integrity"].split("-",1);raw=base64.b64decode(digest,validate=True)
        require(alg=="sha512" and len(raw)==64,"invalid lock integrity")
        records.append({"type":"library","name":name,"version":version,"bom-ref":path,
            "purl":"pkg:npm/"+quote(name,safe="/")+"@"+quote(version,safe=""),
            "hashes":[{"alg":"SHA-512","content":raw.hex()}],
            "licenses":[{"license":{"id":p["license"]}}],
            "properties":[{"name":"cave:npm-lock-entry","value":path},{"name":"cave:dev","value":str(p.get("dev",False)).lower()},{"name":"cave:optional","value":str(p.get("optional",False)).lower()}]})
    require(bool(records),"no resolved components")
    return {"bomFormat":"CycloneDX","specVersion":"1.5","serialNumber":serial,"version":1,"metadata":{"component":{"type":"application","name":"cave-portal","bom-ref":"cave-portal-source"},"properties":[{"name":"cave:scope","value":"Source lock inventory including dev/optional dependencies; dependency edges not asserted; root version not declared"}]},"components":records}
def make_sbom(lockfile,out):
    # CycloneDX 1.5 recommends a fresh RFC 4122 UUID serial per generated BOM.
    # The pinned actions/attest parser additionally requires this field.
    save(out,source_lock_document(lockfile,uuid.uuid4().urn))
def source_lock_attestation_gate(lockfile,sbomfile,out):
    d=load(sbomfile)
    serial=d.get("serialNumber")
    require(isinstance(serial,str) and re.fullmatch(r"urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",serial),"missing/invalid RFC 4122 UUIDv4 source SBOM serial")
    # Exact per-lock-entry metadata, hashes, licenses and scope must survive.
    require(d==source_lock_document(lockfile,serial),"source-lock SBOM differs from exact lock inventory or attestation scope")
    require(P(sbomfile).stat().st_size<=16*1024*1024,"SBOM exceeds pinned attestation parser size limit")
    save(out,{"status":"attestation_input_compatible","predicate_type":"https://cyclonedx.org/bom","spec_version":"1.5","serial_number":serial,"lock_entries":len(d["components"]),"scope":"source lock inventory, not byte-level runtime or artifact SBOM","attestation_created":False})
def sbom_gate(lockfile,sbomfile,out):
    l=load(lockfile);d=load(sbomfile)
    require(d.get("bomFormat")=="CycloneDX" and isinstance(d.get("components"),list) and d["components"],"missing CycloneDX component inventory")
    # Identity coverage uses package name/version; nested copies are not silently treated as full artifact graph.
    expected={(n.rsplit("node_modules/",1)[-1],p["version"]) for n,p in l["packages"].items() if n}
    actual={(c.get("name",""),c.get("version","")) for c in d["components"]}
    actual|={(c.get("group","")+"/"+c.get("name",""),c.get("version","")) for c in d["components"] if c.get("group")}
    missing=sorted(expected-actual)
    save(out,{"expected_distinct_package_versions":len(expected),"sbom_components":len(d["components"]),"missing":missing,"scope":"source lock SBOM, not a byte-level artifact SBOM"})
    require(not missing,"SBOM omitted resolved package identities")
def main():
    a=argparse.ArgumentParser();a.add_argument("mode",choices=["license","sarif","lock","make-sbom","sbom","source-lock-attestation"]);a.add_argument("input");a.add_argument("output");a.add_argument("--sbom")
    p=a.parse_args()
    try:
        if p.mode=="license":license_gate(P(p.input),p.output)
        elif p.mode=="sarif":sarif_gate(p.input,p.output)
        elif p.mode=="lock":lock_inventory(p.input,p.output)
        elif p.mode=="make-sbom":make_sbom(p.input,p.output)
        elif p.mode=="source-lock-attestation":require(bool(p.sbom),"missing SBOM argument");source_lock_attestation_gate(p.input,p.sbom,p.output)
        else:require(bool(p.sbom),"missing SBOM argument");sbom_gate(p.input,p.sbom,p.output)
    except (ValueError,KeyError,TypeError,OSError,subprocess.SubprocessError) as e:print(f"Security evidence HOLD: {e}",file=sys.stderr);return 1
    return 0
if __name__=="__main__":sys.exit(main())
