// ClickFix clipboard guard. Runs in the page itself (world: MAIN), in every frame, before the page's own
// scripts. background.js registers it with one of two tiny files that decide the mode, so the page has
// no message it could send to switch the guard off:
//   guard-protect.js  copy a harmless note in place of a dangerous command, and tell KIKO
//   guard-watch.js    leave the copy alone, but still tell KIKO
(() => {
  const CF = globalThis.KikoClickFix;
  if (!CF) return;

  globalThis.__kikoGuard = function (protect) {
    const pageText = () => { try { return document.body ? document.body.innerText : ''; } catch { return ''; } };
    const verdict = (text) => {
      try { return typeof text === 'string' && text.length > 7 ? CF.analyze({ clip: text, pageText }) : null; } catch { return null; }
    };
    // Returns the harmless text to copy instead, or null in watch mode. Only rule names are reported, never the text.
    const stopped = (v, source) => {
      try { (window.top || window).postMessage({ __kiko: 'clickfix', source, reasons: v.reasons, neutralised: protect }, '*'); } catch { /* ignore */ }
      return protect ? CF.SAFE_TEXT : null;
    };
    const check = (text, source) => { const v = verdict(text); return v && v.action === 'block' ? stopped(v, source) : null; };

    if (window.Clipboard) {
      const P = window.Clipboard.prototype, writeText = P.writeText, write = P.write;
      if (typeof writeText === 'function') {
        P.writeText = function (text) { return writeText.call(this, check(text, 'writeText') || text); };
      }
      if (typeof write === 'function' && window.ClipboardItem) {
        P.write = function (items) {
          const self = this, args = arguments;
          let list; try { list = Array.from(items || []); } catch { return write.apply(self, args); }
          return Promise.all(list.map(async (item) => {
            try {
              if (!item.types || !item.types.includes('text/plain')) return item;
              const safe = check(await (await item.getType('text/plain')).text(), 'write');
              return safe ? new window.ClipboardItem({ 'text/plain': new Blob([safe], { type: 'text/plain' }) }) : item;
            } catch { return item; }
          })).then((checked) => write.call(self, checked));
        };
      }
    }

    if (window.DataTransfer) {
      const setData = window.DataTransfer.prototype.setData;
      window.DataTransfer.prototype.setData = function (type, data) {
        const safe = /^text(\/plain)?$/i.test(String(type)) ? check(data, 'copyEvent') : null;
        return safe ? setData.call(this, type, safe) : setData.apply(this, arguments);
      };
    }

    if (typeof document.execCommand === 'function') {
      const exec = Document.prototype.execCommand;
      const selectedText = () => {
        const el = document.activeElement;
        if (el && typeof el.value === 'string' && el.selectionStart != null && el.selectionEnd > el.selectionStart) return el.value.slice(el.selectionStart, el.selectionEnd);
        return String(window.getSelection ? window.getSelection() : '');
      };
      Document.prototype.execCommand = function (cmd) {
        if (/^(copy|cut)$/i.test(String(cmd))) {
          const safe = check(selectedText(), 'execCommand');
          if (safe) {
            const prev = document.activeElement, box = document.createElement('textarea');
            box.value = safe; box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
            (document.body || document.documentElement).append(box); box.select();
            try { return exec.call(this, 'copy'); } finally { box.remove(); if (prev && prev.focus) { try { prev.focus({ preventScroll: true }); } catch { /* ignore */ } } }
          }
        }
        return exec.apply(this, arguments);
      };
    }
  };
})();
