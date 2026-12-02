# Privacy Policy for KIKO

*Last updated: November 2026*

KIKO ("we", "our", or "the extension") is designed with a **privacy-first, local-only architecture**. KIKO is a digital safety companion that helps you recognize risky links, phishing prompts, deceptive commands, and dangerous downloads before you commit.

### 1. Data That Never Leaves Your Device
- **Browsing History:** We do NOT collect, store, or transmit your browsing history. All URL analysis and domain checks are performed entirely inside your browser on your local device.
- **Form Inputs and Passwords:** KIKO **never** reads, intercepts, logs, or transmits passwords, form inputs, credit card details, or sensitive personal data typed into web pages.
- **Page Words & Content:** Page text is only read locally when a title or heading resembles an urgent verification prompt (e.g. fake CAPTCHA) or a copied command appears risky. No page content is ever saved or sent over the network.
- **Analytics & Tracking:** KIKO contains zero analytics SDKs, zero tracking pixels, zero telemetry, and zero remote logging endpoints. There is no KIKO backend server.

### 2. Network Requests That KIKO Makes
KIKO only makes two types of network requests, both designed with strict privacy boundaries:
1. **Public Threat Intelligence Feeds (Automated):**
   - KIKO periodically downloads public, crowd-sourced threat lists (from OpenPhish and PhishUnt) to refresh its local threat database.
   - Matching against these lists happens **100% on your device**. Your visited URLs are never sent to these feed providers.
2. **Password Leak Check (User-Initiated Only):**
   - When you explicitly choose to check a password in KIKO's popup, KIKO utilizes the industry-standard **k-anonymity protocol** via HaveIBeenPwned.
   - KIKO hashes the password locally using SHA-1.
   - KIKO sends **only the first 5 characters** of the hash (e.g., `5BAA6`) over HTTPS.
   - The remote service returns a list of matching hashes, and KIKO finishes matching the remaining 35 characters **locally on your device**.
   - Your actual password and full hash never leave your computer.

### 3. Permissions Requested and Why
- **`host_permissions` (`http://*/*`, `https://*/*`):** Required solely to provide on-page security indicators (warning of lookalike domains, unencrypted login forms, deceptive links, and ClickFix clipboard manipulation) on whichever website you choose to browse.
- **`storage`:** Used to save your settings (e.g., tip frequency, quiet hours), gamification progress (XP and badges), and local threat intel cache on your device.
- **`alarms`:** Used to schedule periodic cyber tips and threat database updates.
- **`notifications`:** Used to alert you when a high-risk security threat or dangerous download is detected, and to deliver scheduled tips.
- **`downloads`:** Used to evaluate downloaded file extensions (e.g. dangerous `.exe` or disguised double extensions like `.pdf.exe`) before you open them.
- **`scripting`:** Used to dynamically register the clipboard guard in the main world to neutralize deceptive commands copied by rogue web pages.
- **`management` (Optional):** Only requested if you explicitly click "Check my extensions" to audit extension permissions. KIKO never disables or deletes extensions.

### 4. Third-Party Data Sharing
We do not sell, rent, monetize, or trade any user data to third parties, advertising networks, or data brokers.

### 5. Changes to This Policy
If we make changes to this policy, we will update the version number and date at the top of this document.

### 6. Contact
For questions, bug reports, or security disclosures, please open an issue in the project repository.
