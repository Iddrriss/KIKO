# Release checklist

1. Update the version in `extension/manifest.json` and match it in `STORE_LISTING.md`.
2. Review `PRIVACY.md` whenever page inspection, storage, permissions, or network requests change. Update its date when the policy changes.
3. Run `npm test` and `npm run check:release`.
4. Load `extension/` unpacked in Chrome and manually check any changed user-facing behavior.
5. Review the permission list and privacy claims against the implementation.
6. Package the contents of `extension/` for the Chrome Web Store; do not upload the whole repository as the extension package.
7. Tag the reviewed commit with the matching version (for example, `v1.0.1`) and publish the release notes.

GitHub Actions runs the unit suite and release consistency check on pushes and pull requests targeting `main`. It does not publish or upload a release.
