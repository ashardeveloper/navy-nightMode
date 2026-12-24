// Colour maths. Every colour on a page goes through one of four curves, depending on
// what it is used for. All work in OKLab, where equal steps look equally bright.
(() => {
  if (globalThis.NavyColor) return;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const toLin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const toGam = c => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;

  function toLab([r, g, b]) {
    r = toLin(r); g = toLin(g); b = toLin(b);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [
      .2104542553 * l + .793617785 * m - .0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
      .0259040371 * l + .7827717662 * m - .808675766 * s,
    ];
  }
  function fromLab([L, A, B]) {
    const l = (L + .3963377774 * A + .2158037573 * B) ** 3;
    const m = (L - .1055613458 * A - .0638541728 * B) ** 3;
    const s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
      -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
    ].map(c => clamp(toGam(clamp(c))));
  }

  function hsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const f = n => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * clamp(Math.min(k - 3, 9 - k), -1, 1); };
    return [f(0), f(8), f(4)];
  }
  function toHsl([r, g, b]) {
    const x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2;
    if (!d) return [0, 0, l];
    const h = x === r ? (g - b) / d % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
  }

  let ctx;
  function viaCanvas(str) { // oklch(), lab(), color() and friends: let Chrome do it
    if (!ctx) {
      const c = new OffscreenCanvas(1, 1);
      ctx = c.getContext('2d', { willReadFrequently: true });
    }
    ctx.fillStyle = '#010203'; ctx.fillStyle = str; const a = ctx.fillStyle;
    ctx.fillStyle = '#030201'; ctx.fillStyle = str;
    if (a !== ctx.fillStyle) return null;
    ctx.clearRect(0, 0, 1, 1); ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255];
  }

  const num = (s, full) => s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s) / full;
  function parse(str) {
    str = str.trim().toLowerCase();
    if (str[0] === '#') {
      let h = str.slice(1);
      if (h.length < 5) h = [...h].map(c => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const v = [0, 2, 4, 6].map(i => i < h.length ? parseInt(h.slice(i, i + 2), 16) / 255 : 1);
      return v.some(Number.isNaN) ? null : v;
    }
    const m = /^(rgb|hsl)a?\(([^()]*)\)$/.exec(str);
    if (m) {
      const p = m[2].split(/[\s,\/]+/).filter(Boolean).map(x => x === 'none' ? '0' : x);
      const plain = p.every(x => /^[-+]?[\d.]+(e[-+]?\d+)?(%|deg)?$/.test(x));
      if (plain && p.length >= 3) {
        const a = p[3] === undefined ? 1 : clamp(num(p[3], 1));
        return m[1] === 'rgb'
          ? [...p.slice(0, 3).map(x => clamp(num(x, 255))), a]
          : [...hsl(parseFloat(p[0]), clamp(parseFloat(p[1]) / 100), clamp(parseFloat(p[2]) / 100)), a];
      }
    }
    return viaCanvas(str);
  }

  let base, tint, fgTop, heat = [1, 1, 1], cache = new Map();
  // Warmth only touches text: the navy background gives off almost no blue light anyway.
  function setPalette(pal, textLevel, warm = 0) {
    heat = [1, 1 - .12 * warm / 100, 1 - .42 * warm / 100];
    base = toLab(parse(pal.bg));
    tint = toLab(parse(pal.fg));
    fgTop = clamp(tint[0] + (textLevel - 50) / 50 * .1, .5, .92);
    cache = new Map();
  }

  // Keeps a colour's hue but quietens it; greys take on the palette's own tint.
  function build(L, lab, neutral, scale, max) {
    const C = Math.hypot(lab[1], lab[2]);
    const k = clamp((C - .02) / .04);
    const f = C ? Math.min(C * scale, max) / C : 0;
    return fromLab([L, neutral[1] * (1 - k) + lab[1] * f * k, neutral[2] * (1 - k) + lab[2] * f * k]);
  }

  function map(c, role) {
    const [r, g, b, a = 1] = c;
    const key = role + r + ',' + g + ',' + b + ',' + a;
    let out = cache.get(key);
    if (out) return out;
    const lab = toLab([r, g, b]), L = lab[0], C = Math.hypot(lab[1], lab[2]);
    let rgb;
    if (role === 'sh' && L < .5) {
      rgb = [0, 0, 0]; // drop shadows stay shadows
    } else if ((role === 'bg' || role === 'bd') && a > 0 && a < .3 && C < .04) {
      rgb = fromLab([fgTop, tint[1], tint[2]]); // faint hover tints and hairlines: always lighten
    } else if (role === 'fg') {
      // Darkest and lightest text both land on the soft text colour, mid greys a little lower.
      const lo = fgTop - .12;
      rgb = build(lo + (fgTop - lo) * clamp(Math.abs(L - .55) / .4), lab, tint, .8, .12).map((x, i) => x * heat[i]);
    } else if (role === 'bd' || role === 'sh') {
      rgb = build(base[0] + .06 + (L > .6 ? (1 - L) * .35 : L * .23), lab, base, .6, .09);
    } else {
      // White lands exactly on the palette background. Black dark modes are lifted up to it.
      const l = L > .6 ? base[0] + ((1 - L) / .4) ** .7 * .11 : base[0] - .06 + L * .283;
      rgb = build(Math.max(l, .12), lab, base, .6, .1);
    }
    out = [...rgb, a];
    if (cache.size > 20000) cache.clear();
    cache.set(key, out);
    return out;
  }

  const str = ([r, g, b, a = 1], alpha) => {
    const q = [r, g, b].map(x => Math.round(x * 255)).join(' ');
    return alpha !== undefined ? `rgb(${q} / ${alpha})` : a < 1 ? `rgb(${q} / ${+a.toFixed(3)})` : `rgb(${q})`;
  };

  globalThis.NavyColor = { parse, map, str, hsl, toHsl, toLab, setPalette };
})();
