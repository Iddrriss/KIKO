// Small domain signature list for known ad and analytics services.
// This deliberately excludes broad social-network domains that also serve embeds.
(function (root) {
  const TRACKERS = {
    'google-analytics.com': 'Google Analytics',
    'doubleclick.net': 'Google Ads', 'googlesyndication.com': 'Google Ads',
    'facebook.net': 'Meta Pixel',
    'hotjar.com': 'Hotjar', 'clarity.ms': 'Microsoft Clarity',
    'segment.com': 'Segment', 'segment.io': 'Segment', 'mixpanel.com': 'Mixpanel',
    'analytics.tiktok.com': 'TikTok Pixel', 'analytics-sg.tiktok.com': 'TikTok Pixel',
    'ads-twitter.com': 'X Ads', 'criteo.com': 'Criteo', 'taboola.com': 'Taboola',
    'outbrain.com': 'Outbrain', 'scorecardresearch.com': 'Comscore', 'adnxs.com': 'Xandr Ads'
  };

  function trackerFor(host) {
    const h = String(host || '').toLowerCase().replace(/\.+$/, '');
    for (const domain in TRACKERS) if (h === domain || h.endsWith('.' + domain)) return TRACKERS[domain];
    return null;
  }

  root.KikoTrackerDomains = { trackerFor };
})(globalThis);
