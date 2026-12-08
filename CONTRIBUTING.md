# Contributing to KIKO

Thanks for helping improve KIKO. Keep changes focused, explain the user impact, and preserve the project's privacy-first behavior.

## Before changing code

1. Read the relevant section of [the architecture guide](docs/ARCHITECTURE.md).
2. Make extension runtime changes in `extension/`. It is the only shipped extension package.
3. Keep detection rules deterministic and keep user-facing explanations plain and specific.
4. Do not add network requests, data collection, or permissions without documenting why they are needed and how they affect privacy.

## Local checks

- Run `npm test` for the Node unit suite.
- Run `npm run check:release` to check manifest paths, the Chrome Web Store version, and the README install steps.
- For browser-facing changes, load `extension/` unpacked in Chrome and use the safe pages in `demo/`.
- Browser automation scripts in `scripts/e2e*.cjs` require Playwright and a Chromium build that supports unpacked extensions.
- Review `git diff` before submitting. Do not include generated browser profiles, downloaded feeds, secrets, or local environment files.

## Pull requests

Describe the problem, the user-visible change, and how you checked it. Include screenshots for UI changes when useful. Call out changes to permissions, network behavior, privacy claims, or Chrome Web Store copy. Keep unrelated formatting and generated data out of a focused change.

## Reporting bugs

Use the bug report template and include Chrome version, reproduction steps, expected behavior, and observed behavior. Remove private URLs, credentials, and personal information from screenshots and logs.
