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
GIT_TERMINAL_PROMPT=0 git -c credential.helper= fetch -q --depth=1 https://github.com/LordGnomish/cave-smart-home-blood.git 69a2634eeb2f67c25b0bfd998badf36b7098b650
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = 69a2634eeb2f67c25b0bfd998badf36b7098b650
test "$(git rev-parse HEAD^{tree})" = b103af762858418ca8c1616ac8e0ea286c3b5952
"$blood" pkg lock
"$blood" check
"$blood" build experiment.main --release -o "$tmp/program"
sha256sum "$tmp/program"
python3 scripts/check_room_client.py "$tmp/program" blood
(cd research/hue_direct && "$blood" build hue_wire_probe.main --release -o "$tmp/hue-wire-probe")
python3 scripts/check_hue_wire_room_client.py blood "$tmp/hue-wire-probe" "$tmp/program"
python3 - "$tmp/program" "$tmp/hue-wire-probe" "$root/contracts/native-room-client-v1.json" "$tmp/actual.json" <<'PY'
import json, subprocess, sys
from pathlib import Path
from scripts.check_room_client import parse, exact
program, probe, expected_path, actual_path = sys.argv[1:]
p = subprocess.run([probe],capture_output=True,timeout=10,check=True)
if p.stderr: raise SystemExit('wire probe stderr')
packed = [int(x) for x in p.stdout.splitlines()]
if packed != [1876791,63,15,2560051,23,0,0,0]: raise SystemExit('wire ABI mismatch')
fixture = parse(Path("fixtures/room-client-envelope-v1.json").read_text())
actual = []
for i, expected in enumerate(fixture["cases"]):
    if i < 7:
        argv = [program,"room-client",str(i)]
    else:
        # Cases 7/8/9 now consume actual native C parser output.
        fixture_index, identity = {7:(1,1),8:(0,1),9:(1,0)}[i]
        v = packed[fixture_index]
        argv = [program,"hue-wire-room-client",*map(str,[v&1,(v>>1)&1,(v>>2)&1,(v>>3)&1,identity])]
    r = subprocess.run(argv,capture_output=True,timeout=3,check=True)
    if r.stderr or len(r.stdout)>16384 or not exact(parse(r.stdout),expected):
        raise SystemExit(f"Native fixture mismatch at {i}")
    actual.append(parse(r.stdout))
result = {"contract":fixture["name"],"evaluation_now":fixture["evaluation_now"],"cases":actual}
if not exact(parse(Path(expected_path).read_text()),result):
    raise SystemExit("Native output differs from client bundle")
Path(actual_path).write_text(json.dumps(result,sort_keys=True,indent=2,ensure_ascii=True)+"\n")
print(f"Verified fresh Blood native and wire-parser output: {len(actual)} cases")
PY
cmp "$tmp/actual.json" "$root/contracts/native-room-client-v1.json"
# The client build consumes freshly emitted bytes, not a separately edited fixture.
cp "$tmp/actual.json" "$root/contracts/native-room-client-v1.json"
sha256sum "$root/contracts/native-room-client-v1.json"
