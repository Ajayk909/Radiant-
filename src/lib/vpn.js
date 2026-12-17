// The VPN warning. Until Gluetun is on, downloads still work, but each session asks once before the first one.
import { useData } from './data.js';
const KEY = 'radiant.vpnOk';
export const vpnConfirmed = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
export const confirmVpnForSession = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ } };
// { on, container, routed } or undefined while loading
export const useVpn = () => useData('/vpn', { maxAge: 60000, every: 120000 }).data;
