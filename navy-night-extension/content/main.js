// Runs in every page and frame. Keeps a set of override sheets in step with the page.
// Overrides live in adoptedStyleSheets, so no elements are added to the page.
(() => {
  if (globalThis.NavyRunning) return;
  globalThis.NavyRunning = true;
  const { PALETTES, withDefaults, siteMode, comfort, hostOf } = NavyConfig;
  const Css = NavyCss, Color = NavyColor;

  const isTop = window === window.top;
  const isPdf = document.contentType === 'application/pdf';
  const topHost = (() => {
    const a = location.ancestorOrigins;
    const url = !isTop && a && a.length ? a[a.length - 1] : location.href;
    return url === 'null' || url === 'file://' ? 'local files' : hostOf(url);
  })();

  let settings = withDefaults(null), mode = null, started = performance.now();
  const mkSheet = (text = '') => { const s = new CSSStyleSheet({ media: 'screen' }); s.replaceSync(text); return s; };

  const baseSheet = mkSheet(), defaultsSheet = mkSheet(), veilSheet = mkSheet(), comfortSheet = mkSheet();
  const inlineSheet = mkSheet(), attrSheet = mkSheet();
  const fixed = new Set([baseSheet, defaultsSheet, veilSheet, comfortSheet, inlineSheet, attrSheet]);
  const ours = new WeakSet(fixed);

  // ---------- sheets that do not depend on the page ----------

  // VS Code in the browser (SAP Business Application Studio, vscode.dev, Monaco) paints its
  // terminal and minimap on canvases, which have no CSS colours. Its theme class says whether
  // they are light. "lighten" then swaps the black that is left for the navy behind them.
  function editorCss(p) {
    const light = ':is(.monaco-workbench,.monaco-editor):not(.vs-dark,.hc-black,:is(.vs-dark,.hc-black) *)';
    const dark = ':is(.monaco-workbench,.monaco-editor):is(.vs-dark,.hc-black)';
    const canvas = ':is(.xterm-screen canvas,.minimap canvas,canvas.xterm-decoration-overview-ruler,canvas.decorationsOverviewRuler)';
    return `${light} ${canvas}{filter:invert(1) hue-rotate(180deg) brightness(1.7) brightness(.7)!important;mix-blend-mode:lighten!important}
      ${dark} ${canvas}{filter:brightness(.75)!important;mix-blend-mode:lighten!important}
      .monaco-workbench .xterm-screen,:is(.monaco-workbench,.monaco-editor) .minimap{background-color:${p.bg}!important}`;
  }

  function writeBase() {
    const p = PALETTES[settings.palette] || PALETTES.vscode;
    const { warm } = comfort(settings);
    Color.setPalette(p, settings.text, warm);
    const c = (hex, role) => Color.str(Color.map(Color.parse(hex), role));
    const fg = c('#000', 'fg'), bd = c('#ccc', 'bd'), field = c('#f4f4f4', 'bg');
    baseSheet.replaceSync(`
      :root{color-scheme:dark!important}
      :where(html){color:${fg};scrollbar-color:${c('#999', 'bd')} transparent;${isTop ? `background-color:${p.bg}` : ''}}
      :where(img){filter:brightness(${settings.images / 100})${warm ? ` sepia(${(warm / 250).toFixed(2)})` : ''}}
      :where([data-navy-img=white]){filter:brightness(${(settings.images / 100 * .7).toFixed(2)})}
      img[data-navy-img=ink]{filter:invert(1) hue-rotate(180deg) brightness(.75)}
      ${editorCss(p)}
      ::selection{background-color:${c('#5a9bef', 'bg')};color:${fg}}`);
    // Stand-ins for the browser's own defaults. Left out on sites built with CSS layers, where
    // even the weakest unlayered rule would beat the site's styles.
    defaultsSheet.replaceSync(`
      :where(a:any-link){color:${p.link}}
      :where(input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=image]),textarea,select,button){background-color:${field};color:${fg};border-color:${bd}}
      :where(dialog,[popover]){background-color:${field};color:${fg}}
      :where(svg:not([fill])){fill:${fg}}
      :where(mark){background-color:${c('#ff0', 'bg')};color:${fg}}
      :where(iframe,table,td,th,hr,fieldset){border-color:${bd}}`);
    // Shown only until the page's own styles have been converted, so nothing flashes white.
    veilSheet.replaceSync(`
      ${isTop ? `html{background-color:${p.bg}!important}` : ''}
      :not(html,img,video,canvas,svg,svg *,iframe,embed,object){background-color:${isTop ? p.bg : 'transparent'}!important;color:${fg}!important;border-color:${bd}!important}`);
  }

  let comfortKey = '';
  function writeComfort() {
    if (!isTop || !mode) return;
    const { dim, warm } = comfort(settings), k = 1 - dim / 100;
    const key = [mode, dim, warm, settings.palette, settings.text, pageBg].join();
    if (key === comfortKey) return;
    comfortKey = key;
    if (mode === 'filter') return comfortSheet.replaceSync(filterCss(k, warm));
    comfortSheet.replaceSync(k === 1 ? '' : cover(`background:rgb(0 0 0 / ${(1 - k).toFixed(3)})!important`));
  }
  // A sheet of glass over the whole window that clicks pass through.
  const cover = (look, top = 0) => `html::after{content:""!important;display:block!important;position:fixed!important;inset:${top}px 0 0 0!important;
    width:auto!important;height:auto!important;margin:0!important;border:0!important;opacity:1!important;transform:none!important;
    z-index:2147483647!important;pointer-events:none!important;${look}}`;

  // ---------- filter mode, for canvas based pages and PDFs ----------

  let pageBg = ''; // set when the page is already dark
  function darkBackground() {
    if (isPdf) return '';
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const c = Color.parse(getComputedStyle(el).backgroundColor);
      if (c && c[3] > .5) return Color.toLab(c)[0] < .5 ? Color.str(c) : '';
    }
    return '';
  }
  // A backdrop filter, because it also reaches into cross-origin frames and Chrome's PDF
  // viewer, where an SVG filter is not allowed. Light pages are flipped keeping their hues,
  // then a tinted layer squeezes black..white into background..text.
  function filterCss(k, warm) {
    const p = PALETTES[settings.palette] || PALETTES.vscode;
    const bg = Color.parse(p.bg).slice(0, 3), fg = Color.parse(p.fg);
    const span = bg.reduce((s, x, i) => s + fg[i] - x, 0) / 3 + (settings.text - 50) / 500;
    const tint = bg.map(x => Math.round(x * k / (1 - span) * 255)).join(' ');
    const f = [pageBg ? '' : 'invert(1) hue-rotate(180deg)', warm ? `sepia(${(warm / 250).toFixed(2)})` : '', `brightness(${k})`].join(' ');
    const media = pageBg ? '' : 'img,video,[style*="background-image: url"]{filter:invert(1) hue-rotate(180deg)!important}';
    // The PDF viewer's own 56px toolbar is already dark.
    return cover(`background:rgb(${tint} / ${(1 - span).toFixed(3)})!important;backdrop-filter:${f}!important`, isPdf ? 56 : 0) + media;
  }

  // ---------- smart mode ----------

  const entries = new Map();   // page sheet -> { out, texts, rules, deps, key }
  const roots = new Map();     // Document or ShadowRoot -> MutationObserver
  const external = new Map();  // url -> { sheet, state }
  const waitingHosts = new Set(); // custom elements that may still grow a shadow root
  let timer = 0, poll = 0;

  // The background worker sleeps when idle and can miss a message while waking up.
  async function ask(msg) {
    for (let i = 0; ; i++) {
      try { return await chrome.runtime.sendMessage(msg); }
      catch (e) { if (i === 4) throw e; await new Promise(r => setTimeout(r, 150 * 2 ** i)); }
    }
  }

  function fetchCss(url, dep) {
    const known = external.get(url);
    if (known) return known.sheet;
    const rec = { sheet: null, state: 'loading' };
    external.set(url, rec);
    if (!/^https?:/.test(url)) { rec.state = 'failed'; return null; }
    ask({ type: 'css', url }).then(text => {
      if (text) {
        // Constructed sheets ignore @import, so pull those in one level at a time.
        rec.imports = [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?/g)]
          .map(x => { try { return new URL(x[1], url).href; } catch { return null; } }).filter(Boolean);
        rec.sheet = new CSSStyleSheet(); rec.sheet.replaceSync(Css.annotate(text)); rec.state = 'ready';
      } else rec.state = 'failed';
    }).catch(() => { rec.state = 'failed'; }).finally(() => {
      for (const e of entries.values()) {
        if (e.deps.has(url)) { e.rules = []; e.key = ''; }
        else if (e.rawUrl === url && rec.sheet) forget(e, e.lost);
      }
      scan();
    });
    return null;
  }

  function forget(e, rules) { // convert just these rules again on the next scan
    e.key = '';
    for (const r of rules) { const i = e.rules.indexOf(r); if (i >= 0) e.texts[i] = undefined; }
  }

  function sheetRules(sheet, deps) {
    try { const r = sheet.cssRules; if (r) return { lists: [r], base: sheet.href || document.baseURI }; } catch {}
    if (!sheet.href) return null;
    const lists = [], seen = new Set();
    const add = url => {
      if (seen.has(url)) return; seen.add(url); deps.add(url);
      const s = fetchCss(url), rec = external.get(url);
      if (rec.imports) rec.imports.forEach(add);
      if (s) lists.push(s.cssRules);
    };
    add(sheet.href);
    return lists.length ? { lists, base: sheet.href } : null;
  }

  function convert(sheet) {
    let e = entries.get(sheet);
    if (!e) entries.set(sheet, e = { out: new CSSStyleSheet({ media: 'screen' }), rules: [], texts: [], deps: new Set(), lost: new Set(), key: '' }), ours.add(e.out);
    const src = sheetRules(sheet, e.deps);
    if (!src) return e.out;
    const media = sheet.media ? sheet.media.mediaText : '';
    const ctx = { base: src.base, external: url => { e.deps.add(url); return fetchCss(url); } };
    const all = src.lists.length === 1 ? src.lists[0] : src.lists.flatMap(l => [...l]), n = all.length;
    const key = 'k' + media;
    // Same length and same rules at both ends and the middle: nothing was added or swapped.
    if (e.key === key && e.rules.length === n &&
      (!n || (all[0] === e.rules[0] && all[n - 1] === e.rules[n - 1] && all[n >> 1] === e.rules[n >> 1]))) return e.out;

    // Reuse converted text for rules already seen; CSS-in-JS libraries add them one by one.
    const old = new Map(e.rules.map((r, i) => [r, e.texts[i]]));
    const rules = [...all];
    const one = (r, i) => {
      const twin = e.lost.has(r) && e.raw && e.raw.cssRules.length === n && e.raw.cssRules[i];
      Css.setOwner({ e, r }); Css.takeLost();
      let text = '';
      try { text = Css.ruleText(twin || r, ctx); } catch {}
      if (Css.takeLost() && !twin) e.lost.add(r);
      return text;
    };
    e.texts = rules.map((r, i) => old.get(r) ?? one(r, i));
    if (e.lost.size && !e.raw) { // go back to the source text for values Chrome will not report
      const node = sheet.ownerNode;
      if (node && node.localName === 'style') { e.raw = new CSSStyleSheet(); e.raw.replaceSync(Css.annotate(node.textContent)); }
      else if (sheet.href) { e.rawUrl = sheet.href; e.raw = fetchCss(sheet.href); }
      if (e.raw) rules.forEach((r, i) => { if (e.lost.has(r)) e.texts[i] = one(r, i); });
    }
    Css.setOwner(null);
    e.layered = rules.some(r => /^CSSLayer/.test(r.constructor.name) || r.layerName != null);
    e.rules = rules; e.key = key;
    const body = e.texts.join('\n');
    e.out.replaceSync(media ? `@media ${media}{${body}}` : body);
    return e.out;
  }

  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  function scan() {
    clearTimeout(timer); timer = 0;
    if (mode !== 'smart') return;
    for (const h of waitingHosts) {
      if (!h.isConnected) waitingHosts.delete(h);
      else { const r = shadowOf(h); if (r) { waitingHosts.delete(h); addRoot(r); } }
    }
    if (document.readyState === 'loading' && veilNeeded()) {
      // Sheets are still arriving. Converting them once, together, is far quicker.
      const want = [baseSheet, ...document.adoptedStyleSheets.filter(s => !ours.has(s)), comfortSheet, veilSheet];
      if (!same(document.adoptedStyleSheets, want)) document.adoptedStyleSheets = want;
      for (const s of document.styleSheets) { try { s.cssRules; } catch { if (s.href) fetchCss(s.href); } }
      return;
    }
    const build = () => {
      const live = new Set(), plan = [];
      for (const root of roots.keys()) {
        if (root !== document && !root.host.isConnected) { roots.get(root).disconnect(); roots.delete(root); continue; }
        const mine = root.adoptedStyleSheets.filter(s => !ours.has(s));
        const list = [];
        for (const s of [...root.styleSheets, ...mine]) if (!s.disabled) { live.add(s); list.push(convert(s)); }
        plan.push([root, mine, list]);
      }
      for (const s of entries.keys()) if (!live.has(s)) entries.delete(s);
      return plan;
    };
    let plan = build();
    const stale = Css.takeStale();
    if (stale.size) { // a variable these sheets needed has only now been defined
      for (const { e, r } of stale) forget(e, [r]);
      plan = build(); Css.takeStale();
    }
    const layered = [...entries.values()].some(e => e.layered);
    const veil = veilNeeded(); // asked last: converting is what starts the slow downloads
    for (const [root, mine, list] of plan) {
      const doc = root === document;
      const want = [baseSheet, ...(layered ? [] : [defaultsSheet]), attrSheet, ...mine, ...list, inlineSheet, ...(doc ? [comfortSheet] : []), ...(doc && veil ? [veilSheet] : [])];
      if (!same(root.adoptedStyleSheets, want)) root.adoptedStyleSheets = want;
    }
  }
  const later = (ms = 120) => { if (!timer) timer = setTimeout(scan, ms); };

  let unveiled = false;
  function veilNeeded() {
    if (unveiled) return false;
    const age = performance.now() - started;
    const busy = document.readyState === 'loading' || [...external.values()].some(r => r.state === 'loading');
    if (busy && age < 4000) { setTimeout(later, 100, 0); return true; }
    unveiled = true; return false;
  }

  // Inline styles and old-style colour attributes: one shared rule per distinct result.
  const inlineRules = new Map();
  const COLORISH = /color|background|border|shadow|fill|stroke|outline|--/i;
  const ATTRS = '[style],[bgcolor],[fill],[stroke],font[color],body[text]';
  function attrDecls(el) {
    let d = '';
    const get = n => { const v = el.getAttribute(n); return v && !/^(none|inherit|currentcolor|transparent|url|var)/i.test(v.trim()) ? Color.parse(v) || Color.parse('#' + v) : null; };
    const out = (p, c, role) => { if (c) d += `${p}:${Color.str(Color.map(c, role))};`; };
    out('background-color', get('bgcolor'), 'bg');
    if (el.localName === 'font') out('color', get('color'), 'fg');
    if (el.localName === 'body') out('color', get('text'), 'fg');
    if (el instanceof SVGElement) for (const p of ['fill', 'stroke']) {
      const c = get(p); if (!c) continue;
      const [L, a, b] = Color.toLab(c);
      if (Math.hypot(a, b) > .06) continue; // coloured artwork and logos stay as drawn
      if (p === 'fill' && L > .85 && el.localName === 'rect') out(p, c, 'bg');
      else if (L < .5 || L > .85) out(p, c, 'fg');
    }
    return d;
  }
  function doElement(el) {
    if (!el.getAttribute) return;
    let hard = '', soft = '';
    const st = el.getAttribute('style');
    if (st && COLORISH.test(st)) hard = Css.declarations(el.style, document.baseURI, { force: true, global: el === document.documentElement || el === document.body });
    if (el.hasAttribute('bgcolor') || el.hasAttribute('fill') || el.hasAttribute('stroke') || el.localName === 'font' || el.localName === 'body') soft = attrDecls(el);
    if (!hard && !soft) { if (el.hasAttribute('data-navy')) el.removeAttribute('data-navy'); return; }
    const key = hard + '|' + soft;
    let id = inlineRules.get(key);
    if (!id) {
      if (inlineRules.size > 5000) { // pages that animate inline colours
        inlineRules.clear(); inlineSheet.replaceSync(''); attrSheet.replaceSync('');
        setTimeout(() => { for (const r of roots.keys()) doTree(r); });
      }
      id = (++doElement.n).toString(36);
      inlineRules.set(key, id);
      try {
        if (hard) inlineSheet.insertRule(`[data-navy="${id}"]{${hard}}`, inlineSheet.cssRules.length);
        if (soft) attrSheet.insertRule(`:where([data-navy="${id}"]){${soft}}`, attrSheet.cssRules.length);
      } catch {}
    }
    if (el.getAttribute('data-navy') !== id) el.setAttribute('data-navy', id);
  }
  doElement.n = 0;

  function shadowOf(el) {
    try { return el.shadowRoot || (el.localName.includes('-') && chrome.dom.openOrClosedShadowRoot(el)) || null; } catch { return null; }
  }
  function doTree(node) {
    if (node.nodeType === 1 && node.matches(ATTRS)) doElement(node);
    if (!node.querySelectorAll) return;
    for (const el of node.querySelectorAll(ATTRS)) doElement(el);
    const each = el => {
      if (el.localName === 'img' && el.complete) inspectLater(el);
      const r = shadowOf(el);
      if (r) addRoot(r); else if (el.localName.includes('-')) waitingHosts.add(el);
    };
    if (node.nodeType === 1) each(node);
    for (const el of node.getElementsByTagName ? node.getElementsByTagName('*') : node.querySelectorAll('*')) each(el);
  }

  // Pictures: dark line art on transparency would vanish on navy, and mostly white
  // pictures glare. A 24 pixel thumbnail is enough to spot both.
  const looks = new Map();
  let queue = Promise.resolve();
  function judge(source) {
    const n = 24, c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
    c.drawImage(source, 0, 0, n, n);
    const d = c.getImageData(0, 0, n, n).data; // throws for other domains
    let clear = 0, dark = 0, white = 0, solid = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) { clear++; continue; }
      solid++;
      const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
      if (hi < 110 && hi - lo < 50) dark++;
      if (lo > 225) white++;
    }
    if (solid && clear > n * n * .1 && dark / solid > .6) return 'ink';
    return white > n * n * .5 ? 'white' : 'ok';
  }
  async function inspect(img) {
    const src = img.currentSrc || img.src;
    if (!src || !img.naturalWidth && !/svg/.test(src)) return;
    if (!looks.has(src)) {
      if (looks.size > 3000) looks.clear();
      let look = 'ok';
      try { look = judge(img); } catch {
        try {
          const data = await ask({ type: 'image', url: src });
          if (data) { const copy = new Image(); copy.src = data; await copy.decode(); look = judge(copy); }
        } catch {}
      }
      looks.set(src, look);
    }
    const look = looks.get(src);
    if (mode !== 'smart') return;
    if (look === 'ok') img.removeAttribute('data-navy-img'); else img.setAttribute('data-navy-img', look);
  }
  const inspectLater = img => { queue = queue.then(() => inspect(img)).catch(() => {}); };

  const isStyle = n => n.localName === 'style' || n.localName === 'link' ||
    (n.nodeType === 3 && n.parentNode && n.parentNode.localName === 'style');
  function onMutations(list) {
    let now = false;
    const before = roots.size;
    for (const m of list) {
      if (m.type === 'attributes') {
        if (m.target.localName === 'link' || m.target.localName === 'style') now = true; else doElement(m.target);
      } else if (m.type === 'characterData') { if (isStyle(m.target)) now = true; }
      else {
        for (const n of m.addedNodes) {
          if (isStyle(n)) now = true;
          else if (n.nodeType === 1) { doTree(n); if (!now && n.querySelector('style,link')) now = true; }
        }
        for (const n of m.removedNodes) if (isStyle(n)) now = true;
      }
    }
    if (now || roots.size !== before) scan(); else later();
  }
  function addRoot(root) {
    if (roots.has(root)) return;
    const mo = new MutationObserver(onMutations);
    mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['style', 'bgcolor', 'fill', 'stroke', 'color', 'media', 'disabled', 'href', 'rel'] });
    roots.set(root, mo);
    doTree(root);
  }

  const onLoad = e => { if (e.target.localName === 'img') inspectLater(e.target); if (e.target.localName === 'link' || e.target === document) scan(); };

  // ---------- on and off ----------

  function stop() {
    clearTimeout(timer); timer = 0; clearInterval(poll);
    document.removeEventListener('load', onLoad, true);
    document.removeEventListener('readystatechange', scan);
    for (const [root, mo] of roots) {
      mo.disconnect();
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => !ours.has(s));
    }
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => !ours.has(s));
    roots.clear(); entries.clear(); inlineRules.clear(); waitingHosts.clear(); Css.reset();
    inlineSheet.replaceSync(''); attrSheet.replaceSync('');
    comfortKey = ''; mode = null;
  }

  function start(next) {
    mode = next;
    writeBase();
    if (mode === 'filter') {
      const go = () => {
        if (mode !== 'filter') return;
        const mine = document.adoptedStyleSheets.filter(s => s !== comfortSheet);
        document.adoptedStyleSheets = mine;
        pageBg = darkBackground();
        writeComfort();
        document.adoptedStyleSheets = [...mine, comfortSheet];
      };
      go();
      if (document.readyState !== 'complete') window.addEventListener('load', go, { once: true });
      return;
    }
    writeComfort();
    addRoot(document);
    scan();
    document.addEventListener('load', onLoad, true);
    document.addEventListener('readystatechange', scan);
    poll = setInterval(() => { if (!document.hidden) scan(); }, 1500); // rules added from script leave no trace
  }

  function wanted() {
    if (!settings.enabled) return null;
    const m = isPdf ? (siteMode(settings, topHost) === 'off' ? 'off' : 'filter') : siteMode(settings, topHost);
    if (m === 'off') return null;
    if (m === 'filter') return isTop ? 'filter' : null; // the top page's filter covers its frames
    return 'smart';
  }

  let lastLook = '';
  function apply(raw) {
    settings = withDefaults(raw);
    const next = wanted(), look = [settings.palette, settings.text, comfort(settings).warm, settings.images].join();
    if (next === mode && look === lastLook) return writeComfort();
    const paletteOnly = next === mode && next === 'smart' && look.split(',').slice(0, 3).join() === lastLook.split(',').slice(0, 3).join();
    lastLook = look;
    if (paletteOnly) return writeBase(); // only the image slider moved
    if (mode) stop();
    if (next) start(next);
  }

  // Cover the page before its first paint, then adjust once the saved settings arrive.
  if (isTop && !isPdf) { writeBase(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, baseSheet, veilSheet]; }
  chrome.storage.local.get('settings').then(({ settings: s }) => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== baseSheet && x !== veilSheet);
    apply(s);
  });
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) apply(c.settings.newValue); });
  setInterval(() => apply(settings), 30000); // evening starts and ends by itself
})();
