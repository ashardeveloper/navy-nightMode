importScripts('shared/config.js');
const { withDefaults, siteMode, hostOf } = NavyConfig;

const load = async () => withDefaults((await chrome.storage.local.get('settings')).settings);
const save = settings => chrome.storage.local.set({ settings });

// Pages cannot read stylesheets hosted on another domain, so the worker fetches them.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'image') { image(msg.url).then(reply, () => reply(null)); return true; }
  if (msg.type !== 'css') return;
  fetch(msg.url, { credentials: 'omit', cache: 'force-cache' })
    .then(r => r.ok && /text\/css/i.test(r.headers.get('content-type') || '') ? r.text() : null)
    .then(reply, () => reply(null));
  return true;
});

// Same for pictures, which the page engine samples to spot white or black ones.
async function image(url) {
  if (!/^https?:/.test(url)) return null;
  const r = await fetch(url, { credentials: 'omit', cache: 'force-cache' });
  const blob = await r.blob();
  if (!r.ok || !blob.type.startsWith('image/') || blob.size > 3e6) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${blob.type};base64,${btoa(s)}`;
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  const s = await load();
  if (command === 'toggle-all') s.enabled = !s.enabled;
  if (command === 'toggle-site') {
    const host = tab && tab.url && hostOf(tab.url);
    if (!host) return;
    if (siteMode(s, host) !== 'off') s.sites[host] = 'off'; else delete s.sites[host];
  }
  await save(s);
});

const badge = async () => {
  const { enabled } = await load();
  chrome.action.setBadgeBackgroundColor({ color: '#5c6370' });
  chrome.action.setBadgeText({ text: enabled ? '' : 'off' });
};
chrome.storage.onChanged.addListener(badge);
chrome.runtime.onStartup.addListener(badge);

// Tabs that were already open get the theme straight after installing.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  badge();
  if (reason !== 'install') return;
  const files = chrome.runtime.getManifest().content_scripts[0].js;
  for (const tab of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }))
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files }).catch(() => {});
});
