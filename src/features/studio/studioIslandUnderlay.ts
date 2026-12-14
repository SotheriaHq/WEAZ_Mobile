import { tokens } from '@/src/styles/tokens';
import { NATIVE_ISLAND_NAV, type NativeIslandLayout } from '@/src/system/ScreenChrome';

export type StudioIslandUnderlayFrame = {
  left: number;
  bottom: number;
  width: number;
  height: number;
  radius: number;
};

export const STUDIO_ISLAND_UNDERLAY_ELEMENT_ID = 'aru-native-island-underlay';

const KEYBOARD_SHRINK_THRESHOLD_PX = 80;

export function resolveStudioIslandUnderlayFrame(
  layout: NativeIslandLayout,
  islandVisible: boolean,
): StudioIslandUnderlayFrame | null {
  if (!islandVisible || layout.islandWidth <= 0) return null;
  return {
    left: Math.round(layout.sideOffset),
    bottom: Math.round(layout.bottomOffset),
    width: Math.round(layout.islandWidth),
    height: NATIVE_ISLAND_NAV.height,
    radius: NATIVE_ISLAND_NAV.radius,
  };
}

export function studioIslandUnderlayFilter(): string {
  const { blurPx, saturatePercent } = tokens.island.pageBackdrop;
  return `blur(${blurPx}px) saturate(${saturatePercent}%)`;
}

export function buildStudioIslandUnderlayInstallScript(): string {
  const filter = JSON.stringify(studioIslandUnderlayFilter());
  const elementId = JSON.stringify(STUDIO_ISLAND_UNDERLAY_ELEMENT_ID);
  return `
(function() {
  if (window.__ARU_SET_ISLAND_UNDERLAY__) return;
  var ELEMENT_ID = ${elementId};
  var FILTER = ${filter};
  var frame = null;
  var baselineHeight = 0;
  var baselineWidth = 0;
  function viewportHeight() {
    return window.visualViewport ? window.visualViewport.height : window.innerHeight;
  }
  function ensureElement() {
    var el = document.getElementById(ELEMENT_ID);
    if (!el && document.body) {
      el = document.createElement('div');
      el.id = ELEMENT_ID;
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }
  function render() {
    var el = ensureElement();
    if (!el) return;
    var height = viewportHeight();
    var width = window.innerWidth;
    if (width !== baselineWidth) {
      baselineWidth = width;
      baselineHeight = height;
    }
    if (height > baselineHeight) baselineHeight = height;
    var keyboardOpen = baselineHeight - height > ${KEYBOARD_SHRINK_THRESHOLD_PX};
    if (!frame || keyboardOpen) {
      el.style.cssText = 'display:none';
      return;
    }
    el.style.cssText =
      'position:fixed;' +
      'left:' + frame.left + 'px;' +
      'bottom:' + frame.bottom + 'px;' +
      'width:' + frame.width + 'px;' +
      'height:' + frame.height + 'px;' +
      'border-radius:' + frame.radius + 'px;' +
      'pointer-events:none;' +
      'z-index:2147483646;' +
      'background:transparent;' +
      '-webkit-backdrop-filter:' + FILTER + ';' +
      'backdrop-filter:' + FILTER + ';';
  }
  window.__ARU_SET_ISLAND_UNDERLAY__ = function(next) {
    frame = next || null;
    render();
  };
  window.addEventListener('resize', render);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', render);
})();`;
}

export function buildStudioIslandUnderlayUpdateScript(frame: StudioIslandUnderlayFrame | null): string {
  return `try { window.__ARU_SET_ISLAND_UNDERLAY__ && window.__ARU_SET_ISLAND_UNDERLAY__(${JSON.stringify(frame)}); } catch (e) {} true;`;
}
