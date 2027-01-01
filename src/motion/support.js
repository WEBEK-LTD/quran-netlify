// What the device and the visitor allow: 3D or the drawn version, motion or stillness.
const q = s => (typeof matchMedia !== 'undefined' ? matchMedia(s) : { matches: false });
const RM = q('(prefers-reduced-motion: reduce)');
const FC = q('(forced-colors: active)');

/** Less motion: the phone's own setting, or «تقليل الحركة» in the app's settings. */
export const reduced = () => RM.matches || document.documentElement.getAttribute('data-reduce') === 'on';

let gl2 = null;
function hasWebGL2() {
  if (gl2 == null) {
    try {
      const g = document.createElement('canvas').getContext('webgl2');
      gl2 = !!g;
      g?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { gl2 = false; }
  }
  return gl2;
}

/** 3D scenes: not in the high-contrast mode (plain shapes read better) nor on very small devices. */
export function canRender3D() {
  if (document.documentElement.getAttribute('data-mode') === 'contrast' || FC.matches) return false;
  if (navigator.deviceMemory && navigator.deviceMemory < 3) return false;
  return hasWebGL2();
}
