import { useState, useEffect } from 'react';
import { getPublicSettings, getCachedPublicSettings, onPublicSettings, DEFAULT_PUBLIC_SETTINGS } from '../backend';

// GET /settings/public, shared by every screen (src/backend.js): the copy kept on the
// device first, then the server's, and again when the app comes back to the foreground.
// With neither (first launch offline) everything is enabled — features are never
// hidden because of a network problem.
export function usePublicSettings() {
  const [settings, setSettings] = useState(() => getCachedPublicSettings() || { ...DEFAULT_PUBLIC_SETTINGS, loaded: false });
  useEffect(() => {
    let alive = true;
    getPublicSettings().then(s => { if (alive) setSettings(s); });
    const off = onPublicSettings(s => { if (alive) setSettings(s); });
    return () => { alive = false; off(); };
  }, []);
  return settings;
}

export function featureOn(settings, key) {
  return !settings || !settings.features || settings.features[key] !== false;
}
