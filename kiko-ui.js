// KIKO on-page UI. Classic script shared by the content script (and the motion lab).
//   KikoUI.center(opts)  interrupting pop-up for high/critical findings
//   KikoUI.corner(opts)  small top-right card for mild findings and heads-ups
//   KikoUI.chip(opts)    tiny label next to a link
// All text is set with textContent (never innerHTML), so page-derived strings can't inject markup.
(function (root) {
  const TAG = { confirmed: 'Reported', heuristic: 'Heads up', info: 'FYI' };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .ui { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #14213d; }
    button { font: inherit; cursor: pointer; border: 0; }
    button:focus-visible { outline: 3px solid #14213d; outline-offset: 2px; }

    /* Center pop-up ---------- */
    .veil { position: fixed; inset: 0; background: rgba(15,23,60,.72); display: flex; align-items: safe center; justify-content: center; padding: 52px 16px 16px; overflow-y: auto; animation: veilIn .25s ease-out both; }
    .card { background: #fff; width: 100%; max-width: 460px; border-radius: 26px; padding: 6px 26px 22px; text-align: center; box-shadow: 0 24px 70px rgba(0,0,0,.45); animation: dropIn .6s cubic-bezier(.34,1.56,.64,1) both; }
    .card.shake { animation: dropIn .6s cubic-bezier(.34,1.56,.64,1) both, nudge .5s .65s ease-in-out 2; }
    .hero { display: flex; justify-content: center; margin: -34px 0 0; }
    .hero .m { filter: drop-shadow(0 10px 18px rgba(15,23,60,.25)); animation: launch .7s .1s cubic-bezier(.34,1.56,.64,1) both; }
    h1 { font-size: 22px; line-height: 1.25; margin: 6px 0 8px; }
    .chip { display: inline-block; font-weight: 800; font-size: 13px; padding: 4px 12px; border-radius: 999px; background: #fdecec; color: #b42318; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; }
    .chip.amber { background: #fff4e0; color: #93370d; }
    p.sum { margin: 10px 0 12px; color: #3a4766; line-height: 1.5; font-size: 15px; }
    .why { text-align: left; background: #f3f6ff; border-radius: 16px; padding: 6px 14px; margin: 0 0 14px; }
    .why-title { font-size: 12px; font-weight: 800; color: #3a4766; padding: 4px 0 2px; }
    .row { display: flex; gap: 8px; align-items: flex-start; padding: 8px 0; border-top: 1px solid #e0e8fb; font-size: 14px; line-height: 1.4; animation: rise .4s both; }
    .row:first-child { border-top: 0; }
    .tag { flex: none; font-size: 11px; font-weight: 800; border-radius: 6px; padding: 2px 7px; margin-top: 1px; background: #eaf0ff; color: #2f6bff; }
    .tag.confirmed { background: #fdecec; color: #b42318; } .tag.heuristic { background: #fff4e0; color: #93370d; }
    .go { width: 100%; background: #2f6bff; color: #fff; font-weight: 800; font-size: 17px; padding: 14px 18px; border-radius: 16px; box-shadow: 0 6px 0 #1f4fcc; transition: transform .1s, box-shadow .1s; }
    .go:active { transform: translateY(4px); box-shadow: 0 2px 0 #1f4fcc; }
    .link { background: none; color: #667085; font-size: 13px; font-weight: 600; padding: 12px 8px 0; text-decoration: underline; }
    .sure { background: #fff4e0; border-radius: 14px; padding: 12px; margin-top: 10px; text-align: left; font-size: 13.5px; animation: rise .3s both; }
    .sure .btns { display: flex; gap: 8px; margin-top: 8px; }
    .sure button { flex: 1; padding: 9px; border-radius: 11px; font-weight: 700; }
    .sure .stay { background: #2f6bff; color: #fff; } .sure .risk { background: #fff; color: #b42318; border: 1px solid #f1c5c0; }

    /* Corner card */
    .corner { position: fixed; top: 20px; right: 20px; width: 400px; max-width: calc(100vw - 28px); display: flex; gap: 10px; align-items: flex-start; animation: slideIn .55s cubic-bezier(.34,1.56,.64,1) both; }
    .corner .m { flex: none; animation: hop .6s .15s cubic-bezier(.34,1.56,.64,1) both; filter: drop-shadow(0 6px 12px rgba(15,23,60,.2)); }
    .bubble { position: relative; flex: 1; background: #fff; border: 1px solid #dde6fb; border-radius: 18px; padding: 12px 14px; box-shadow: 0 14px 34px -8px rgba(15,23,60,.3); }
    .bubble::before { content: ""; position: absolute; left: -7px; top: 26px; width: 12px; height: 12px; background: #fff; border-left: 1px solid #dde6fb; border-bottom: 1px solid #dde6fb; transform: rotate(45deg); }
    .bubble h2 { font-size: 15px; margin: 0 24px 3px 0; line-height: 1.3; }
    .bubble p { margin: 0 0 8px; font-size: 13px; color: #475569; line-height: 1.45; }
    .x { position: absolute; top: 6px; right: 8px; background: none; color: #94a3b8; font-size: 20px; line-height: 1; padding: 2px 7px; border-radius: 8px; }
    .x:hover { background: #f1f5f9; color: #14213d; }
    .mini { display: flex; gap: 6px; }
    .mini button { flex: 1; padding: 8px 10px; border-radius: 11px; font-weight: 700; font-size: 13px; background: #eaf0ff; color: #2f6bff; }
    .mini button.p { background: #2f6bff; color: #fff; }
    .drawer { margin-top: 8px; background: #f8fafc; border-radius: 12px; padding: 2px 10px; font-size: 12.5px; }

    /* Link chip */
    .linkchip { position: fixed; display: flex; gap: 6px; align-items: center; background: #14213d; color: #fff; font-size: 12.5px; font-weight: 600; padding: 6px 10px 6px 6px; border-radius: 12px; box-shadow: 0 8px 22px rgba(0,0,0,.3); max-width: 320px; animation: pop .25s cubic-bezier(.34,1.56,.64,1) both; pointer-events: none; }
    .linkchip.bad { background: #b42318; } .linkchip.warn { background: #93370d; }

    @keyframes veilIn { from { opacity: 0 } }
    @keyframes dropIn { 0% { opacity: 0; transform: translateY(-60px) scale(.9) } 100% { opacity: 1; transform: none } }
    @keyframes launch { 0% { transform: translateY(40px) scale(.3) rotate(-14deg); opacity: 0 } 60% { transform: translateY(-8px) scale(1.12) rotate(4deg); opacity: 1 } 100% { transform: none } }
    @keyframes nudge { 25% { transform: translateX(-7px) } 75% { transform: translateX(7px) } }
    @keyframes rise { from { opacity: 0; transform: translateY(8px) } }
    @keyframes slideIn { 0% { opacity: 0; transform: translateX(80px) } 100% { opacity: 1; transform: none } }
    @keyframes hop { 0% { transform: scale(.4) rotate(-12deg); opacity: 0 } 60% { transform: scale(1.15) rotate(3deg); opacity: 1 } 100% { transform: none } }
    @keyframes pop { from { opacity: 0; transform: scale(.7) } }
    @media (prefers-reduced-motion: reduce) { .veil, .card, .card.shake, .m, .row, .corner, .sure, .linkchip { animation: none !important; } }
  `;

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function mascot(expr, size, cls) {
    const d = h('div', 'm' + (cls ? ' ' + cls : ''));
    d.innerHTML = (root.KikoMascot && root.KikoMascot.svg(expr, size)) || ''; // trusted: generated by our own code
    return d;
  }
  function mount(id) {
    const old = document.getElementById(id);
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = id;
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style'); style.textContent = CSS;
    const ui = h('div', 'ui'); shadow.append(style, ui);
    (document.documentElement).appendChild(host);
    return { host, ui, close: () => host.remove() };
  }
  const findingRows = (list, max) => (list || []).slice(0, max).map((f, i) => {
    const r = h('div', 'row'); r.style.animationDelay = (0.55 + i * 0.09) + 's';
    r.append(h('span', 'tag ' + f.kind, TAG[f.kind] || 'FYI'), h('span', '', f.text));
    return r;
  });

  // Center pop-up (high / critical)
  function center(o) {
    const a = o.assessment || {};
    const m = mount('kiko-center-host');
    const veil = h('div', 'veil'); veil.style.pointerEvents = 'auto';
    veil.setAttribute('role', 'alertdialog'); veil.setAttribute('aria-modal', 'true');
    const card = h('div', 'card shake');
    const title = h('h1', '', o.headline || a.headline); title.id = 'kiko-t';
    veil.setAttribute('aria-labelledby', 'kiko-t');
    const hero = h('div', 'hero'); hero.append(mascot(o.expression || a.expression || 'panic', 128));
    const chip = h('span', 'chip', a.domain || ''); const chipWrap = h('div'); chipWrap.append(chip);
    const sum = h('p', 'sum', o.summary || a.summary);
    const maxWhy = (a.findings || []).some((f) => f.id === 'clickfix') ? 6 : 3;
    const rows = findingRows(a.findings, maxWhy);
    const why = h('div', 'why');
    if (rows.length) why.append(h('div', 'why-title', 'Why am I seeing this?'), ...rows);
    const go = h('button', 'go', o.primaryLabel || 'Take me to safety');
    go.onclick = () => { m.close(); o.onBack && o.onBack(); };
    const more = h('button', 'link', o.secondaryLabel || 'Show me the site anyway');
    const slot = h('div');
    more.onclick = () => {
      more.remove();
      const s = h('div', 'sure');
      s.append(h('div', '', 'Are you sure? Scam pages are made to look real. Don\'t type any passwords or card details here.'));
      const b = h('div', 'btns'), stay = h('button', 'stay', 'Stay safe'), risk = h('button', 'risk', 'I understand, continue');
      stay.onclick = go.onclick; risk.onclick = () => { m.close(); o.onContinue && o.onContinue(); };
      b.append(stay, risk); s.append(b); slot.append(s); stay.focus();
    };
    card.append(hero, title, chipWrap, sum);
    if (why.children.length) card.append(why);
    const note = o.note || a.note;
    if (note) { const n = h('p', 'sum', note); n.style.cssText = 'font-size:13px;background:#eaf0ff;border-radius:10px;padding:8px 10px;margin-top:8px'; card.append(n); }
    card.append(go, more, slot); veil.append(card); m.ui.append(veil);
    // keep keyboard focus inside the pop-up
    veil.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [...card.querySelectorAll('button')]; if (!f.length) return;
      const first = f[0], last = f[f.length - 1], cur = m.ui.getRootNode().activeElement;
      if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
    });
    go.focus();
    return m;
  }

  // Corner card (mild findings and heads-ups)
  function corner(o) {
    const m = mount('kiko-corner-host');
    const wrap = h('div', 'corner'); wrap.style.pointerEvents = 'auto';
    wrap.setAttribute('role', 'status');
    const bub = h('div', 'bubble');
    const x = h('button', 'x', '×'); x.title = 'Dismiss'; x.setAttribute('aria-label', 'Dismiss');
    x.onclick = () => { m.close(); o.onClose && o.onClose(); };
    bub.append(x, h('h2', '', o.headline), h('p', '', o.summary || ''));
    if (o.findings && o.findings.length) {
      const d = h('div', 'drawer'); d.hidden = true; d.append(...findingRows(o.findings, 4).map(r => { r.style.animationDelay = '0s'; return r; }));
      const t = h('button', '', 'Why am I seeing this?'); t.style.cssText = 'background:none;color:#2f6bff;font-weight:700;font-size:12.5px;padding:0 0 6px;';
      t.onclick = () => { d.hidden = !d.hidden; t.textContent = d.hidden ? 'Why am I seeing this?' : 'Hide'; };
      bub.append(t, d);
    }
    const mini = h('div', 'mini');
    for (const b of o.buttons || []) {
      const btn = h('button', b.primary ? 'p' : '', b.label);
      btn.onclick = () => { if (b.close !== false) m.close(); b.onClick && b.onClick(); };
      mini.append(btn);
    }
    if (mini.children.length) bub.append(mini);
    wrap.append(mascot(o.expression || 'worried', 72), bub); m.ui.append(wrap);
    if (o.autoHideMs) setTimeout(() => m.close(), o.autoHideMs);
    return m;
  }

  // Link chip
  function chip(o) {
    const m = mount('kiko-chip-host');
    const el = h('div', 'linkchip ' + ({ danger: 'bad', caution: 'warn' }[o.level] || ''));
    const mini = h('div'); mini.innerHTML = (root.KikoMascot && root.KikoMascot.svg(o.expression || 'worried', 26, { face: true })) || '';
    el.append(mini, h('span', '', o.text));
    m.ui.append(el);
    const r = o.rect, top = r.bottom + 8 + 40 > innerHeight ? r.top - 44 : r.bottom + 8;
    el.style.top = Math.max(6, top) + 'px'; el.style.left = Math.max(6, Math.min(r.left, innerWidth - 330)) + 'px';
    return m;
  }

  root.KikoUI = { center, corner, chip };
})(typeof globalThis !== 'undefined' ? globalThis : window);
