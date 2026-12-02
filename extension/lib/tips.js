// Cyber tips and quiet-hours logic. Pure functions; time tracking stays on-device.

export const TIPS = [
  // Pressure and urgency
  'Be careful with links. If a message makes you rush, stop and check the sender first.',
  'Scammers rely on hurry. A real problem can wait two minutes while you check.',
  'Unexpected prize or giveaway? If you did not enter, it is almost always a scam.',
  'A message that says "act now or lose your account" is trying to stop you thinking.',
  'Someone you only met online asking for money? Stop and talk to a person you trust first.',
  'Real companies do not demand payment in gift cards or crypto.',
  'Scared by a pop-up saying your device is infected? Close the tab. A website cannot see viruses on your computer.',
  'If a caller or message says they are from your bank, hang up and use the number on your card.',
  // Passwords and sign-in
  'Use a different password for your email than for everything else. Email is the key to your other accounts.',
  'Turn on two-step login for your email and bank. It blocks most account takeovers.',
  'A long password made of several random words beats a short one full of symbols.',
  'Never reuse a password. One leak should not open every account.',
  'A password manager remembers strong passwords so you do not have to.',
  'Nobody legitimate will ask you to read out a code sent to your phone.',
  'Check if a password has leaked with KIKO\'s password check. It never sends the password itself.',
  'If a site says your password was leaked, change it everywhere you used it.',
  // Addresses and links
  'Look at the web address, not the page design. Scam pages can copy any logo.',
  'A real address ends with the company name right before the first single slash. paypal.com.login-check.net belongs to login-check.net.',
  'Shortened links hide where they go. Preview them before you tap.',
  'Typing the address yourself is safer than tapping a link in a message.',
  'Look for tiny spelling changes, such as a number 1 in place of the letter l.',
  'A padlock only means the connection is private. It does not mean the site is honest.',
  'Be wary of a download that claims to be a document but ends in .exe or has two file endings.',
  'Search ads can be fake. For banks and shops, use your saved bookmark.',
  // Commands and "fix it" pages
  'No real website needs you to paste a command into Run, Terminal or PowerShell. If a page asks, close it.',
  'A "verify you are human" page that tells you to press keys and paste is a trick. Real checks only need a click.',
  'Never paste something into your computer that you do not understand, even if a page says it will fix an error.',
  'A copied command can look harmless and still take over your computer. Read before you paste, or do not paste.',
  // Permissions and access
  'Pause before allowing a site to send notifications. Many scam pages use them to keep pestering you.',
  'Clicking Allow on "Sign in with" screens can give an app your email or files. Read what it asks for.',
  'You can remove an app\'s access to your account in your account security settings. Check them now and then.',
  'A site asking for camera, microphone or location should have a clear reason. If not, choose Block.',
  'Sign in with a password only on the real site. If a page appears from a link, go to the site yourself.',
  // Extensions and downloads
  'Extensions can see what you do on every site. Keep only the ones you use and trust.',
  'Remove browser extensions you have not used in months.',
  'Install apps and extensions from official stores, and check reviews and the developer name.',
  'A free tool that asks for access to all your sites needs a good reason.',
  'If your browser suddenly has a new search engine or home page you did not choose, check your extensions.',
  // Devices and habits
  'Update your phone, computer and browser when asked. Updates close the holes attackers use.',
  'Public Wi-Fi is fine for reading, but avoid banking on it.',
  'Lock your screen when you step away, even at home.',
  'Back up what matters. A backup turns a disaster into an annoyance.',
  'Share less in public posts. Birthdays, pets and schools help scammers guess answers to security questions.',
  'Do not trust a caller ID or sender name. Both can be faked.',
  // If something goes wrong
  'If you clicked something you regret, change that account\'s password right away and tell someone.',
  'Made a mistake online? Reporting it quickly limits the damage. There is no shame in it.',
  'If you paid a scammer, contact your bank straight away. Speed matters.',
  'Not sure about a message? Ask a friend or family member before you click.',
  'Teach one person you care about a single tip from KIKO today.',
  'A scam that nearly worked is worth telling others about. It protects them too.',
  'When in doubt, close the page. You can always come back later the safe way.'
];



