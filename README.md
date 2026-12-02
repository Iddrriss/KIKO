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

## Install locally (Chrome 111+)

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select this repository's root folder (`KIKO-extension-v1.0`).
5. Pin KIKO from the extensions puzzle-piece menu and complete the short onboarding in the popup.

## Privacy and permissions

All heuristics and threat-list matching run locally on your device. KIKO has no backend server, no analytics, and no telemetry.

- **Network requests KIKO can make:**
  1. Downloading public threat intelligence feeds (OpenPhish and PhishUnt) to cache locally for on-device matching.
  2. Optional password breach checks initiated by you in the popup (**Passwords**), using the HaveIBeenPwned k-anonymity range API (5-character SHA-1 prefix only).
- **Host permissions (`http://*/*`, `https://*/*`):** Needed so KIKO can check whichever sites you choose to visit without sending browsing history anywhere.
- **Extension list (`management`, optional):** Requested only if you click **Check my extensions** in Settings.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy and [STORE_LISTING.md](STORE_LISTING.md) for Chrome Web Store permission justifications.

## Honest limits

- KIKO cannot catch brand-new scams that nobody has reported yet, and "nothing found" never guarantees a site is safe.
- Clipboard protection catches risky copies initiated by web pages; it cannot see copies made outside the browser or commands you type directly into Run or Terminal.
- OAuth consent checks explain the permissions being requested, not who is asking or whether a specific third-party app is trustworthy.
- Rules rely on deterministic heuristics, so false alarms are possible.

## Project structure

- `manifest.json` — Manifest V3 extension configuration (`minimum_chrome_version`: `111`)
- `background.js` — Service worker for assessments, alarms, downloads, notifications, and clipboard guard registration
- `content.js`, `kiko-ui.js`, `mascot.js`, `party.js` — In-page mascot UI, hover link warnings, and assessment overlays
- `clickfix.js`, `guard-core.js`, `guard-protect.js`, `guard-watch.js`, `page-hooks.js` — ClickFix detection and main-world clipboard protection
- `lib/` — On-device assessment, URL checks, consent scope analysis, download checks, extension audit, password helper, threat intel cache, progress, and tips
- `ui/` — Extension popup (`popup.html`, `popup.js`, `popup.css`)
- `icons/` — Extension toolbar and mascot state icons
