// Tradeling Logistics landing page. The HTML arrives fully rendered (tools/prerender.mjs); this script takes it over
// so the page becomes interactive: menus, service tabs, FAQ, the hero network animation, reveal-on-scroll and the
// scroll-linked sections. The page's logic is the design's own Component class (public/locales/<slug>.js).
(function () {
  'use strict';

  const html = document.documentElement;
  const [m, l] = (html.dataset.locale || 'ae-en').split('-');
  const container = document.getElementById('app');
  if (!container || !window.DC_TEMPLATE || !window.DCComponent) return;

  const view = DC.compile(window.DC_TEMPLATE, document);
  if (!document.getElementById('dc-pseudo')) {
    const style = document.createElement('style');
    style.id = 'dc-pseudo';
    style.textContent = view.css;
    document.head.appendChild(style);
  }

  const Page = DC.makePage(window.DCComponent, { m, l });
  const page = new Page({});
  // Render on the next frame at most once, however many setState calls the design makes in between.
  let queued = false;
  const render = () => view.update(container, page.renderVals());
  page.__render = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  };

  render();
  page.componentDidMount && page.componentDidMount();
  // componentDidMount sets <html lang> to plain "en" for English; keep the regional tag the server sent (en-AE, en-SA).
  if (l === 'en') html.lang = `en-${m.toUpperCase()}`;
})();
