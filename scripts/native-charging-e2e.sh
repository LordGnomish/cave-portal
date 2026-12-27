#!/usr/bin/env bash
# Public synthetic evidence only. No live endpoint, no credentials.
set -euo pipefail
test "$(uname -m)" = x86_64
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export BLOOD_CACHE_DIR="$tmp/cache" BLOOD_TOOLCHAIN=local NO_COLOR=1
export BLOOD_CC="$(command -v clang)"
test -x "$BLOOD_CC"
mkdir "$tmp/toolchain" "$tmp/backend"
curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' --max-time 180 --output "$tmp/compiler.tar.gz" https://github.com/anomalyco/blood/releases/download/v0.0.23/blood-0.0.23-linux-x86_64.tar.gz
printf '%s  %s\n' 22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a "$tmp/compiler.tar.gz" | sha256sum --check
tar --extract --gzip --file "$tmp/compiler.tar.gz" --directory "$tmp/toolchain" --no-same-owner --no-same-permissions
blood="$tmp/toolchain/blood"
test -x "$blood"
cd "$tmp/backend"
git init -q
GIT_TERMINAL_PROMPT=0 git -c credential.helper= fetch -q --depth=1 https://github.com/LordGnomish/evcc-blood.git f4f98faee911f301e91406036dc8a0b3eaec437a
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = f4f98faee911f301e91406036dc8a0b3eaec437a
test "$(git rev-parse HEAD^{tree})" = a62dc772cde8c5f1042668dc330c569e83338141
"$blood" pkg lock
"$blood" check
"$blood" build experiment.main --release -o "$tmp/program"
sha256sum "$tmp/program"
python3 scripts/check_charging_client.py "$tmp/program" blood
python3 - "$tmp/program" "$root/contracts/native-charging-client-v1.json" "$tmp/actual.json" <<'PY'
import json,sys,subprocess
from pathlib import Path
program, expected_path, actual_path = sys.argv[1:]
def pairs(rows):
    out={}
    for k,v in rows:
        if k in out: raise ValueError("duplicate key")
        out[k]=v
    return out
def invalid(_):raise ValueError("nonfinite")
def parse(s):return json.loads(s,object_pairs_hook=pairs,parse_constant=invalid)
def exact(a,b):
    if type(a) is not type(b):return False
    if isinstance(a,dict):return a.keys()==b.keys() and all(exact(a[k],b[k]) for k in a)
    if isinstance(a,list):return len(a)==len(b) and all(exact(x,y) for x,y in zip(a,b))
    return a==b
f=parse(Path('fixtures/charging-client-v1.json').read_text())
actual=[]
for i,want in enumerate(f['cases']):
    p=subprocess.run([program,'charging-client',str(i)],capture_output=True,timeout=3,check=True)
    if p.stderr or len(p.stdout)>16384 or not exact(parse(p.stdout),want):raise SystemExit(f'Native charging mismatch {i}')
    actual.append(parse(p.stdout))
result={'contract':f['name'],'cases':actual}
if not exact(parse(Path(expected_path).read_text()),result):raise SystemExit('Native output differs from client bundle')
Path(actual_path).write_text(json.dumps(result,sort_keys=True,indent=2,ensure_ascii=True)+"\n")
print(f"Verified fresh Blood charging native output: {len(actual)} cases")
PY
cmp "$tmp/actual.json" "$root/contracts/native-charging-client-v1.json"
cp "$tmp/actual.json" "$root/contracts/native-charging-client-v1.json"
sha256sum "$root/contracts/native-charging-client-v1.json"

# The same freshly compiled backend is independently exercised on actual sequential modeled slots.
python3 "$root/scripts/export-native-hems.py" "$tmp/backend" "$tmp/program" blood "$tmp/hems-actual.json"
cmp "$tmp/hems-actual.json" "$root/contracts/native-hems-client-v1.json"
cp "$tmp/hems-actual.json" "$root/contracts/native-hems-client-v1.json"
sha256sum "$root/contracts/native-hems-client-v1.json"
