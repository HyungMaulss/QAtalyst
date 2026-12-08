// Penghubung antara web QAtalyst (lewat externally_connectable, hanya domain yang terdaftar) dan tab yang direkam.
// Satu web app dan satu tab rekaman pada satu waktu.
// shortcut: status disimpan di memori; bila service worker dihentikan Chrome, web app menyambung ulang dan tab dibuka lagi lewat Buka.
let port = null;
let tabId = null;
let mode = 'off';

const toApp = (m) => port?.postMessage(m);
const toTab = (m) => { if (tabId != null) chrome.tabs.sendMessage(tabId, { qat: true, ...m }).catch(() => {}); };
const originOf = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch { return null; } };

// Content script terdaftar hanya untuk domain yang sudah diizinkan pengguna (NFR-02).
async function sync() {
  const { origins = [] } = await chrome.permissions.getAll();
  const matches = origins.filter((o) => /^https?:\/\//.test(o));
  await chrome.scripting.unregisterContentScripts({ ids: ['qat'] }).catch(() => {});
  if (matches.length) await chrome.scripting.registerContentScripts([{ id: 'qat', matches, js: ['content.js'], runAt: 'document_idle' }]);
}
chrome.runtime.onInstalled.addListener(sync);
chrome.permissions.onAdded.addListener(sync);
chrome.permissions.onRemoved.addListener(sync);

chrome.runtime.onConnectExternal.addListener((p) => {
  if (port) port.disconnect();
  port = p;
  p.onDisconnect.addListener(() => {
    if (port !== p) return;
    port = null; mode = 'off';
    toTab({ type: 'mode', mode: 'off' });
  });
  p.onMessage.addListener(async (m) => {
    if (m?.type === 'hello') toApp({ type: 'hello', version: chrome.runtime.getManifest().version });
    else if (m?.type === 'open') {
      const origin = originOf(m.url);
      if (!origin) { toApp({ type: 'error', text: 'Alamat harus diawali http:// atau https://.' }); return; }
      const ok = await chrome.permissions.contains({ origins: [origin + '/*'] });
      const url = ok ? m.url : chrome.runtime.getURL('grant.html') + '?url=' + encodeURIComponent(m.url);
      if (tabId != null) {
        try { await chrome.tabs.update(tabId, { url, active: true }); return; } catch { tabId = null; }
      }
      tabId = (await chrome.tabs.create({ url })).id;
    } else if (m?.type === 'mode') {
      mode = m.mode;
      if (tabId == null && mode === 'rec') toApp({ type: 'closed' });
      else toTab({ type: 'mode', mode });
    }
    // 'ping' tidak perlu dibalas: pesan masuk sudah menjaga service worker tetap hidup.
  });
});

chrome.tabs.onRemoved.addListener((id) => {
  if (id !== tabId) return;
  tabId = null;
  toApp({ type: 'closed' });
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (m?.type === 'granted') { sync().then(() => reply(true), () => reply(false)); return true; }
  // Hanya tab rekaman (frame utama) yang boleh mengirim langkah.
  if (!m?.qat || sender.tab?.id !== tabId || sender.frameId !== 0) return;
  if (m.type === 'ready') toTab({ type: 'mode', mode: port ? mode : 'off' });
  else toApp(m);
});
