# KIKO — Your little digital safety companion

KIKO is a privacy-first Chrome extension (Manifest V3) that watches for risky moments on the web and explains them in plain language before you commit. **KIKO advises, you decide.** It is a guidance layer on top of your browser's own protections, not a replacement.

## What KIKO guards

| Moment | What KIKO does |
| --- | --- |
| **Fake "verify you are human" pages (ClickFix)** | Neutralizes suspicious commands written to your clipboard with a harmless note and warns when a page tells you to paste commands into Run or Terminal. |
| **OAuth "Allow access" screens** | Explains in plain words what a Google, Microsoft, or GitHub consent prompt would let an app access (for example, full email or repository control). Ordinary sign-ins stay quiet. |
| **Deceptive links & risky URLs** | Checks links on hover and page addresses for lookalike/Punycode domains, URL shorteners, open redirects, insecure login forms, and reported phishing or malware domains. |
| **Risky downloads** | Alerts you before you open runnable files or disguised double extensions (such as `report.pdf.exe`), and lets you cancel or delete a flagged download if you choose. |
| **Browser extension checkup** | Optional audit of what your installed extensions are permitted to do (**Settings → Check my extensions**). KIKO cannot inspect an extension's source code. |
| **Password check** | Offline password strength check plus an optional breach lookup using k-anonymity (only the first 5 characters of a local SHA-1 hash leave your device). |
| **Everyday safety tips** | Short everyday and/or developer security tips with configurable frequency and quiet hours, plus an optional eyes-closed mode in Settings. |

## Try it locally (Chrome 111+)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/` folder.
4. Pin KIKO from the extensions puzzle-piece menu and finish the one-screen setup.
5. *(Optional)* Start the harmless demo pages with `node demo/serve.cjs` and open http://localhost:8080.

## Privacy and permissions

All heuristics and threat-list matching run locally on your device. KIKO has no backend server, no analytics, and no telemetry.

- **Network requests KIKO can make:**
  1. Downloading public threat intelligence feeds (OpenPhish and PhishUnt) to cache locally for on-device matching.
  2. Downloading the public suffix list from publicsuffix.org (at most weekly) so KIKO can tell apart sites that share a hosting domain. It contains no browsing data.
  3. Optional password breach checks initiated by you in the popup (**Passwords**), using the HaveIBeenPwned k-anonymity range API (5-character SHA-1 prefix only).
- **Host permissions (`http://*/*`, `https://*/*`):** Needed so KIKO can check whichever sites you choose to visit without sending browsing history anywhere.
- **Extension list (`management`, optional):** Requested only if you click **Check my extensions** in Settings. If allowed, KIKO keeps a small local record of each extension's id, name and permission names to notice when one gains new access.

You can limit where KIKO runs in Chrome: open `chrome://extensions`, select KIKO's **Details**, then change **Site access** to **On specific sites** or **On select** (sometimes labeled **On click**). Automatic page checks and warnings only run on sites Chrome allows KIKO to access. See [Chrome's site access help](https://support.google.com/chrome/answer/2664769).

See [PRIVACY.md](PRIVACY.md) for the full privacy policy and [STORE_LISTING.md](STORE_LISTING.md) for Chrome Web Store permission justifications.

## Honest limits

- KIKO cannot catch brand-new scams that nobody has reported yet, and "nothing found" never guarantees a site is safe.
- Clipboard protection catches risky copies initiated by web pages; it cannot see copies made outside the browser or commands you type directly into Run or Terminal.
- OAuth consent checks explain the permissions being requested, not who is asking or whether a specific third-party app is trustworthy.
- Rules rely on deterministic heuristics, so false alarms are possible.

## Tests

- **Unit tests:** `npm test` (runs Node's built-in test runner).
- **Release consistency:** `npm run check:release` checks extension file references, the store listing version, and the judge-facing install instructions.
- **Browser tests (Playwright, `NODE_PATH=$(npm root -g)`):** `scripts/e2e*.cjs`, including `scripts/e2e-demo.cjs` which exercises the `demo/` pages against the loaded extension.

## Project structure

- `extension/` — The shipped Chrome extension (Manifest V3 `manifest.json`, `background.js`, `content.js`, `clickfix.js`, `guard-*.js`, `lib/`, `ui/`, `icons/`)
- `tests/` — Node unit tests (`*.test.js`) and fixtures
- `scripts/` — Playwright end-to-end tests (`e2e*.cjs`), lab server, and icon helpers
- `demo/` — Harmless local test scenes (`node demo/serve.cjs`)
- `PRIVACY.md`, `STORE_LISTING.md` — Privacy policy and Chrome Web Store submission notes

See [docs/RELEASING.md](docs/RELEASING.md) for the release checklist.
