export const STUDIO_ORDERS_INFO_SCRIPT = `
      (function() {
        var path = window.location.pathname;
        if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
        var isOrders = path === '/studio/custom-orders' ||
          (path === '/studio' && new URLSearchParams(window.location.search).get('tab') === 'orders');
        if (!isOrders) return;
        var ready = document.querySelector('[data-studio-orders-info-ready]');
        if (ready) window.dispatchEvent(new CustomEvent('wiez:studio-orders-info-open'));
        else {
          var fallback = document.querySelector('button[aria-label="About orders"]');
          if (fallback) fallback.click();
        }
      })();
      true;
    `;
