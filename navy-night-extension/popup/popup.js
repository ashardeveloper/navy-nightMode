const { PALETTES, withDefaults, siteMode, hostOf } = NavyConfig;
const $ = id => document.getElementById(id);
const HINTS = {
  smart: 'Recolours each part of the page. Best for most sites.',
  filter: 'Tints the whole page. Try it if Smart looks wrong.',
  off: 'This site keeps its own colours.',
};
let s, host = '';

for (const [id, p] of Object.entries(PALETTES)) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="radio" name="palette" value="${id}"><b style="background:${p.bg}"><i style="background:${p.link};width:55%"></i><i style="background:${p.fg}"></i><i style="background:${p.fg};width:75%"></i></b><span>${p.name}</span>`;
  $('palettes').append(l);
}

const RANGES = { text: ['text'], images: ['images'], dim: ['dim'], warm: ['warm'], edim: ['evening', 'dim'], ewarm: ['evening', 'warm'] };

function show() {
  $('enabled').checked = s.enabled;
  $('main').classList.toggle('off', !s.enabled);
  $('main').inert = !s.enabled;
  const mode = host ? siteMode(s, host) : null;
  $('host').textContent = host || 'Chrome does not allow changes on this page';
  for (const r of document.getElementsByName('mode')) { r.checked = r.value === mode; r.disabled = !host; }
  $('hint').textContent = HINTS[mode] || 'Open a normal website to change its settings.';
  for (const r of document.getElementsByName('palette')) r.checked = r.value === s.palette;
  for (const [id, path] of Object.entries(RANGES)) {
    const v = path.reduce((o, k) => o[k], s);
    $(id).value = v; $(id).nextElementSibling.textContent = v + '%';
  }
  $('eveningOn').checked = s.evening.on;
  $('evening').hidden = !s.evening.on;
  $('from').value = s.evening.from; $('to').value = s.evening.to;
}

let saving = 0;
function change(fn) {
  fn(); show();
  clearTimeout(saving);
  saving = setTimeout(() => chrome.storage.local.set({ settings: s }), 60);
}

(async () => {
  s = withDefaults((await chrome.storage.local.get('settings')).settings);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const blocked = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/;
  if (tab && /^(https?|file):/.test(tab.url || '') && !blocked.test(tab.url)) host = hostOf(tab.url);
  const c = await chrome.commands.getAll();
  const key = n => (c.find(x => x.name === n) || {}).shortcut;
  $('keys').textContent = [key('toggle-all') && `${key('toggle-all')} on/off`, key('toggle-site') && `${key('toggle-site')} this site`].filter(Boolean).join('  ·  ');
  show();

  $('enabled').onchange = e => change(() => { s.enabled = e.target.checked; });
  $('mode').onchange = e => change(() => { s.sites[host] = e.target.value; });
  $('palettes').onchange = e => change(() => { s.palette = e.target.value; });
  for (const [id, path] of Object.entries(RANGES))
    $(id).oninput = e => change(() => { const o = path.length > 1 ? s[path[0]] : s; o[path.at(-1)] = +e.target.value; });
  $('eveningOn').onchange = e => change(() => { s.evening.on = e.target.checked; });
  for (const id of ['from', 'to']) $(id).onchange = e => { if (e.target.value) change(() => { s.evening[id] = e.target.value; }); };
  $('reset').onclick = () => change(() => { s = { ...withDefaults(null), sites: s.sites }; });
})();
