# Release of the panel

Every push to `main` builds the panel out of exactly that one commit, signs
it on GitHub and publishes it as a pre-release. Nothing is deployed.

## What is built

`release` (`.github/workflows/release.yml`) installs the locked dependencies,
runs types, tests and the build twice; the two builds must be the same bytes.

- `panel.tar.gz`: exactly `build/`, `index.html` at the top, no folder around
  it, no links, files 0644, folders 0755, owner and group 0, the time of the
  commit, gzip without name and time.
- `panel.cdx.json`: all packages out of `package-lock.json`.
- `SHA256SUMS`: SHA-256 over both, by hand: `sha256sum --check SHA256SUMS`.

The release is the tag `build-<the 40 signs of the commit>` at that commit,
a pre-release with the three files. If the tag is there already, the
workflow fails and changes nothing. At the end it fetches the release again
and compares every byte, the commit of the tag, and both signatures. A pull
request does everything but signing and publishing.

## What the signature says

In the run of `release` on `refs/heads/main`, `actions/attest` signs
`panel.tar.gz` twice: once as what was built (this repository, this
workflow, this branch, this commit), once with `panel.cdx.json` as the
package list. Take the files from the release `build-<commit>` and check:

    gh attestation verify panel.tar.gz \
      --repo LordGnomish/cave-portal \
      --signer-workflow LordGnomish/cave-portal/.github/workflows/release.yml \
      --source-ref refs/heads/main \
      --source-digest THE_COMMIT

## Nothing gets into the home by this

A panel gets into the home only when somebody changes the plan of the home
to name the commit and its checksum, and the owner of the home says yes.
