// After Radiant updates on the PC, apps that are already open (a phone's home-screen app especially) keep running
// the old code. This notices the new version when you come back to the app, or every few minutes, and reloads,
// but never in the middle of a video, a song or a download sheet.
let booted = null;
const busy = () => !!document.querySelector('video, .cin, .sheet, .scrim') && [...document.querySelectorAll('video, audio')].some((m) => !m.paused);
async function look() {
  try {
    const r = await fetch('/version', { cache: 'no-store' });
    if (!r.ok) return;
    const { version } = await r.json();
    if (!booted) { booted = version; return; }
    if (version && version !== booted && !busy()) location.reload();
  } catch { /* the PC is restarting or out of reach: try again later */ }
}
if (typeof window !== 'undefined') {
  look();
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
  addEventListener('focus', look);
  setInterval(() => { if (document.visibilityState === 'visible') look(); }, 3 * 60e3);
}
