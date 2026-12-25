// Playing in VLC: a playlist of short-lived stream links made by the server.
import { api } from '../api.js';

const ua = navigator.userAgent;
export const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const android = /Android/i.test(ua);
export const phone = ios || android;

export const vlcLinks = (files, title) => api('/vlc', { method: 'POST', body: { title, origin: location.origin, files: files.map((f) => ({ file: f.file, label: f.label })) } });

export const playlist = (links) => `#EXTM3U\n${links.map((l) => `#EXTINF:-1,${l.label.replace(/[\r\n]+/g, ' ')}\n${l.url}`).join('\n')}\n`;
const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Radiant';

// Desktop: a small .m3u file that VLC opens (Windows opens .m3u in VLC once it's installed)
export function savePlaylist(title, links) {
  const url = URL.createObjectURL(new Blob([playlist(links)], { type: 'audio/x-mpegurl' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${safe(title)}.m3u` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Phones: the VLC app's own link. iOS VLC takes one stream; Android VLC opens it with an intent.
export function appLink(link) {
  if (ios) return `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(link.url)}`;
  if (android) {
    const [scheme, rest] = link.url.split('://');
    return `intent://${rest}#Intent;scheme=${scheme};package=org.videolan.vlc;type=video/*;S.title=${encodeURIComponent(link.label)};end`;
  }
  return null;
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}
