# Architecture

## Runtime overview

KIKO is a Manifest V3 extension. `extension/manifest.json` is the package entry point and `extension/` is the folder to load unpacked in Chrome.

1. `extension/background.js` is the service worker. It coordinates navigation assessments, download checks, settings, threat-feed refreshes, scheduled tips, toolbar state, and optional extension-permission audits.
2. `extension/content.js` inspects the current page and links, then sends reports to the service worker. It also handles warning actions and user-initiated rescans.
3. `extension/page-hooks.js` runs early in the page's main world to report selected browser API activity. The registered `guard-*` scripts and `guard-core.js` apply the optional ClickFix clipboard protection.
4. `extension/lib/` contains the assessment and feature logic: URL checks, consent scopes, threat intelligence, downloads, password helpers, extension audits, tips, and progress.
5. `extension/kiko-ui.js` renders in-page notices. `extension/ui/` contains the popup, and `extension/mascot.js` provides the mascot visuals.

## Assessment flow

The content script reports page signals and the current tab URL to the worker. The worker combines those signals with URL heuristics, cached threat intelligence, and supported OAuth consent data. `extension/lib/assess.js` produces a severity and a presentation tier. The worker stores the result for the popup, updates the toolbar, and sends any page warning. A clean result does not claim that a site is safe.

## Data and network boundaries

Page analysis and threat matching happen on-device. The worker can refresh public threat feeds and retain their data locally. The optional password breach lookup hashes a password locally and sends only the five-character SHA-1 prefix to Have I Been Pwned. See the repository [privacy policy](../PRIVACY.md) for details.

## Tests and demos

`tests/` contains Node unit tests. `demo/` contains harmless local scenarios. `scripts/e2e*.cjs` drive those or generated pages in Chromium when Playwright is available.
