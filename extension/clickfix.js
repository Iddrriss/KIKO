// ClickFix detector. A fake "verify you are human" or "fix this error" page puts a command on the
// clipboard and tells the person to paste it into the Run box, Terminal or File Explorer.
//
// Classic script, loaded twice: in the page itself (to stop a risky copy before it lands) and in the
// extension's content-script world. It is pure text matching on the device. Nothing is stored or sent.
(function (root) {
  const SAFE_TEXT = 'KIKO stopped a risky command from being copied. Real websites never need you to run commands.';
  const MAX_CLIP = 8000, MAX_PAGE = 20000;

  const clean = (s) => String(s || '').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').slice(0, MAX_CLIP);

  const CMD_TOKEN = /\b(?:powershell|pwsh|cmd(?:\.exe)?|mshta|curl|wget|iex|irm|iwr|invoke-\w+|bash|msiexec|certutil|regsvr32|rundll32|wscript|cscript|osascript|bitsadmin|nslookup|finger|forfiles|conhost|python3?|net\s+use)\b/i;
  const PAYLOAD = /\biex\b|invoke-|downloadstring|frombase64string|powershell|\bcurl\b|\bwget\b|net\.webclient|start-process|\s-nop\b|mshta/i;

  // Text hidden inside base64 blobs (PowerShell -enc uses UTF-16, so NUL bytes are dropped).
  function hiddenText(text) {
    const out = [];
    for (const m of text.match(/[A-Za-z0-9+/]{40,}={0,2}/g) || []) {
      const b = m.replace(/=+$/, '');
      try { out.push(atob(b + '='.repeat((4 - (b.length % 4)) % 4)).replace(/\0/g, '')); } catch { /* not base64 */ }
    }
    return out;
  }

  // Ordinary install instructions do not do these things; weight 3 is enough on its own.
  // Weight 2 (download and run) needs a lure on the page. Weight 1 only counts alongside run instructions.
  const RULES = [
    ['hidden-window', 3, /\s-w(?:in(?:dow)?(?:style)?)?[\s:]+(?:h(?:id(?:den)?)?|1)\b/i],
    ['encoded-command', 3, /\s-e(?:nc(?:odedcommand)?|c)?\s+[A-Za-z0-9+/=]{20,}/i],
    ['mshta', 3, /\bmshta(?:\.exe)?\b[^\n]*(?:https?:|\/\/|javascript:|vbscript:)/i],
    ['system-tool-download', 3, /\b(?:certutil\S*[^\n]*-(?:urlcache|decode)|bitsadmin\S*[^\n]*\/transfer|regsvr32\S*[^\n]*\/i:\s*https?:|rundll32\S*[^\n]*(?:javascript:|https?:)|msiexec\S*[^\n]*\/[iq]\S*\s+https?:|(?:wscript|cscript)\S*[^\n]*(?:https?:|\.vbs|\.js\b))/i],
    ['cmd-start-hidden', 3, /\bcmd(?:\.exe)?\s+\/[ck]\s+start\s+\/?(?:min|b)\b/i],
    ['chmod-and-run', 3, /\b(?:curl|wget)\b[^\n]*(?:;|&&)\s*chmod\s+\+x/i],
    ['base64-to-shell', 3, /base64\s+(?:-d|-D|--decode)[^\n]*\|\s*(?:ba|z)?sh\b/i],
    ['pipe-to-shell', 2, /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:\/[\w./-]*\/)?(?:ba|z)?sh\b|\b(?:ba|z)?sh\s+-c\s+["']?\$\(\s*(?:curl|wget)/i],
    ['download-and-run', 2, null],
    ['download-file', 2, null],
    ['relay-into-shell', 2, /\|\s*(?:cmd(?:\.exe)?|powershell|pwsh)\b/i],
    ['webdav-share', 3, /@ssl\\|davwwwroot/i],
    ['fetch-then-run', 2, /\b(?:curl|wget)(?:\.exe)?\b[^\n]*https?:[^\n]*(?:&&|;|&)\s*[^\n]*(?:\.exe\b|\.bat\b|\.cmd\b|\.msi\b|\.ps1\b|\.scr\b|\bstart\b|\.\/|\b(?:ba|z)?sh\s|\bpython3?\s)/i],
    ['python-remote-exec', 2, /\bpython3?\b[^\n]*\b(?:exec|eval)\s*\([^\n]*(?:urlopen|requests\.get)/i],
    ['cmd-runs-url', 2, /\bcmd(?:\.exe)?\s+\/[ck]\b[^\n]*https?:/i],
    ['osascript', 2, /\bosascript\b[^\n]*(?:do shell script|-e)/i],
    ['ssh-key-implant', 2, /(?:>>|\btee\s+-a)\s*\S*authorized_keys\b/i],
    ['profile-persistence', 2, /\b(?:curl|wget|base64|eval)\b[^\n]*(?:>>|\btee\s+-a)\s*\S*\.(?:bashrc|zshrc|profile|bash_profile|zprofile)\b/i],
    ['powershell-command', 1, /\b(?:powershell|pwsh)(?:\.exe)?\b/i],
    ['policy-bypass', 1, /-(?:ep|executionpolicy)\s+(?:bypass|unrestricted)|\s-nop(?:rofile)?\b/i]
  ];

  function scoreCommand(raw) {
    const t = clean(raw).replace(/[\^`]/g, '');
    if (t.length < 8 || !CMD_TOKEN.test(t) && !/base64|authorized_keys|\.\w{2,4}\s*#/i.test(t)) return { score: 0, reasons: [] };
    const hits = new Map();
    for (const [id, w, re] of RULES) {
      const fetches = /\b(?:irm|iwr|invoke-restmethod|invoke-webrequest|downloadstring|net\.webclient|curl)\b/i.test(t);
      const on = id === 'download-and-run'
        ? fetches && /\b(?:iex|invoke-expression)\b|\[scriptblock\]::create/i.test(t)
        : id === 'download-file'
          ? /\b(?:iwr|invoke-webrequest|downloadfile|start-bitstransfer)\b/i.test(t) && /-outfile|start-process|\.exe\b|;\s*(?:start|\.\/)/i.test(t)
          : re.test(t);
      if (on) hits.set(id, w);
    }
    const hasCmd = CMD_TOKEN.test(t);
    // Characters nobody can see. Direction overrides have no honest use inside a command.
    const rawText = String(raw || '').slice(0, MAX_CLIP);
    if (hasCmd && /[\u202a-\u202e\u2066-\u2069]/.test(rawText)) hits.set('hidden-characters', 3);
    else if (hasCmd && /\S[\u200b-\u200d\u2060\ufeff]+\S/.test(rawText)) hits.set('hidden-characters', 2);
    if (hasCmd && /#\s*[^\n]{0,100}(?:not a robot|captcha|i am human|i'm human|verification id|cloudflare|ray id|\u2705|\u2714)/i.test(t)) hits.set('disguised-comment', 3);
    if (hasCmd && /(?:\S|^)[ \t\u00a0]{25,}(?:#|\S*(?:powershell|cmd|mshta|curl|wget|bash|iex)\b)/im.test(t)) hits.set('padded-command', 3);
    if (hasCmd && (/^[A-Za-z]:\\[^\n]{0,160}[ \t]{6,}(?:#|powershell|cmd|mshta)/i.test(t) || /\.(?:pdf|docx?|xlsx?|txt)["']?\s*(?:#|&|;)\s*(?:powershell|cmd|mshta)/i.test(t))) hits.set('file-path-trick', 3);
    if (hiddenText(t).some((d) => !/^\s*[{[]/.test(d) && PAYLOAD.test(d))) hits.set('hidden-payload', 3);
    // The strongest single signal decides. Weak signals never add up to a block by themselves, because
    // real install guides often combine several of them.
    return { score: Math.max(0, ...hits.values()), reasons: [...hits.keys()] };
  }

  // What the page itself says around the copy.
  const LURE = /verify\s+(?:that\s+)?(?:you\s+are|you're)\s+(?:a\s+)?human|not\s+a\s+robot|(?:complete|solve|pass)\s+(?:the\s+)?captcha|captcha\s+(?:verification|check|challenge)|human\s+verification|verification\s+(?:id|steps?|required|process)|ray\s+id|to\s+(?:fix|resolve)\s+(?:this|the)\s+(?:error|issue|problem)|browser\s+(?:error|update|verification)|checking\s+your\s+browser|(?:confirm|prove)\s+(?:that\s+)?you\s+are\s+human|complete\s+the\s+verification|\bfix\s+it\b/i;
  const RUN_KEYS = /\bwin(?:dows)?\s*(?:key\s*)?\+\s*[rx]\b|\bwindows\s+key\b|\u229e|\brun\s+(?:dialog|box|window)\b|\bpress\s+(?:and\s+hold\s+)?(?:the\s+)?win(?:dows)?\b|\bcmd\s*\+\s*space\b|\bfile\s+explorer\b[^.]{0,60}address\s+bar|\baddress\s+bar\b[^.]{0,60}file\s+explorer/i;
  const PASTE = /\b(?:ctrl|control|cmd|command|\u2318)\s*\+?\s*v\b|\bpaste\b/i;
  const ENTER = /\bpress\s+(?:the\s+)?(?:enter|return)\b|\bhit\s+(?:enter|return)\b/i;
  const TERMINAL = /\b(?:terminal|powershell|command\s+prompt|run\s+as\s+administrator)\b/i;

  function pageContext(text) {
    const t = String(text || '').slice(0, MAX_PAGE);
    const lure = LURE.test(t), keys = RUN_KEYS.test(t), paste = PASTE.test(t);
    return {
      lure: lure || keys,
      instruction: (keys && paste) || (lure && TERMINAL.test(t) && paste),
      enter: ENTER.test(t),
      paste,
      lureWording: lure,
      keys
    };
  }

  const NONE = { action: 'allow', score: 0, reasons: [] };

  // A command is about to be copied. `pageText` may be a string or a function (read only when needed).
  function analyze({ clip, pageText }) {
    const c = scoreCommand(clip);
    if (!c.score) return NONE;
    if (c.score >= 3) return { action: 'block', score: c.score, reasons: c.reasons };
    const ctx = pageContext(typeof pageText === 'function' ? pageText() : pageText);
    if ((c.score >= 2 && ctx.lure && (ctx.paste || ctx.keys)) || (c.score >= 1 && ctx.instruction && ctx.lureWording)) {
      const extra = ctx.keys && ctx.instruction ? ['run-instructions'] : ctx.lureWording ? ['verification-lure'] : [];
      return { action: 'block', score: c.score, reasons: [...c.reasons, ...extra] };
    }
    return NONE;
  }

  // No copy happened, but the page itself tells the person to run something.
  function scanPage(text) {
    const t = String(text || '').slice(0, MAX_PAGE);
    if (!PASTE.test(t) && !ENTER.test(t)) return NONE;
    const ctx = pageContext(t);
    if (!ctx.instruction && !(ctx.lureWording && ctx.enter)) return NONE;
    let best = { score: 0, reasons: [] };
    for (const line of t.split('\n')) {
      if (line.length < 12 || line.length > 2000) continue;
      const s = scoreCommand(line);
      if (s.score > best.score) best = s;
    }
    const strongInstruction = ctx.keys && ctx.lureWording;
    if (best.score >= 2 || (best.score >= 1 && ctx.instruction && ctx.lureWording) || strongInstruction) {
      const why = [...best.reasons, ctx.keys ? 'run-instructions' : 'verification-lure'];
      return { action: 'warn', score: best.score, reasons: [...new Set(why)] };
    }
    return NONE;
  }

  // Cheap first look at a page's title, headings and buttons, so the full text is read only when it could matter.
  const looksLikePrompt = (text) => LURE.test(String(text || '')) || RUN_KEYS.test(String(text || ''));

  const RULE_IDS = [
    ...RULES.map(([id]) => id),
    'hidden-characters', 'disguised-comment', 'padded-command',
    'file-path-trick', 'hidden-payload', 'run-instructions', 'verification-lure'
  ];

  root.KikoClickFix = { analyze, scanPage, scoreCommand, pageContext, looksLikePrompt, SAFE_TEXT, RULE_IDS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
