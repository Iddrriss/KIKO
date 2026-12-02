// Password helper. Classic script (global KikoPassword) so the popup and the tests share it.
// Everything runs on the device. A password is never stored, logged or sent anywhere.
// The optional leak check sends only the first 5 characters of a one-way hash (k-anonymity).
(function (root) {
  const COMMON = new Set(('password,passw0rd,p@ssword,p@ssw0rd,123456,1234567,12345678,123456789,1234567890,12345,111111,000000,123123,654321,666666,121212,qwerty,qwertyuiop,qwerty123,asdfgh,asdfghjkl,zxcvbn,zxcvbnm,1q2w3e4r,1qaz2wsx,abc123,abcdef,abcd1234,iloveyou,admin,administrator,welcome,login,letmein,monkey,dragon,master,shadow,sunshine,princess,football,baseball,basketball,superman,batman,starwars,pokemon,naruto,whatever,freedom,trustno1,hello,hello123,secret,changeme,default,guest,test,test123,testing,user,root,qazwsx,passpass,mustang,michael,jordan,jennifer,hunter,ranger,harley,soccer,hockey,killer,ginger,pepper,cookie,summer,winter,spring,autumn,flower,loveme,lovely,computer,internet,samsung,google,facebook,iphone,android,windows,money,america,london,liverpool,chelsea,arsenal,cheese,banana,orange,purple,yellow,silver,golden,tigger,charlie,buster,thomas,robert,daniel,andrew,joshua,matthew,nicole,jessica,ashley,amanda,access,biteme,fuckyou,donald,qwe123,q1w2e3r4,zaq12wsx,password1,password12,password123,pass,pass123,welcome1,welcome123,admin123,letmein123,monkey123,iloveyou1,abc12345,11111111,00000000,87654321,12341234,1111,2222,1234,0000,4321').split(','));
  const WALKS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'qazwsxedc', '1q2w3e4r5t', 'abcdefghijklmnopqrstuvwxyz'];
  const LEET = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i' };
  const FAST_GUESSES_PER_SEC = 1e10; // a stolen password database attacked offline with fast hardware
  const MAX_LEN = 256;

  const deleet = (s) => s.replace(/[0134578@$!]/g, (c) => LEET[c]);

  function charsetSize(p) {
    let n = 0;
    if (/[a-z]/.test(p)) n += 26;
    if (/[A-Z]/.test(p)) n += 26;
    if (/[0-9]/.test(p)) n += 10;
    if (/[^A-Za-z0-9]/.test(p)) n += 33;
    return n || 1;
  }

  function hasWalk(low) {
    for (const w of WALKS) {
      for (const s of [w, [...w].reverse().join('')]) {
        for (let i = 0; i + 4 <= s.length; i++) if (low.includes(s.slice(i, i + 4))) return true;
      }
    }
    return false;
  }

  function longestRun(p) {
    let best = 1, run = 1;
    for (let i = 1; i < p.length; i++) {
      run = p[i] === p[i - 1] ? run + 1 : 1;
      if (run > best) best = run;
    }
    return best;
  }

  function humanTime(sec) {
    if (sec < 1) return 'instantly';
    const units = [['year', 31557600], ['month', 2629800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
    if (sec >= 31557600 * 1e6) return 'longer than anyone could wait';
    for (const [name, size] of units) {
      if (sec >= size) {
        const v = Math.floor(sec / size);
        return `about ${v.toLocaleString('en-US')} ${name}${v === 1 ? '' : 's'}`;
      }
    }
    return 'instantly';
  }

  // Returns { score 0-4, label, bits, crackTime, problems[], good[], empty }.
  function analyze(raw) {
    const p = String(raw || '').slice(0, MAX_LEN);
    if (!p) return { empty: true, score: 0, label: '', bits: 0, crackTime: '', problems: [], good: [] };
    const low = p.toLowerCase();
    const plain = deleet(low).replace(/[^a-z0-9]/g, '');
    const problems = [], good = [];

    let bits = p.length * Math.log2(charsetSize(p));
    // Fewer distinct characters means fewer real choices.
    const distinct = new Set(p).size;
    if (distinct < p.length) bits -= (p.length - distinct) * 0.6 * Math.log2(charsetSize(p));

    let capped = null;
    if (COMMON.has(low) || COMMON.has(plain)) { problems.push('This is one of the passwords attackers try first.'); capped = 8; }
    else if ([...COMMON].some((w) => w.length >= 5 && plain.startsWith(w) && plain.length <= w.length + 6)) {
      problems.push('It is a very common password with a few characters added, which attackers try too.'); capped = 14;
    }
    if (/^\d+$/.test(p)) { problems.push('It is only numbers.'); capped = Math.min(capped ?? 99, p.length * 3.3); }
    if (hasWalk(low)) { problems.push('It contains a keyboard or number pattern such as qwer or 1234.'); bits -= 12; }
    if (longestRun(p) >= 3) { problems.push('It repeats the same character several times in a row.'); bits -= 6; }
    if (/(?:19|20)\d{2}\b/.test(p)) { problems.push('It contains a year, which is easy to guess.'); bits -= 6; }
    if (/^(.{1,4})\1+$/.test(p)) { problems.push('It is a short piece repeated over and over.'); capped = Math.min(capped ?? 99, 16); }
    if (/^[A-Z]?[a-z]+\d{1,4}[!@#$%^&*]?$/.test(p) && p.length < 14) { problems.push('It follows the usual shape of a word followed by numbers.'); bits -= 8; }
    if (p.length < 8) problems.push('It is short. Length matters most.');

    bits = Math.max(0, Math.min(bits, capped ?? 999));
    if (p.length >= 16) good.push('It is long, which is the strongest protection.');
    if (new Set(p.match(/[a-z]|[A-Z]|[0-9]|[^A-Za-z0-9]/g).map((c) => (/[a-z]/.test(c) ? 'l' : /[A-Z]/.test(c) ? 'u' : /[0-9]/.test(c) ? 'd' : 's'))).size >= 3 && !problems.length) good.push('It mixes different kinds of characters.');

    const sec = Math.pow(2, bits) / 2 / FAST_GUESSES_PER_SEC;
    const score = bits < 28 ? 0 : bits < 45 ? 1 : bits < 64 ? 2 : bits < 80 ? 3 : 4;
    return {
      empty: false, score, bits: Math.round(bits),
      label: ['Very weak', 'Weak', 'Okay', 'Strong', 'Very strong'][score],
      crackTime: humanTime(sec), problems, good
    };
  }

  function randomInt(max) {
    const lim = Math.floor(0x100000000 / max) * max; // reject values that would bias the result
    const buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= lim);
    return buf[0] % max;
  }

  function generate({ length = 20, symbols = true } = {}) {
    const n = Math.min(64, Math.max(12, length | 0));
    const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789'];
    if (symbols) sets.push('!@#$%^&*-_=+?');
    const all = sets.join('');
    const out = sets.map((s) => s[randomInt(s.length)]); // at least one of each kind
    while (out.length < n) out.push(all[randomInt(all.length)]);
    for (let i = out.length - 1; i > 0; i--) { const j = randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out.join('');
  }

  async function sha1Hex(text) {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  // Resolves to { found: bool, count } or { error: true }. Only the 5-character prefix leaves the device.
  async function leakCheck(pw, fetchFn = fetch, timeoutMs = 6000) {
    if (!pw) return { error: true };
    const hash = await sha1Hex(pw);
    const prefix = hash.slice(0, 5), suffix = hash.slice(5);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'Add-Padding': 'true' }, credentials: 'omit', cache: 'no-store', signal: ctl.signal
      });
      if (!res.ok) return { error: true };
      for (const line of (await res.text()).split('\n')) {
        const [s, c] = line.trim().split(':');
        if (s === suffix) { const count = Number(c) || 0; if (count > 0) return { found: true, count }; }
      }
      return { found: false, count: 0 };
    } catch { return { error: true }; } finally { clearTimeout(timer); }
  }

  root.KikoPassword = { analyze, generate, leakCheck, sha1Hex };
})(globalThis);
