# LockedIn desktop: building it and shipping an update

This is Jiven's runbook (v4.0 plan 8.3). It replaces the engine's release guide. The decisions behind it are in `docs/companion/DECISIONS.md`: V-105 (four systems, nothing signed with a certificate), V-110 (the app's id) and V-111 (LockedIn's own Mac updater).

## What gets built

| System | File | How it updates |
| --- | --- | --- |
| macOS, Apple Silicon | `LockedIn-<version>-mac-arm64.dmg` | LockedIn's own updater: one click, "Restart to update" |
| macOS, Intel | `LockedIn-<version>-mac-x64.dmg` | The same |
| Windows, 64-bit | `LockedIn-<version>-x64-setup.exe` | electron-updater: downloads by itself, installs on restart or quit |
| Linux, 64-bit | `LockedIn-<version>-x86_64.AppImage` | electron-updater: replaces its own file |

Each Mac build also makes a `.zip` and a small `latest-mac-<arch>.json`. Students never download those: they are what the Mac updater reads.

**Nothing is signed with a certificate.** A Mac shows a security warning the first time the app is opened after a download ("Open Anyway" in System Settings, Privacy & Security). Windows shows "Windows protected your PC" once at install. Updates after that show no warning.

## A build on your own Mac

For trying a change in the real app. It makes the installer for the Mac you are on.

```sh
npm ci
npm run desktop:dist -- --mac --arm64     # or --x64 on an Intel Mac
node scripts/mac-update-manifest.mjs --arch arm64
```

The disk image is `dist/LockedIn-<version>-mac-arm64.dmg`. A build made on your own Mac opens with no warning, because the warning is for files that were downloaded.

To try the app without touching your real data, start it with its own folder:

```sh
dist/mac-arm64/LockedIn.app/Contents/MacOS/LockedIn --user-data-dir=/tmp/lockedin-try
```

## Shipping an update

1. **Merge the work to `main`.** Then change `"version"` in `package.json` in a pull request of its own (for example `4.0.0` to `4.0.1`) and merge it.
2. **Push the tag `v<version>`** from `main`: `git tag v4.0.1 && git push origin v4.0.1`. The tag must equal the version in `package.json`, or the run stops.
3. **Wait for the "Desktop release" run.** It runs the tests, builds the four installers on four machines, uploads them to one **draft** release, and ends with "Verify draft release". That last job fails unless the draft holds exactly the 11 files it should.
4. **Try the draft.** Download the installer for your Mac from the draft and install it over the version you have. Check that it opens, your data is still there, and a Learn session starts. Do the same on one Windows machine. The plan's open question 9.6 is who does this for Windows and Linux.
5. **Publish the draft** on GitHub. Until you do, no installed copy sees it.
6. Installed copies check when they start and once a day. On a Mac, Today then shows "Version 4.0.1 is ready" with **Restart to update**. On Windows and Linux the update downloads by itself and goes in on the next restart.

If the relay changed, it is deployed first and separately, with your yes, and must still answer the previous app version.

**A bad release cannot be taken back from an installed copy.** An app never goes back to an older version by itself. Withdraw a bad release by publishing a higher version with the fix.

## A rehearsal that publishes nothing

On GitHub: Actions, "Desktop release", "Run workflow". It builds all four installers and keeps them with the run for seven days. It creates no release. Use it before the first real tag, and whenever the packaging changes.

## What the Mac updater does, and its limit

When a newer version is published, the app downloads that version's `.zip` into the user's data folder and refuses it unless its size and SHA-256 match `latest-mac-<arch>.json`, it is LockedIn (`com.lockedin.companion`), it is the version promised, and its signature verifies. "Restart to update", or quitting, swaps the app for the new one; if the swap fails the old app is put back.

**It cannot prove who made the update.** With no certificate there is no publisher to check. The checksum comes from the same GitHub release as the download, so it guards against a broken or cut-short download, not against someone who can publish a release in this repository. Keep the repository's write access tight. An Apple Developer membership (US$99 a year) would close this: remove `identity`, set `hardenedRuntime: true` and `notarize: true` in `electron-builder.yml`, and Macs could use the engine's own updater again.

**A copy that cannot update itself.** An app run straight from the disk image, or never moved out of Downloads, sits where it cannot be replaced. It says so, and offers the download page. Dragging LockedIn into Applications fixes it.

## Trying an update without publishing

Serve a folder holding a newer `.zip` and its `latest-mac-<arch>.json` from your own Mac, and start an older build pointed at it:

```sh
cd <folder with the two files> && python3 -m http.server 8099 --bind 127.0.0.1
LH_UPDATE_FEED=http://127.0.0.1:8099 /Applications/LockedIn.app/Contents/MacOS/LockedIn
```

## Where things are

- `electron-builder.yml`: names, the id, the four targets, ad-hoc signing.
- `electron/main.cjs`: the shell. `electron/mac-updater.cjs`: the Mac updater.
- `scripts/mac-update-manifest.mjs`: writes `latest-mac-<arch>.json`.
- `.github/workflows/release.yml`: the release run. `scripts/verify-release.ts`: its last check.
- `build/icon-flat.svg` and `scripts/make-icons.mjs`: the icon.
- The app's data on a Mac: `~/Library/Application Support/LockedIn`. Updates never touch it.
