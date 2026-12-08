// KIKO popup. Renders with textContent only (no innerHTML from data) so page-derived strings can't inject markup.
(() => {
  const app = document.getElementById('app');
  const send = (m) => new Promise((res) => chrome.runtime.sendMessage(m, (r) => res(r || {})));
  const TOPICS = [['everyday', 'Everyday safety'], ['developer', 'For developers'], ['both', 'Both']];
  const FREQ = [[15, 'Every 15 minutes'], [30, 'Every 30 minutes'], [60, 'Every hour'], [1440, 'Once a day'], [0, 'Only when I ask']];
  const QUIET = [['22-7', '10 PM – 7 AM'], ['23-8', '11 PM – 8 AM'], ['none', 'No quiet hours']];
  const LABEL = { danger: 'Risky', caution: 'Be careful', info: 'Just so you know', clear: 'Nothing unusual', unknown: 'Couldn\'t fully check' };
  const labelFor = (a) => a.level === 'danger' ? (a.confidence === 'reported' ? 'Reported as harmful' : 'Looks like a fake') : LABEL[a.level];
  const TAG = { confirmed: 'Reported', heuristic: 'Heads up', info: 'FYI' };

  let state = { assessment: null, settings: {}, progress: {}, intelMeta: {} };
  let view = 'status';
  let toast = '';
  let investigated = false;
  
  let showAnalysisDetails = false;

  // Refresh the on-device threat list from the live feeds (the worker also does this every 6 hours).
  let isSyncingIntel = false;
  async function syncThreats() {
    if (isSyncingIntel) return;
    isSyncingIntel = true; render();
    const r = await send({ type: 'sync-intel' });
    if (r && r.meta) state.intelMeta = r.meta;
    isSyncingIntel = false; render();
  }

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
    return el;
  }

  // motion helpers
  const calm = () => state.settings.animations === false || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const draw = (expr) => KikoMascot.svg(expr, 96, { static: calm() });
  const mascot = (expr) => { const d = h('div', { class: 'mascot' }); d.dataset.expr = expr; d.innerHTML = draw(expr); return d; }; // trusted SVG from our own code
  const swap = (el, expr) => { el.dataset.expr = expr; el.innerHTML = draw(expr); };
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  let typingToken = 0;
  // Types text into an element, a few letters at a time. Clicking anywhere finishes it instantly.
  async function type(el, text, ms) {
    if (calm()) { el.textContent = text; return; }
    const my = typingToken; el.textContent = '';
    for (let i = 1; i <= text.length; i++) {
      if (my !== typingToken) { el.textContent = text; return; }
      el.textContent = text.slice(0, i); await wait(ms);
    }
  }
  // KIKO "speaks": talks while the words appear, then settles into the right expression.
  async function speak(m, h1, p, t1, t2, final) {
    if (calm()) { h1.textContent = t1; p.textContent = t2; return; }
    typingToken++; const my = typingToken;
    swap(m, 'speaking'); await type(h1, t1, 16); if (my !== typingToken) return;
    await type(p, t2, 9); if (my !== typingToken) return;
    swap(m, final);
  }
  const BADGE_NAMES = { 'first-tip': 'Good listener', 'first-investigation': 'Junior detective', 'safe-choice': 'Turned back', 'streak-3': 'Three-day streak', 'level-3': 'Level 3' };
  let prevXp = null, floatXp = 0, celebrate = null, animated = '', quick = false;

  const xpBar = () => {
    const p = state.progress, xp = p.xp || 0, lvl = 1 + Math.floor(xp / 100);
    const from = prevXp == null || calm() ? xp % 100 : (Math.floor(prevXp / 100) === Math.floor(xp / 100) ? prevXp % 100 : 0);
    const fill = h('i', { style: `width:${from}%` });
    if (from !== xp % 100) requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = (xp % 100) + '%'; }));
    prevXp = xp;
    const row = h('div', { class: 'xp' }, `Level ${lvl}`, h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': xp % 100, 'aria-valuemin': 0, 'aria-valuemax': 100 }, fill), `${xp} XP`, p.streak ? ` · ${p.streak}-day streak` : '');
    if (floatXp) { row.append(h('span', { class: 'xp-float', 'aria-hidden': 'true' }, `+${floatXp} XP`)); floatXp = 0; }
    return row;
  };

  async function award(kind) {
    const r = await send({ type: 'award', kind });
    if (r.progress) {
      state.progress = r.progress; floatXp = r.gained;
      const badge = (r.unlocked || [])[0];
      toast = badge ? `New badge: ${BADGE_NAMES[badge] || 'Unlocked'}!` : r.leveledUp ? 'Level up!' : '';
      if (badge || r.leveledUp) celebrate = Date.now();
    }
  }

  // Onboarding
  function onboarding() {
    const s = { tip: 30, topic: 'everyday', quiet: '22-7', monitoring: 'auto' };
    const sel = (opts, key) => h('select', { onchange: (e) => { s[key] = e.target.value; } }, opts.map(([v, t]) => h('option', { value: v, selected: String(s[key]) === String(v) }, t)));
    return h('div', { class: 'view-enter' },
      h('div', { class: 'top' }, mascot('hello'), h('div', { class: 'bubble' }, h('h1', {}, 'Welcome to KIKO'), h('p', {}, 'Your lightweight companion that alerts you when a website or link looks risky.'))),
      h('div', { class: 'note' }, 'Tip: Pin KIKO to your toolbar from the puzzle piece icon for quick access.'),
      h('div', { class: 'field' }, h('label', {}, 'How often should I share cyber tips?'), sel(FREQ, 'tip')),
      h('div', { class: 'field' }, h('label', {}, 'What should my tips be about?'), sel(TOPICS, 'topic')),
      h('div', { class: 'field' }, h('label', {}, 'When should I stay quiet?'), sel(QUIET, 'quiet')),
      h('div', { class: 'field' }, h('label', {}, 'Website monitoring'), sel([['auto', 'Automatic (checks every site quietly)'], ['manual', 'Only when I click KIKO']], 'monitoring')),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async () => {
        const [qs, qe] = s.quiet === 'none' ? [null, null] : s.quiet.split('-').map(Number);
        const r = await send({ type: 'save-settings', settings: { onboarded: true, tipFrequencyMinutes: Number(s.tip), tipTopic: s.topic, quietStart: qs, quietEnd: qe, monitoring: s.monitoring } });
        state.settings = r.settings; render();
      } }, 'Let\'s go!')));
  }

  // Status / investigation
  let tipTestMsg = '';
  async function testTip() {
    const r = await send({ type: 'test-tip' });
    tipTestMsg = r.level === 'denied'
      ? 'Notifications are turned off for KIKO. Turn them on in your computer\'s notification settings.'
      : 'I just sent a test tip. If you do not see it, check your computer\'s notification or Focus settings for Chrome. Real tips also wait for you here, with a TIP badge on my icon.';
    render();
  }

  function tipCard() {
    const t = state.pendingTip;
    if (!t) return null;
    return h('section', { class: 'card' }, h('h2', {}, 'A tip from KIKO'), h('p', {}, t.text),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: async () => {
        const r = await send({ type: 'read-tip' });
        if (r.progress) { state.progress = r.progress; toast = `+${r.gained} XP`; }
        state.pendingTip = null; render();
      } }, 'Thanks, KIKO!')));
  }

  function status() {
    const a = state.assessment;
    const manual = state.settings.monitoring === 'manual';
    if (!a) {
      return h('div', { class: 'view-enter' }, h('div', { class: 'top' }, mascot('idle', 'float'), h('div', { class: 'bubble' }, h('h1', {}, 'No active web page'), h('p', {}, 'Navigate to any website to view safety details.'))),
        intelBar(),
        footer());
    }
    const expr = a.expression;
    const key = a.url + '|' + a.level;
    const play = !calm() && animated !== key;
    const m = mascot(play ? 'scanning' : expr);
    const h1 = h('h1', {}, play ? (quick ? 'Looking again...' : 'Taking a look...') : a.headline);
    const pp = h('p', {}, play ? '' : a.summary);
    const top = h('div', { class: 'top' }, m, h('div', { class: 'bubble' }, h1, pp));
    if (play) {
      animated = key; const wasQuick = quick; quick = false; const my = ++typingToken;
      (async () => {
        await wait(wasQuick ? 250 : (a.level === 'clear' ? 500 : 750));
        if (my !== typingToken) return;
        if (a.level === 'danger' || a.level === 'caution') {
          // Serious news: react first (gasp / worry), then say it with that expression held.
          swap(m, expr); await wait(350); if (my !== typingToken) return;
          await type(h1, a.headline, 14); if (my !== typingToken) return;
          await type(pp, a.summary, 8);
        } else { await speak(m, h1, pp, a.headline, a.summary, expr); }
      })();
    }
    const chips = h('div', { class: play ? 'chips reveal' : 'chips', style: `--d:${a.level === 'danger' || a.level === 'caution' ? 1100 : 750}ms` }, h('span', { class: `chip ${a.level}` }, labelFor(a)), h('span', { class: 'chip', title: a.url }, a.domain));
    const nodes = [top, chips];

    // Progressive disclosure: Only show detailed cards when user expands them
    if (a.findings.length) {
      const toggleBtn = h('button', {
        class: 'btn-details-toggle',
        onclick: () => {
          showAnalysisDetails = !showAnalysisDetails;
          render();
        }
      }, showAnalysisDetails ? '▴ Hide detailed analysis' : `Why am I seeing this? (${a.findings.length} findings) ▾`);
      nodes.push(toggleBtn);

      if (showAnalysisDetails) {
        const list = h('ul', { class: 'findings' }, a.findings.slice(0, 4).map((f, i) => h('li', { style: `--i:${i}` }, h('span', { class: `tag ${f.kind}` }, TAG[f.kind] || 'Note'), h('span', {}, f.text))));
        nodes.push(h('section', { class: 'card' }, h('h2', {}, 'Findings Breakdown'), list));
        const actionItems = a.actions.map((t, i) => h('li', { style: `--i:${i + 3}` }, t));
        if (a.intelStatus === 'unavailable') {
          nodes.push(h('section', { class: 'card' }, h('h2', {}, 'Recommended actions'), h('ul', { class: 'actions' }, actionItems),
            h('p', { class: 'caption' }, 'Offline: checking with local rules only.')));
        } else {
          nodes.push(h('section', { class: 'card' }, h('h2', {}, 'Recommended actions'), h('ul', { class: 'actions' }, actionItems)));
        }
        if (!investigated) { investigated = true; award('investigation').then(render); }
      }
    }

    const row = h('div', { class: 'row' });
    if (a.level === 'danger' || a.level === 'caution') {
      row.append(h('button', { class: `btn ${a.level === 'danger' ? 'danger' : ''}`, onclick: async () => { await award('wentBack'); chrome.tabs.goBack(state.tabId, () => { void chrome.runtime.lastError; window.close(); }); } }, 'Take me back'));
    }
    row.append(h('button', { class: 'btn ghost', id: 'scan', onclick: scan }, manual ? 'Scan this website' : 'Scan again'));
    nodes.push(row, intelBar(), footer());
    return h('div', { class: 'view-enter' }, nodes);
  }

  function intelBar() {
    const meta = state.intelMeta || {};
    const count = meta.count || 0;
    const label = count > 0 ? `${count.toLocaleString()} threats active` : 'Active threat database';
    return h('div', { class: 'intel-pill' },
      h('div', { class: 'intel-badge' }, h('span', { class: 'intel-dot' }), h('span', {}, label)),
      h('button', {
        class: `intel-sync-btn ${isSyncingIntel ? 'spinning' : ''}`,
        title: 'Update the threat list', 'aria-label': 'Update the threat list',
        onclick: (e) => syncThreats(e.target)
      }, '↻')
    );
  }

  async function scan(e) {
    e.target.disabled = true; e.target.textContent = 'Looking...';
    const mm = document.querySelector('.mascot'); if (mm && !calm()) swap(mm, 'scanning');
    await send({ type: 'scan-now' });
    setTimeout(async () => { state = { ...state, ...(await send({ type: 'get-state' })) }; investigated = false; animated = ''; quick = true; render(); }, calm() ? 900 : 1100);
  }

  function footer() {
    return h('div', {}, toast ? h('div', { class: 'toast', role: 'status' }, toast) : null, xpBar(),
      h('div', { class: 'row' }, h('button', { class: 'link', onclick: tip }, 'Give me a tip'), h('button', { class: 'link', onclick: () => { view = 'password'; render(); } }, 'Passwords'), h('button', { class: 'link', style: 'text-align:right', onclick: () => { view = 'settings'; render(); } }, 'Settings')));
  }

  async function tip() {
    const r = await send({ type: 'next-tip' }); await award('tip');
    toast = ''; view = 'tip'; state.tip = r.tip; render();
  }

  function tipView() {
    const m = mascot('tip');
    const pp = h('p', {}, calm() ? state.tip : '');
    if (!calm()) {
      const my = ++typingToken;
      (async () => { await wait(600); if (my !== typingToken) return; await type(pp, state.tip, 14); if (my === typingToken) swap(m, 'happy'); })();
    }
    return h('div', { class: 'view-enter' },
      h('div', { class: 'top' }, m, h('div', { class: 'bubble' }, h('h1', {}, 'Cyber tip'), pp)),
      toast ? h('div', { class: 'toast' }, toast) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { toast = ''; view = 'status'; render(); } }, 'Thanks, KIKO!')));
  }

  // Settings
  function settingsView() {
    const s = state.settings;
    const meta = state.intelMeta || {};
    const lastUpdate = meta.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString() : 'No successful feed update yet';
    const failedFeeds = (meta.failedSources || []).join(', ');
    const feedStatus = meta.syncStatus === 'failed'
      ? `The latest update failed${failedFeeds ? ` for ${failedFeeds}` : ''}. KIKO kept using its last available list.`
      : meta.syncStatus === 'partial'
        ? `The latest update was partial${failedFeeds ? `; unavailable feeds: ${failedFeeds}` : ''}. KIKO is using the feeds that updated.`
        : meta.syncStatus === 'ok'
          ? 'All threat feeds updated successfully.'
          : 'KIKO is using its built-in list until a feed update succeeds.';
    const save = async (patch) => { const r = await send({ type: 'save-settings', settings: patch }); state.settings = r.settings; render(); };
    const sel = (opts, value, onchange, label) => h('select', { 'aria-label': label, onchange }, opts.map(([v, t]) => h('option', { value: v, selected: String(value) === String(v) }, t)));
    const quietVal = s.quietStart == null ? 'none' : `${s.quietStart}-${s.quietEnd}`;

    return h('div', { class: 'view-enter' },
      h('div', { class: 'top' }, mascot('happy', 'float'), h('div', { class: 'bubble' }, h('h1', {}, 'Settings'), h('p', {}, 'Change me whenever you like.'))),
      h('div', { class: 'field' }, h('label', {}, 'Cyber tip frequency'), sel(FREQ, s.tipFrequencyMinutes, (e) => save({ tipFrequencyMinutes: Number(e.target.value) }), 'Tip frequency')),
      h('div', { class: 'field' }, h('label', {}, 'Tips are about'), sel(TOPICS, s.tipTopic || 'everyday', (e) => save({ tipTopic: e.target.value }), 'Tip topic')),
      h('div', { class: 'field' }, h('label', {}, 'Quiet hours'), sel(QUIET, quietVal, (e) => { const v = e.target.value; save(v === 'none' ? { quietStart: null, quietEnd: null } : { quietStart: +v.split('-')[0], quietEnd: +v.split('-')[1] }); }, 'Quiet hours')),
      h('div', { class: 'field' }, h('label', {}, 'Website monitoring'), sel([['auto', 'Automatic'], ['manual', 'Only when I click KIKO']], s.monitoring, (e) => save({ monitoring: e.target.value }), 'Monitoring mode')),
      h('label', { class: 'toggle' }, 'Animations', h('input', { type: 'checkbox', checked: s.animations !== false, onchange: (e) => save({ animations: e.target.checked }) })),
      h('label', { class: 'toggle' }, 'Protect my clipboard', h('input', { type: 'checkbox', checked: s.protectClipboard !== false, onchange: (e) => save({ protectClipboard: e.target.checked }) })),
      h('div', { class: 'note' }, 'Swaps a dangerous command a page tries to copy for a harmless note, and warns you. Turn it off to get the warning only.'),
      h('label', { class: 'toggle' }, 'Eyes-closed mode', h('input', { type: 'checkbox', checked: !!s.coverEyes, onchange: (e) => save({ coverEyes: e.target.checked }) })),
      h('p', { class: 'caption' }, 'Optional: shows an on-screen prompt on adult websites with reminders about risky ads.'),
      h('label', { class: 'toggle' }, 'Sounds', h('input', { type: 'checkbox', checked: !!s.sound, onchange: (e) => save({ sound: e.target.checked }) })),
      h('div', { class: 'card' },
        h('b', {}, 'Threat database'),
        h('p', { class: 'caption' }, `${meta.count ? meta.count.toLocaleString() : 'Active'} threat addresses cached locally.`),
        h('p', { class: 'caption' }, `Sources: ${(meta.sources || ['Bundled list']).join(', ')}`),
        h('p', { class: 'caption' }, `Last successful feed update: ${lastUpdate}`),
        h('p', { class: 'caption' }, feedStatus),
        h('button', { class: 'btn ghost', style: 'margin-top:8px', onclick: (e) => syncThreats(e.target) }, isSyncingIntel ? 'Updating\u2026' : 'Update the list now')
      ),
      h('div', { class: 'note' }, 'Checks run on your device. The network is used only to update the scam list and the list of website names, and, if you choose, for the password leak check.'),
      h('div', { class: 'note' }, 'You can limit which pages KIKO can access in Chrome. Automatic checks only run on sites you allow.'),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => chrome.tabs.create({ url: 'chrome://extensions' }) }, 'Manage site access')),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: testTip }, 'Send test tip')),
      tipTestMsg ? h('div', { class: 'note' }, tipTestMsg) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { view = 'password'; render(); } }, 'Check a password')),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { view = 'extensions'; render(); } }, 'Check my extensions')),
      h('p', { class: 'caption', style: 'margin-top:10px' }, `About: KIKO v${chrome.runtime.getManifest().version}. Includes data from the Public Suffix List (https://publicsuffix.org/), used under the Mozilla Public License 2.0.`),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { view = 'status'; render(); } }, '← Back')));
  }

  // ---------- Extension checkup ----------
  let extResult = null;
  async function checkExtensions() {
    const granted = await new Promise((res) => chrome.permissions.request({ permissions: ['management'] }, (ok) => { void chrome.runtime.lastError; res(!!ok); }));
    extResult = granted ? await send({ type: 'audit-extensions' }) : { denied: true };
    render();
  }
  function extensionsView() {
    const back = h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { view = 'settings'; render(); } }, '← Back'));
    const r = extResult;
    if (!r || r.denied || r.granted === false) {
      return h('div', { class: 'view-enter' },
        h('div', { class: 'top' }, mascot('curious'), h('div', { class: 'bubble' }, h('h1', {}, 'Extension checkup'),
          h('p', {}, r && r.denied ? 'Permission required to inspect extensions.' : 'Audit permissions across your installed extensions.'))),
        h('div', { class: 'note' }, 'Audits extension permission scopes locally. KIKO cannot view extension code and does not modify your extensions.'),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: checkExtensions }, 'Check my extensions')), back);
    }
    const list = r.results || [];
    const alerts = r.alerts || [];
    const loud = list.filter((e) => e.level === 'danger' || e.level === 'caution');
    const quiet = list.length - loud.length;
    const LABEL_EXT = { danger: 'Look closely', caution: 'Powerful' };
    const recent = alerts.filter((a) => Date.now() - (a.at || 0) < 14 * 864e5); // older notices fade out
    const changeCards = recent.slice(0, 3).map((a) => h('section', { class: 'card' },
      h('div', { class: 'chips' }, h('span', { class: 'chip caution' }, 'New access'), h('b', {}, a.name)),
      h('p', { class: 'caption' }, a.reasons[0] || 'Gained new permissions since the last check.')));
    const cards = loud.map((e) => h('section', { class: 'card' },
      h('div', { class: 'chips' }, h('span', { class: `chip ${e.level}` }, LABEL_EXT[e.level]), h('b', {}, e.name)),
      h('ul', { class: 'findings' }, e.reasons.filter((x) => x.level !== 'info').slice(0, 3).map((x) => h('li', {}, h('span', {}, x.text))))));
    return h('div', { class: 'view-enter' },
      h('div', { class: 'top' }, mascot(loud.some((e) => e.level === 'danger') || alerts.length ? 'worried' : 'happy'), h('div', { class: 'bubble' }, h('h1', {}, 'Extension checkup'),
        h('p', {}, loud.length ? `I looked at ${list.length} extensions. ${loud.length} can do a lot, so make sure you trust ${loud.length === 1 ? 'it' : 'them'}.` : `I looked at ${list.length} extensions and none stood out.`))),
      changeCards,
      cards,
      quiet ? h('p', { class: 'caption' }, `${quiet} other${quiet === 1 ? '' : 's'} have limited access.`) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => chrome.tabs.create({ url: 'chrome://extensions' }) }, 'Open extensions page')), back);
  }

  // Password helper. The password lives only in this input; leaving the screen clears it.
  let pwGen = '';
  function passwordView() {
    const PW = window.KikoPassword;
    const back = h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => { pwGen = ''; view = 'status'; render(); } }, '← Back'));
    const input = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Password to check', placeholder: 'Type a password to check', style: 'width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px' });
    const show = h('button', { class: 'link', type: 'button', onclick: () => { const t = input.type === 'password'; input.type = t ? 'text' : 'password'; show.textContent = t ? 'Hide' : 'Show'; } }, 'Show');
    const leakOut = h('div', { 'aria-live': 'polite' });
    const verdict = (tone, text) => h('p', { style: `margin:8px 0;padding:10px 12px;border-radius:10px;font-weight:600;background:${tone === 'bad' ? '#fee2e2' : tone === 'good' ? '#dcfce7' : '#f1f5f9'};color:#0f172a` }, text);

    async function check() {
      if (!input.value) { leakOut.replaceChildren(verdict('neutral', 'Type a password first.')); return; }
      leakBtn.disabled = true; leakOut.replaceChildren(verdict('neutral', 'Checking…'));
      const r = await PW.leakCheck(input.value);
      leakBtn.disabled = false;
      leakOut.replaceChildren(r.error
        ? verdict('neutral', 'I could not reach the check just now, so I cannot say either way. Try again later.')
        : r.found
          ? verdict('bad', `Leaked. This password has appeared in ${r.count.toLocaleString('en-US')} known data leaks. Do not use it, and change it anywhere you already do.`)
          : verdict('good', 'Not found in known leaks. That is good, but it does not prove the password is strong or safe.'));
    }
    const leakBtn = h('button', { class: 'btn', type: 'submit' }, 'Check if it has leaked');
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); check(); } }, h('div', { class: 'row' }, input, show), h('div', { class: 'row' }, leakBtn));
    input.addEventListener('input', () => leakOut.replaceChildren());

    // Strength and generator live under "More tools" so the quick check stays the main action.
    const colours = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#15803d'];
    const meter = h('div', { style: 'height:8px;border-radius:6px;background:#e2e8f0;margin:8px 0 4px;overflow:hidden' }, h('div', { style: 'height:100%;width:0;transition:width .2s' }));
    const out = h('div', { 'aria-live': 'polite' });
    input.addEventListener('input', () => {
      const r = PW.analyze(input.value);
      const bar = meter.firstChild;
      bar.style.width = r.empty ? '0' : `${(r.score + 1) * 20}%`; bar.style.background = colours[r.score];
      if (r.empty) { out.replaceChildren(); return; }
      out.replaceChildren(
        h('p', { style: 'font-weight:600' }, `${r.label}. ${r.crackTime === 'instantly' ? 'It could be cracked instantly' : 'It could take ' + r.crackTime + ' to crack'} if a site\'s password list were stolen.`),
        ...r.problems.map((t) => h('p', { class: 'note' }, '• ' + t)),
        ...r.good.map((t) => h('p', { class: 'note' }, '• ' + t)));
    });
    const genOut = h('div');
    const genBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => {
      pwGen = PW.generate({ length: 20 });
      genOut.replaceChildren(h('code', { style: 'display:block;word-break:break-all;padding:8px;background:#f1f5f9;border-radius:8px;margin:6px 0' }, pwGen),
        h('button', { class: 'link', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(pwGen); genOut.append(h('p', { class: 'note' }, 'Copied. Save it in a password manager before you close this.')); } catch { genOut.append(h('p', { class: 'note' }, 'Could not copy. Select it and copy by hand.')); } } }, 'Copy'));
    } }, 'Make me a strong password');
    const more = h('details', { style: 'margin-top:10px' }, h('summary', { style: 'cursor:pointer;font-weight:600;font-size:13px' }, 'More tools: strength and a new password'),
      meter, out, genOut, h('div', { class: 'row' }, genBtn),
      h('p', { class: 'note' }, 'A password manager is the safest place to keep many strong passwords. Use a different password for every account, and turn on two-step sign-in for email first.'));

    return h('div', { class: 'view-enter' },
      h('div', { class: 'top' }, mascot('curious', 'float'), h('div', { class: 'bubble' }, h('h1', {}, 'Has it leaked?'), h('p', {}, 'Check a password before you use it. Nothing is saved.'))),
      h('section', { class: 'card' }, form, leakOut,
        h('p', { class: 'note' }, 'Uses the k-anonymity protocol via HaveIBeenPwned. The full password is never sent.'),
        more),
      back);
  }

  function statusWithTip() {
    const el = status(), card = tipCard();
    if (card && el.firstElementChild) el.firstElementChild.after(card);
    return el;
  }

  function render() {
    document.body.classList.toggle('no-anim', state.settings.animations === false);
    typingToken++; // stop any typing from the previous screen
    app.replaceChildren(!state.settings.onboarded ? onboarding() : view === 'password' ? passwordView() : view === 'extensions' ? extensionsView() : view === 'settings' ? settingsView() : view === 'tip' ? tipView() : statusWithTip());
    // Badge or level-up: KIKO celebrates (not while a tip is being typed), then settles back.
    if (celebrate && !calm() && view !== 'tip') {
      celebrate = null;
      const m = app.querySelector('.mascot');
      if (m) { const back = m.dataset.expr; setTimeout(() => { if (m.isConnected) { swap(m, 'celebrating'); setTimeout(() => m.isConnected && swap(m, back), 1900); } }, 450); }
    }
  }

  (async () => {
    state = { ...state, ...(await send({ type: 'get-state' })) };
    render();
  })();
})();
