// Settings and palettes shared by the page engine, the popup and the background worker.
(() => {
  const PALETTES = {
    vscode:   { name: 'VS Code navy',  bg: '#282c34', fg: '#abb2bf', link: '#61afef' },
    midnight: { name: 'Midnight navy', bg: '#1a2336', fg: '#a3aec2', link: '#6ea8e6' },
    slate:    { name: 'Slate grey',    bg: '#2b2d30', fg: '#adb0b5', link: '#7fa9d4' },
    black:    { name: 'Soft black',    bg: '#1a1b1e', fg: '#9fa2a8', link: '#6f9bc8' },
  };

  const DEFAULTS = {
    enabled: true,
    palette: 'vscode',
    text: 50,       // 0..100, 50 is the palette's own text colour
    images: 85,     // image brightness in percent
    dim: 0,         // extra darkness below the monitor's own minimum, percent
    warm: 0,        // blue light reduction, percent
    evening: { on: true, from: '18:00', to: '06:00', dim: 15, warm: 25 },
    sites: {},      // host -> 'smart' | 'filter' | 'off'
  };

  // These draw their text on a <canvas>, so there is no CSS to recolour.
  const FILTER_HOSTS = new Set(['docs.google.com']);

  const withDefaults = s => ({
    ...DEFAULTS, ...s,
    evening: { ...DEFAULTS.evening, ...(s && s.evening) },
    sites: { ...(s && s.sites) },
  });

  const siteMode = (s, host) => s.sites[host] || (FILTER_HOSTS.has(host) ? 'filter' : 'smart');

  const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  function isEvening(s, now = new Date()) {
    if (!s.evening.on || !s.evening.from || !s.evening.to) return false;
    const n = now.getHours() * 60 + now.getMinutes();
    const a = minutes(s.evening.from), b = minutes(s.evening.to);
    return a <= b ? n >= a && n < b : n >= a || n < b;
  }

  // Dimming and warmth in force right now.
  function comfort(s, now) {
    const e = isEvening(s, now);
    return {
      dim: e ? Math.max(s.dim, s.evening.dim) : s.dim,
      warm: e ? Math.max(s.warm, s.evening.warm) : s.warm,
    };
  }

  // One name per site; local files have no host.
  const hostOf = url => {
    try { const u = new URL(url); return u.protocol === 'file:' ? 'local files' : u.hostname; }
    catch { return ''; }
  };

  globalThis.NavyConfig = { PALETTES, DEFAULTS, withDefaults, siteMode, isEvening, comfort, hostOf };
})();
