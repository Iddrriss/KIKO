// Runs inside the page itself (world: MAIN) so it can notice when a site asks for a sensitive permission.
// It only REPORTS the request to KIKO via postMessage. It never blocks, changes or answers the request,
// and every wrapped function still calls the original and returns its result unchanged.
// (The clipboard guard lives in guard-core.js, which background.js registers separately.)
(() => {
  if (window.__kikoHooks) return;
  window.__kikoHooks = true;
  const tell = (kind) => {
    try {
      const gesture = navigator.userActivation && navigator.userActivation.isActive;
      window.postMessage({ __kiko: 'permission', kind, noGesture: !gesture }, '*');
    } catch { /* ignore */ }
  };
  const wrap = (obj, name, kind, when) => {
    try {
      const orig = obj && obj[name];
      if (typeof orig !== 'function') return;
      obj[name] = function (...args) { try { if (!when || when()) tell(kind); } catch { /* ignore */ } return orig.apply(this, args); };
    } catch { /* ignore */ }
  };
  wrap(window.Notification, 'requestPermission', 'notifications', () => window.Notification.permission === 'default');
  if (window.PushManager) wrap(window.PushManager.prototype, 'subscribe', 'notifications');
  if (navigator.geolocation) { wrap(navigator.geolocation, 'getCurrentPosition', 'location'); wrap(navigator.geolocation, 'watchPosition', 'location'); }
  if (navigator.mediaDevices) wrap(navigator.mediaDevices, 'getUserMedia', 'camera');
  if (navigator.clipboard) wrap(navigator.clipboard, 'readText', 'clipboard');
})();
