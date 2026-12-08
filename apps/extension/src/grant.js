const msg = document.getElementById('msg');
let url = null;
try {
  const u = new URL(new URLSearchParams(location.search).get('url'));
  // Hanya http/https: alamat lain (javascript:, file:) tidak boleh dibuka dari sini.
  if (/^https?:$/.test(u.protocol)) url = u;
} catch { /* alamat rusak */ }

if (!url) {
  msg.textContent = 'Alamat tidak valid. Tutup tab ini dan coba lagi dari QAtalyst.';
  document.getElementById('ok').disabled = true;
} else document.getElementById('origin').textContent = url.origin;

document.getElementById('ok').onclick = async () => {
  const ok = await chrome.permissions.request({ origins: [url.origin + '/*'] });
  if (!ok) { msg.textContent = 'Izin ditolak. Kamu bisa menekan tombol lagi atau menutup tab ini.'; return; }
  await chrome.runtime.sendMessage({ type: 'granted' });
  location.replace(url.href);
};
document.getElementById('no').onclick = () => window.close();
