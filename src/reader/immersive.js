// «ملء الشاشة» in the Mushaf (every view): hides the site header, the bottom tabs, the reader's
// toolbar and, where the device allows, the browser / system bars, so only the page is left.
// A tap on the page shows a small bar to leave it (or Esc / the back button).
import { useEffect, useState } from 'react';

const listeners = new Set();
let on = false;

function isNative() { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch { return false; } }

async function systemBars(show) {
  if (!isNative()) return;
  try {
    const { SystemBars } = await import('@capacitor/core');
    if (SystemBars) await (show ? SystemBars.show() : SystemBars.hide());
  } catch {}
}

export function isImmersive() { return on; }

export function setImmersive(next) {
  next = !!next;
  if (next === on) return;
  on = next;
  document.body.classList.toggle('nq-immersive', on);
  if (on) {
    const el = document.documentElement;
    try { if (!isNative() && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch {}
  } else {
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch {}
  }
  systemBars(!on);
  listeners.forEach(fn => fn(on));
}

// Leaving the browser's full screen (Esc, the system gesture) leaves the mode too.
if (typeof document !== 'undefined') {
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && on) setImmersive(false); });
}

export function useImmersive() {
  const [v, setV] = useState(on);
  useEffect(() => { listeners.add(setV); setV(on); return () => { listeners.delete(setV); }; }, []);
  return v;
}