// For people who write or run code. Same rules as everyday tips: plain words, no brand or country context.
export const DEV_TIPS = [
  // Secrets
  'Never commit keys, tokens or .env files. Add them to .gitignore before the first commit.',
  'If a secret was ever pushed, treat it as leaked. Rotate it first, then clean the history.',
  'Give each token the fewest permissions it needs, and an expiry date.',
  'Do not paste keys or tokens into chat tools, online formatters or token decoders.',
  'Keep different keys for testing and for real use, so a slip in testing cannot touch real data.',
  'Never log passwords, tokens or full request bodies. Logs travel further than you expect.',
  // Installing and running things
  'Read an install script before you run it. "curl | bash" runs whatever the address returns today.',
  'Fake install commands on look-alike docs pages target developers. Get commands from the official site you typed yourself.',
  'A page telling you to paste a command to "fix" or "verify" something is a trap, whatever the page looks like.',
  'Check what a command downloads and where from before you run it. If you cannot tell, do not run it.',
  'Be careful with commands that edit shell startup files or SSH keys. They give an attacker a way back in.',
  'Code copied from a web page can hide invisible characters. Paste it into a plain editor and read it first.',
  // Dependencies
  'Check a package name twice before you install it. Look-alike names are a common way to slip in bad code.',
  'Commit your lockfile and review changes to it. Surprise dependency changes deserve a question.',
  'Install scripts run with your permissions. Look at what a new package runs when it installs.',
  'Prefer a few well-known, maintained dependencies over many tiny ones.',
  'Update dependencies on a schedule. Old versions with known holes are what attackers try first.',
  // Accounts and access
  'Turn on two-step sign-in for your code host and package registry accounts. Publishing rights are valuable.',
  'Use SSH keys with a passphrase, and one key per device so you can revoke one without the rest.',
  'Review which apps you have authorized on your code host. Remove the ones you no longer use.',
  'Be wary of a "Sign in with" screen that asks to read and write all your repositories.',
  'Browser extensions on a work machine can see your dashboards and tokens. Keep the list short.',
  // Building safely
  'Build database queries with parameters, never by joining strings together.',
  'Treat all input as untrusted, including from your own app\'s other pages and services.',
  'Do not turn off certificate checks "just for testing". Those changes tend to ship.',
  'Keep error messages for users vague and detailed errors in your logs.',
  'Review pull requests for secrets and surprising network calls, not just for logic.'
];

export const TIP_TOPICS = { everyday: 'Everyday', developer: 'Developer', both: 'Both' };

export const FREQUENCIES = { 15: 'Every 15 minutes', 30: 'Every 30 minutes', 60: 'Every hour', 1440: 'Once a day', 0: 'Only when I ask' };

export function inQuietHours(date, startHour, endHour) {
  if (startHour == null || endHour == null || startHour === endHour) return false;
  const h = date.getHours();
  return startHour < endHour ? (h >= startHour && h < endHour) : (h >= startHour || h < endHour);
}

export function shouldShowTip({ now, lastTipAt, frequencyMinutes, quietStart, quietEnd }) {
  if (!frequencyMinutes) return false;
  if (inQuietHours(now, quietStart, quietEnd)) return false;
  return !lastTipAt || (now.getTime() - lastTipAt) >= frequencyMinutes * 60_000 - 5_000;
}

// Steps through a list by a stride that shares no factor with its length, so neighbouring tips come from
// different topics and every tip appears once before any repeats.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const strideFor = (n) => [7, 11, 13, 17, 19, 23].find((k) => gcd(k, n) === 1) || 1;
function poolFor(topic) {
  if (topic === 'developer') return DEV_TIPS;
  if (topic === 'both') return [...TIPS.slice(0, 26), ...DEV_TIPS, ...TIPS.slice(26)];
  return TIPS;
}
export function pickTip(seenCount = 0, topic = 'everyday') {
  const pool = poolFor(topic);
  return pool[(seenCount * strideFor(pool.length)) % pool.length];
}
