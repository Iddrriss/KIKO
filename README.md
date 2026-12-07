# KIKO: a safety companion for the moments you are tricked into saying yes

KIKO is a Chrome extension (Manifest V3). A small mascot watches for the moments when a page asks you to do something risky, and explains in plain words before you commit. It **advises, you decide**. It is a guidance layer on top of your browser's own protection, not a replacement.

## What it guards
| Moment | What KIKO does |
| --- | --- |
| A fake "verify you are human" page puts a command on your clipboard (ClickFix) | Stops the copy, leaves a harmless note, explains why. Also warns when a page tells you to paste into Run or Terminal. |
| A real Google, Microsoft or GitHub screen asks you to click Allow | Says in plain words what the app would be able to do, such as "Read, send and delete all your email". Ordinary sign-in gets no warning. |
| You install a browser extension | Optional checkup of what each extension is able to do. It cannot see an extension's code. |
| A link that is not what it looks like | A short note on hover: text and destination differ, a link forwards you elsewhere, a shortened link, a look-alike address. |
| A password you are about to use | Optional leak check. Only the first 5 characters of a one-way hash leave your device. |
| Everyday | Short tips, for everyday safety, developers, or both. Quiet hours, and serious warnings always show. |

## Try it in two minutes
Use Chrome 111 or newer:

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this repository's `extension/` folder.
5. Pin KIKO from the puzzle-piece menu and finish the one-screen setup.

To try the harmless demo pages, run `node demo/serve.cjs` and open <http://localhost:8080>. The scenes explain what they demonstrate and contain no harmful code. Click KIKO's icon to find **Passwords** and **Settings → Check my extensions**.

## Privacy and permissions
- Checks run on your device. There is no KIKO server and no analytics.
- Page text is read only when a title or heading looks like a verification prompt, or when something copied looks like a command. Nothing read is saved or sent.
- Network requests KIKO can make: public threat-list downloads (when you update the list), and the optional password leak check you start yourself.
- **All websites:** needed because a scam can appear on any site. Without it KIKO could only watch pages you pick.
- **Extension list:** requested only if you press "Check my extensions".
- Warnings can be dismissed for the session. Turning off clipboard protection or eyes-closed mode is one switch in Settings.

## What KIKO cannot do (honest limits)
- It cannot catch a brand-new scam that nobody has reported, and "nothing found" never means "safe".
- It stops a risky copy made by a web page. It cannot see what you paste into Run or a terminal, or copies made outside the browser.
- The consent check reads what is being asked for, not who is asking or whether the app is trustworthy.
- Rules are heuristics: false alarms are possible and reduced by testing, not eliminated. Detection numbers come from our own synthetic test sets, not real-world attack traffic.
- Tested in headless Chromium. Real Google consent flows, OS notifications and the live threat feeds were not testable in our environment.

## Tests
`npm test` runs the unit tests. Browser tests (need Playwright, `NODE_PATH=$(npm root -g)`): `scripts/e2e*.cjs`, including `scripts/e2e-demo.cjs` which runs the demo pages through the real extension.
