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
GIT_TERMINAL_PROMPT=0 git -c credential.helper= fetch -q --depth=1 https://github.com/LordGnomish/cave-smart-home-blood.git 224378a59284e5d06d5fab856cbbe6e0dbb29c78
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = 224378a59284e5d06d5fab856cbbe6e0dbb29c78
test "$(git rev-parse HEAD^{tree})" = d79ff6a82d033930b735071197f1ed149ebf00cd
"$blood" pkg lock
"$blood" check
"$blood" build experiment.main --release -o "$tmp/program"
sha256sum "$tmp/program"
python3 scripts/check_room_client.py "$tmp/program" blood
python3 - "$tmp/program" "$root/contracts/native-room-client-v1.json" "$tmp/actual.json" <<'PY'
import json, subprocess, sys
from pathlib import Path
from scripts.check_room_client import parse, exact
program, expected_path, actual_path = sys.argv[1:]
fixture = parse(Path("fixtures/room-client-envelope-v1.json").read_text())
actual = []
for i, expected in enumerate(fixture["cases"]):
    r = subprocess.run([program, "room-client", str(i)],capture_output=True,timeout=3,check=True)
    if r.stderr or len(r.stdout)>16384 or not exact(parse(r.stdout),expected):
        raise SystemExit(f"Native fixture mismatch at {i}")
    actual.append(parse(r.stdout))
result = {"contract":fixture["name"],"evaluation_now":fixture["evaluation_now"],"cases":actual}
if not exact(parse(Path(expected_path).read_text()),result):
    raise SystemExit("Native output differs from client bundle")
Path(actual_path).write_text(json.dumps(result,sort_keys=True,indent=2,ensure_ascii=True)+"\n")
print(f"Verified fresh Blood native output: {len(actual)} cases")
PY
cmp "$tmp/actual.json" "$root/contracts/native-room-client-v1.json"
# The client build consumes freshly emitted bytes, not a separately edited fixture.
cp "$tmp/actual.json" "$root/contracts/native-room-client-v1.json"
sha256sum "$root/contracts/native-room-client-v1.json"
