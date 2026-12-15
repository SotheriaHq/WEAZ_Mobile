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
export const STUDIO_ISLAND_UNDERLAY_CLASS = 'wiez-lg-surface island-dock-pill';
export const STUDIO_ISLAND_GLASS_MESSAGE = 'ISLAND_GLASS';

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
  const className = JSON.stringify(STUDIO_ISLAND_UNDERLAY_CLASS);
  const messageType = JSON.stringify(STUDIO_ISLAND_GLASS_MESSAGE);
  const frost = JSON.stringify(String(tokens.island.pageBackdrop.lensFrostPx));
  return `
(function() {
  if (window.__ARU_SET_ISLAND_UNDERLAY__) return;
  var ELEMENT_ID = ${elementId};
  var FILTER = ${filter};
  var frame = null;
  var baselineHeight = 0;
  var baselineWidth = 0;
  var reported = null;
  function viewportHeight() {
    return window.visualViewport ? window.visualViewport.height : window.innerHeight;
  }
  function ensureElement() {
    var el = document.getElementById(ELEMENT_ID);
    if (!el && document.body) {
      el = document.createElement('div');
      el.id = ELEMENT_ID;
      el.className = ${className};
      el.setAttribute('aria-hidden', 'true');
      el.setAttribute('data-lg-frost', ${frost});
      document.body.appendChild(el);
      if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(render).observe(el, { attributes: true, attributeFilter: ['data-lg-lens'] });
      }
    }
    return el;
  }
  function report(active) {
    if (active === reported || !window.ReactNativeWebView) return;
    reported = active;
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: ${messageType}, active: active }));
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
      report(false);
      return;
    }
    var refracting = el.getAttribute('data-lg-lens') === 'on';
    var lensFilter = refracting ? el.style.getPropertyValue('backdrop-filter') : '';
    var lensMaterial = refracting ? el.style.getPropertyValue('--wiez-lg-material') : '';
    el.style.cssText =
      'position:fixed;' +
      'left:' + frame.left + 'px;' +
      'bottom:' + frame.bottom + 'px;' +
      'width:' + frame.width + 'px;' +
      'height:' + frame.height + 'px;' +
      'border-radius:' + frame.radius + 'px;' +
      'pointer-events:none;' +
      'border:0;' +
      'z-index:2147483646;' +
      (refracting
        ? '--wiez-lg-material:' + lensMaterial + ';' +
          '-webkit-backdrop-filter:' + lensFilter + ';' +
          'backdrop-filter:' + lensFilter + ';'
        : 'background:transparent;' +
          'box-shadow:none;' +
          '-webkit-backdrop-filter:' + FILTER + ';' +
          'backdrop-filter:' + FILTER + ';');
    report(refracting);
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
