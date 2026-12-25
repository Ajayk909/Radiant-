// "Install Radiant": put this site on the home screen or desktop as its own app.
// Chrome, Edge and Android offer a real install prompt; iPhone and iPad do it from Safari's Share menu.
import { useEffect, useState } from 'react';

let deferred = null;
const subs = new Set();
const tell = () => subs.forEach((f) => f());
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; tell(); });
  addEventListener('appinstalled', () => { deferred = null; tell(); });
  // A tiny service worker so every browser treats Radiant as installable. It caches nothing.
  if ('serviceWorker' in navigator && isSecureContext) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
export const iosDevice = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function useInstall() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  const installed = standalone();
  return {
    installed,
    // Something to offer: a real prompt, or the iPhone steps
    can: !installed && (!!deferred || iosDevice),
    prompt: !!deferred,
    async install() {
      if (!deferred) return 'steps';
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      deferred = null; tell();
      return r?.outcome === 'accepted' ? 'done' : 'no';
    },
  };
}
