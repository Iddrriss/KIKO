# Chrome Web Store Listing & Submission Guide

Use the information below when submitting KIKO to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Store Metadata

- **Extension Name:** `KIKO - Your little digital safety companion`
- **Short Description (max 132 chars):** `A lightweight digital safety companion that explains risky websites and deceptive links in plain language.`
- **Category:** `Productivity` or `Privacy & Security`
- **Language:** `English`
- **Version:** `1.0.0`

---

## 2. Detailed Description

```markdown
KIKO is an on-device digital safety companion that identifies security risks on the web and explains them in plain language.

FEATURES:
- ClickFix & Deceptive Command Defense:
  Fake verification pages often copy malicious PowerShell or terminal commands to your clipboard and instruct you to paste them into Run or Terminal. KIKO stops the copy, substitutes a safe note, and explains the risk.

- OAuth Consent Phishing Detection:
  When third-party apps request authorization via Google, Microsoft, or GitHub, KIKO highlights excessive scopes (such as full mailbox or cloud drive access) before you click Allow.

- Link Verification:
  Hover over links to reveal deceptive destinations, shorteners, open redirects, or Punycode lookalike domains.

- Download Inspection:
  Heads-up notification when downloading executable files or disguised double extensions (such as report.pdf.exe).

- Password Leak Lookup:
  Check whether a password has appeared in known breach databases using the k-anonymity protocol. Only the first 5 characters of a local SHA-1 hash leave your device.

- Cyber Safety Tips:
  Practical everyday and developer security tips with configurable quiet hours.

PRIVACY:
- Threat checks run locally on your device.
- Zero analytics, telemetry, or external tracking.
- No user accounts required.
```

---

## 3. Single-Purpose Description (Required for Store Review)

> "KIKO is an on-device digital safety companion that analyzes visited websites, links, and clipboard actions locally to explain security risks in plain language without blocking normal browsing."

---

## 4. Permission Justifications (Copy & Paste for Reviewers)

| Permission | Justification for Chrome Web Store Reviewers |
| :--- | :--- |
| `host_permissions` (`http://*/*`, `https://*/*`) | "Required so KIKO can evaluate security indicators (such as Punycode lookalikes, unencrypted password forms, open redirects, and ClickFix scripts) across whatever websites the user chooses to browse. All analysis happens locally on the device; browsing data is never transmitted." |
| `downloads` | "Used solely to inspect incoming download metadata (such as executable extensions like .exe, .bat, or disguised double extensions like .pdf.exe) to warn the user before opening a potentially harmful file. KIKO never deletes files without explicit user consent." |
| `scripting` | "Required to register the clipboard guard script in the page's main world at document_start. This neutralizes malicious commands secretly placed on the clipboard by fake verification pages." |
| `storage` | "Used to persist user settings (e.g. quiet hours, tip topics), XP/badge progress, and cached threat-intelligence and public-suffix lists locally on the device. If the optional extension checkup is allowed, it also keeps each installed extension's id, name and permission names locally to notice when one gains new access." |
| `alarms` | "Used to schedule periodic cyber safety tips and periodic background updates for the on-device threat-intelligence database and the public suffix list (downloaded at most weekly, containing no user data)." |
| `notifications` | "Used to show high-priority desktop alerts when a critical threat or dangerous download is detected, and to deliver scheduled tips." |
| `management` (Optional) | "Declared as optional. Only requested on-demand when the user clicks 'Check my extensions' to audit the permission scope of installed extensions and to notice when one gains new access. It never modifies or disables extensions." |

---

## 5. Privacy Policy
- Provide the URL where PRIVACY.md is hosted (e.g. on GitHub Pages, GitHub repository, or project website).
