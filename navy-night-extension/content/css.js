// Turns a page's stylesheet into an override sheet that holds only its colour
// declarations, remapped. Every colour declaration is repeated, changed or not, so the
// overrides win and lose against each other exactly as the originals did.
(() => {
  if (globalThis.NavyCss) return;
  const { parse, map, str, hsl, toHsl } = NavyColor;

  const ROLE = { color: 'fg', 'caret-color': 'fg', 'text-decoration-color': 'fg', 'text-emphasis-color': 'fg',
    '-webkit-text-fill-color': 'fg', '-webkit-text-stroke-color': 'fg', fill: 'fg', stroke: 'fg',
    'background-color': 'bg', 'background-image': 'gr', 'stop-color': 'bg', 'border-image-source': 'bd',
    'outline-color': 'bd', 'column-rule-color': 'bd', 'box-shadow': 'sh', 'text-shadow': 'sh', 'scrollbar-color': 'bd' };
  for (const s of ['top', 'right', 'bottom', 'left', 'block-start', 'block-end', 'inline-start', 'inline-end'])
    ROLE[`border-${s}-color`] = 'bd';

  const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen').split(' '));
  const SYSTEM = { canvas: '#fff', field: '#fff', window: '#fff', buttonface: '#eee', canvastext: '#000', fieldtext: '#000', windowtext: '#000', buttontext: '#000' };
  const COLOR_FN = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)$/;
  const KEYWORD = /^(inherit|initial|unset|revert|revert-layer|transparent|currentcolor|none)$/i;

  // Custom properties seen anywhere, used to work out what a var() holds.
  const vars = new Map();
  const missed = new Map();  // name not defined yet -> sheets that asked for it
  let owner = null, stale = new Set(), resolved = 0;
  const memo = new Map();    // converted values; stylesheets repeat themselves a lot
  const reset = () => { vars.clear(); missed.clear(); stale = new Set(); memo.clear(); };
  const takeStale = () => { const s = stale; stale = new Set(); return s; };
  const setOwner = o => { owner = o; };
  const miss = n => { if (!owner) return; const s = missed.get(n); if (s) s.add(owner); else missed.set(n, new Set([owner])); };

  function closing(s, open) {
    let d = 0;
    for (let i = open; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'") { i++; while (i < s.length && s[i] !== c) { if (s[i] === '\\') i++; i++; } }
      else if (c === '(') d++;
      else if (c === ')' && !--d) return i;
    }
    return s.length;
  }
  function split(s, seps) { // splits on separators outside brackets
    const out = []; let start = 0;
    for (let i = 0; i <= s.length; i++) {
      if (i === s.length || seps.includes(s[i])) { const t = s.slice(start, i).trim(); if (t) out.push(t); start = i + 1; }
      else if (s[i] === '(') i = closing(s, i);
    }
    return out;
  }

  function resolve(v, depth = 0) { // replaces var() by its last known page-wide value
    resolved++;
    if (depth > 8) return null;
    let i;
    while ((i = v.indexOf('var(')) >= 0) {
      const e = closing(v, i + 3), inner = v.slice(i + 4, e), c = inner.indexOf(',');
      const name = (c < 0 ? inner : inner.slice(0, c)).trim();
      let r = vars.get(name);
      if (r === undefined) { miss(name); if (c < 0) return null; r = inner.slice(c + 1); }
      r = resolve(r, depth + 1);
      if (r === null) return null;
      v = v.slice(0, i) + r + v.slice(e + 1);
    }
    return v;
  }

  // Bare channel lists such as "255 255 255" or "220 13% 18%" (Tailwind, shadcn).
  function triplet(v, role) {
    let m = /^\s*(-?[\d.]+)(?:deg)?(\s*,\s*|\s+)([\d.]+)%(?:\s*,\s*|\s+)([\d.]+)%\s*$/.exec(v);
    if (m) {
      const [h, s, l] = toHsl(map([...hsl(+m[1], m[3] / 100, m[4] / 100), 1], role));
      return [h.toFixed(1), (s * 100).toFixed(1) + '%', (l * 100).toFixed(1) + '%'].join(m[2]);
    }
    m = /^\s*(\d{1,3})(\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})\s*$/.exec(v);
    if (m && +m[1] < 256 && +m[3] < 256 && +m[4] < 256)
      return map([m[1] / 255, m[3] / 255, m[4] / 255, 1], role).slice(0, 3).map(x => Math.round(x * 255)).join(m[2]);
    return null;
  }

  const varRole = role => role === 'gr' ? 'bg' : role;
  function renameVar(inner, role, base) {
    const c = inner.indexOf(',');
    const name = (c < 0 ? inner : inner.slice(0, c)).trim();
    let fb = '';
    if (c >= 0) { const raw = inner.slice(c + 1); fb = ',' + (triplet(raw, varRole(role)) ?? transform(raw, role, base)); }
    return `var(--nn-${varRole(role)}${name.slice(1)}, var(${name}${fb}))`;
  }

  function mapped(c, role, alpha) {
    if (role === 'gr') { // gradients: never flip faint layers, they are usually fades
      const o = map([c[0], c[1], c[2], 1], 'bg');
      return str([o[0], o[1], o[2], c[3]], alpha);
    }
    return str(map(c, role), alpha);
  }

  function colorFn(name, inner, role, base) {
    const whole = `${name}(${inner})`;
    if (/^\s*from\s/.test(inner)) return `${name}(${transform(inner, role, base)})`;
    if (!inner.includes('var(')) { const c = parse(whole); return c ? mapped(c, role) : whole; }
    const slash = split(inner, '/');
    if (slash.length === 2 && !slash[0].includes('var(')) {          // rgb(255 255 255 / var(--o))
      const c = parse(`${name}(${slash[0]})`);
      if (c) return mapped(c, role, slash[1]);
    }
    const parts = split(inner, ',');
    if (parts.length === 4 && !parts.slice(0, 3).join().includes('var(')) { // rgba(0,0,0,var(--o))
      const c = parse(`${name}(${parts.slice(0, 3).join()})`);
      if (c) return mapped(c, role, parts[3]);
    }
    const t = inner.trim();
    if (t.startsWith('var(')) {                                      // hsl(var(--bg) / .5)
      const e = closing(t, 3), rest = t.slice(e + 1).trim();
      if (!rest || rest[0] === '/' || (rest[0] === ',' && split(rest, ',').length === 1))
        return `${name}(${renameVar(t.slice(4, e), role, base)} ${rest})`;
    }
    const r = resolve(whole);                                        // hsl(var(--h) var(--s) var(--l))
    const c = r && parse(r);
    return c ? mapped(c, role) : whole;
  }

  const IDENT = /-{0,2}[a-z_][\w-]*/iy, HEX = /#[0-9a-f]{3,8}(?![\w-])/iy;
  function transform(v, role, base) {
    const key = role + v;
    let r = memo.get(key);
    if (r !== undefined) return r;
    const before = resolved;
    r = convert(v, role, base);
    if (before === resolved && !v.includes('url(')) memo.set(key, r);
    return r;
  }
  function convert(v, role, base) {
    let out = '', i = 0;
    while (i < v.length) {
      const c = v[i];
      if (c === '"' || c === "'") {
        let j = i + 1; while (j < v.length && v[j] !== c) { if (v[j] === '\\') j++; j++; }
        out += v.slice(i, j + 1); i = j + 1; continue;
      }
      if (c === '#') {
        HEX.lastIndex = i; const m = HEX.exec(v);
        if (m) { const p = parse(m[0]); out += p ? mapped(p, role) : m[0]; i += m[0].length; continue; }
      }
      IDENT.lastIndex = i; const m = IDENT.exec(v);
      if (!m) { out += c; i++; continue; }
      const word = m[0], lw = word.toLowerCase(); i += word.length;
      if (v[i] === '(') {
        const e = closing(v, i), inner = v.slice(i + 1, e); i = e + 1;
        if (lw === 'url') out += `url(${absolute(inner, base)})`;
        else if (lw === 'var') out += renameVar(inner, role, base);
        else if (COLOR_FN.test(lw)) out += colorFn(lw, inner, role, base);
        else out += `${word}(${transform(inner, role, base)})`;
      } else if (NAMED.has(lw)) out += mapped(parse(lw), role);
      else if (SYSTEM[lw]) out += mapped(parse(SYSTEM[lw]), role);
      else out += word;
    }
    return out;
  }

  function absolute(inner, base) { // override sheets have no address of their own
    const u = inner.trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
    if (/^(data:|blob:|#|[a-z][\w+.-]*:)/i.test(u)) return inner;
    try { return JSON.stringify(new URL(u, base).href); } catch { return inner; }
  }

  const isImage = t => /gradient\(|^url\(|image-set\(|^cross-fade\(/i.test(t);
  function isColor(t) {
    const l = t.toLowerCase();
    return l[0] === '#' || NAMED.has(l) || l in SYSTEM || l === 'transparent' || l === 'currentcolor'
      || /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/.test(l);
  }
  function pickColor(tokens) {
    for (const t of tokens) if (isColor(t)) return t;
    let guess = null;
    for (const t of tokens) if (t.startsWith('var(')) {
      const r = resolve(t);
      if (r === null) { guess = t; continue; }
      if (isColor(r.trim())) return t;
      const inside = split(r, ' ').find(isColor);
      if (inside) return inside;
    }
    return guess;
  }

  // "border: 1px solid var(--c); border-left: 0" reads back as nothing at all in Chrome.
  // annotate() keeps a copy of such values in the source text, under a name we can read.
  let lost = 0;
  const takeLost = () => { const n = lost; lost = 0; return n; };
  const annotate = text => text.replace(
    /(^|[;{\s])(background|border(?:-(?:top|right|bottom|left|color|block|inline)(?:-(?:start|end))?)?|outline)\s*:\s*([^;{}]*var\([^;{}]*)/g,
    '$1--nn-raw-$2:$3;$2:$3');

  // Shorthands holding var() read back empty from their longhands; dig the colour out.
  function pending(style, prop) {
    const v = pendingValue(style, prop);
    if (v === null) lost++;
    return v;
  }
  function pendingValue(style, prop) {
    const get = p => style.getPropertyValue(p) || style.getPropertyValue('--nn-raw-' + p);
    if (prop === 'background-color' || prop === 'background-image') {
      const v = get('background'); if (!v) return null;
      if (KEYWORD.test(v)) return v;
      const imgs = [], rest = [];
      for (const t of split(v, ' ,/\n\t')) {
        const r = t.startsWith('var(') ? resolve(t) : null;
        (isImage(t) || (r && isImage(r.trim())) ? imgs : rest).push(t);
      }
      return prop === 'background-image' ? imgs.join(', ') || 'none' : pickColor(rest) || 'transparent';
    }
    let names;
    const b = /^border-(.+)-color$/.exec(prop);
    if (b) {
      const axis = b[1].split('-')[0];
      names = [`border-${b[1]}`, `border-${axis}-color`, `border-${axis}`, 'border-color', 'border'];
    } else names = [prop.replace(/-color$/, '')];
    for (const n of names) {
      if (n === prop) continue;
      const v = get(n); if (!v) continue;
      if (KEYWORD.test(v)) return v;
      const t = split(v, ' \n\t');
      if (n === 'border-color' && t.length > 1) {
        const k = { top: 0, right: 1, bottom: 2, left: 3 }[b[1]] ?? 0;
        return t[k] ?? t[k - 2] ?? t[0];
      }
      return pickColor(t);
    }
    return null;
  }

  const COLORISH = /color|background|border|shadow|fill|stroke|outline|decoration|column-rule|mask|--/;
  function declarations(style, base, { global = false, force = false } = {}) {
    if (!COLORISH.test(style.cssText)) return '';
    let out = '';
    // Gradient-filled lettering becomes plain readable text.
    if (/^text$/.test(style.getPropertyValue('background-clip') || style.getPropertyValue('-webkit-background-clip')))
      out += `-webkit-text-fill-color:${mapped([0, 0, 0, 1], 'fg')}!important;`;
    // An icon cut out with a mask is painted by its background, so treat that as text.
    const mask = style.getPropertyValue('mask-image') || style.getPropertyValue('-webkit-mask-image') || style.getPropertyValue('mask') || style.getPropertyValue('-webkit-mask');
    const icon = /url\(|var\(/.test(mask);
    if (/url\(/.test(mask) && !style.getPropertyValue('background-color') && !style.getPropertyValue('background'))
      out += `background-color:${mapped([0, 0, 0, 1], 'fg')}!important;`;
    for (let i = 0; i < style.length; i++) {
      const p = style[i];
      if (p[0] === '-' && p[1] === '-') {
        if (p.startsWith('--nn-')) continue;
        const v = style.getPropertyValue(p), t = v.trim();
        if (global || !vars.has(p)) { vars.set(p, v); const m = missed.get(p); if (m) { missed.delete(p); for (const o of m) stale.add(o); } }
        const imp = force || style.getPropertyPriority(p) ? '!important' : '';
        const keyword = !t || KEYWORD.test(t);
        for (const role of ['bg', 'fg', 'bd', 'sh']) {
          const nv = keyword ? t || ' ' : triplet(v, role) ?? transform(v, role, base);
          if (!keyword && nv === v && !t.includes('url(')) break; // holds no colour
          out += `--nn-${role}${p.slice(1)}:${nv}${imp};`;
        }
        continue;
      }
      const role = icon && p === 'background-color' ? 'fg' : ROLE[p]; if (!role) continue;
      const v = style.getPropertyValue(p) || pending(style, p); if (!v) continue;
      const nv = p === 'color' && v === 'initial' ? mapped([0, 0, 0, 1], 'fg') : transform(v, role, base);
      out += `${p}:${nv}${force || style.getPropertyPriority(p) ? '!important' : ''};`;
    }
    return out;
  }

  // ctx: { base, external(url) -> CSSStyleSheet | null }
  function ruleText(rule, ctx) {
    switch (rule.constructor.name) {
      case 'CSSStyleRule': {
        const sel = rule.selectorText;
        const d = declarations(rule.style, ctx.base, { global: /:root|\bhtml\b|:host|^body$/.test(sel) });
        const kids = rule.cssRules && rule.cssRules.length ? rulesText(rule.cssRules, ctx) : '';
        return d || kids ? `${sel}{${d}${kids}}` : '';
      }
      case 'CSSNestedDeclarations': return declarations(rule.style, ctx.base);
      case 'CSSMediaRule': {
        if (/^\s*print\s*$/.test(rule.conditionText)) return '';
        const t = rulesText(rule.cssRules, ctx); return t && `@media ${rule.conditionText}{${t}}`;
      }
      case 'CSSSupportsRule': { const t = rulesText(rule.cssRules, ctx); return t && `@supports ${rule.conditionText}{${t}}`; }
      case 'CSSLayerBlockRule': { const t = rulesText(rule.cssRules, ctx); return t && `@layer ${rule.name}{${t}}`; }
      case 'CSSKeyframesRule': {
        let any = false, t = '';
        for (const f of rule.cssRules) {
          const d = declarations(f.style, ctx.base); if (d) any = true;
          t += `${f.keyText}{${f.style.cssText}${d}}`;
        }
        return any ? `@keyframes ${rule.name}{${t}}` : '';
      }
      case 'CSSPropertyRule':
        return rule.inherits ? '' : ['bg', 'fg', 'bd', 'sh'].map(r =>
          `@property --nn-${r}${rule.name.slice(1)}{syntax:"*";inherits:false}`).join('');
      case 'CSSImportRule': {
        let sheet = null, t = '';
        try { if (rule.styleSheet && rule.styleSheet.cssRules) sheet = rule.styleSheet; } catch {}
        const href = (rule.styleSheet && rule.styleSheet.href) || new URL(rule.href, ctx.base).href;
        if (!sheet) sheet = ctx.external(href);
        if (sheet) t = rulesText(sheet.cssRules, { ...ctx, base: href });
        if (t && rule.layerName) t = `@layer ${rule.layerName}{${t}}`;
        const media = rule.media.mediaText;
        return t && media ? `@media ${media}{${t}}` : t;
      }
      default: { // @container, @scope, @starting-style ...
        if (!rule.cssRules) return '';
        const t = rulesText(rule.cssRules, ctx); if (!t) return '';
        const css = rule.cssText; return `${css.slice(0, css.indexOf('{'))}{${t}}`;
      }
    }
  }
  function rulesText(rules, ctx) {
    let t = '';
    for (const r of rules) { try { t += ruleText(r, ctx); } catch {} }
    return t;
  }

  globalThis.NavyCss = { ruleText, declarations, transform, reset, takeStale, setOwner, annotate, takeLost };
})();
