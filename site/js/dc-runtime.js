// Runtime for the design's page: a small template renderer plus the React-like base class (DCLogic) that the
// design's Component class extends. It runs in the browser (public/js/app.js) and, unchanged, in Node at build time
// (tools/prerender.mjs renders every page to static HTML with it, so search engines get the full content).
//
// Template syntax (from the design export): {{ path }} bindings in text and attributes, <sc-if value="{{ x }}">,
// <sc-for list="{{ xs }}" as="x">, on<event>="{{ handler }}", ref="{{ someRef }}", and style-hover / style-focus /
// style-active attributes, which become generated CSS classes.
(function (root) {
  'use strict';

  const SKIP_ATTRS = /^(hint-|style-(hover|focus|active)$)/;
  const EXPR = /\{\{\s*([^}]+?)\s*\}\}/g;
  const ONLY_EXPR = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;

  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    const [head, ...rest] = path.split('.');
    let v = scope[head];
    for (const k of rest) v = v == null ? undefined : v[k];
    return v;
  }
  const raw = (value, scope) => { const m = ONLY_EXPR.exec(value); return m ? lookup(m[1], scope) : value; };
  const interp = (value, scope) => value.replace(EXPR, (_, p) => { const v = lookup(p, scope); return v == null || v === false ? '' : String(v); });

  /** Compiles a template string against a document; returns { render(scope) → nodes, css, hydrate/update(container, scope) }. */
  function compile(source, document) {
    const tplEl = document.createElement('template');
    tplEl.innerHTML = source;
    const tplNodes = [...tplEl.content.childNodes];

    // style-hover / style-focus / style-active become generated classes (inline styles need !important to lose).
    // Class names follow template order, so the build-time HTML and the browser render agree.
    const pseudoClass = new WeakMap();
    let css = '';
    (function buildPseudoCss() {
      let n = 0;
      tplEl.content.querySelectorAll('*').forEach(el => {
        const rules = [['hover', ':hover'], ['focus', ':focus'], ['active', ':active']].filter(([k]) => el.hasAttribute('style-' + k));
        if (!rules.length) return;
        const cls = 'dx' + n++;
        pseudoClass.set(el, cls);
        for (const [k, sel] of rules) {
          const decls = el.getAttribute('style-' + k).split(';').map(s => s.trim()).filter(Boolean)
            .map(d => d.replace(/\s*!important\s*$/, '') + ' !important').join(';');
          css += `.${cls}${sel}{${decls}}\n`;
        }
      });
    })();

    function build(nodes, scope, out) {
      for (const node of nodes) {
        if (node.nodeType === 3) {
          const text = interp(node.nodeValue, scope);
          if (text) out.push(document.createTextNode(text));
          continue;
        }
        if (node.nodeType !== 1) continue;
        const tag = node.localName;
        if (tag === 'sc-if') { if (raw(node.getAttribute('value'), scope)) build(node.childNodes, scope, out); continue; }
        if (tag === 'sc-for') {
          const list = raw(node.getAttribute('list'), scope) || [];
          const as = node.getAttribute('as');
          list.forEach((item, i) => build(node.childNodes, { ...scope, [as]: item, $index: i }, out));
          continue;
        }
        out.push(buildElement(node, scope));
      }
      return out;
    }

    function buildElement(node, scope) {
      const el = document.createElementNS(node.namespaceURI, node.localName);
      el.__last = {};
      el.__h = {};
      for (const a of [...node.attributes]) {
        if (/^on[a-z]+$/.test(a.name)) {
          const fn = raw(a.value, scope);
          if (typeof fn === 'function') el.__h[a.name.slice(2)] = fn;
          continue;
        }
        if (a.name === 'ref') { el.__ref = raw(a.value, scope); continue; }
        if (SKIP_ATTRS.test(a.name)) continue;
        let v = interp(a.value, scope);
        if (a.name === 'class' && pseudoClass.has(node)) v += ' ' + pseudoClass.get(node);
        el.__last[a.name] = v;
        el.setAttribute(a.name, v);
      }
      if (pseudoClass.has(node) && !node.hasAttribute('class')) {
        el.__last.class = pseudoClass.get(node);
        el.setAttribute('class', el.__last.class);
      }
      if (el.__ref) el.__ref.current = el;
      for (const child of build(node.childNodes, scope, [])) el.appendChild(child);
      return el;
    }

    // One real listener per element and event type; it calls whichever handler the latest render bound.
    function listen(el, type) {
      el.__on = el.__on || {};
      if (el.__on[type]) return;
      el.__on[type] = true;
      el.addEventListener(type, e => el.__h && el.__h[type] && el.__h[type](e), type === 'scroll' ? { passive: true } : undefined);
    }

    const sameKind = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.localName === b.localName && a.namespaceURI === b.namespaceURI));
    const attrMap = el => { const m = {}; for (const a of [...el.attributes]) m[a.name] = a.value; return m; };

    // Morph a freshly built tree into the live one, so elements keep their identity (scroll positions, effect-driven
    // inline styles) across renders. Elements that came from the pre-rendered HTML have no record of what the
    // renderer set, so their current attributes stand in for it: that is how the first render adopts the server HTML.
    function morph(oldEl, newEl) {
      const last = oldEl.__last || attrMap(oldEl);
      for (const [k, v] of Object.entries(newEl.__last)) if (last[k] !== v) oldEl.setAttribute(k, v);
      for (const k of Object.keys(last)) if (!(k in newEl.__last)) oldEl.removeAttribute(k);
      oldEl.__last = newEl.__last;
      oldEl.__h = newEl.__h;
      for (const type of Object.keys(newEl.__h)) listen(oldEl, type);
      if (newEl.__ref) { oldEl.__ref = newEl.__ref; newEl.__ref.current = oldEl; }
      morphChildren(oldEl, [...newEl.childNodes]);
    }

    function attach(el) {
      if (el.nodeType !== 1) return el;
      for (const type of Object.keys(el.__h || {})) listen(el, type);
      el.childNodes.forEach(attach);
      return el;
    }

    function morphChildren(parent, next) {
      const prev = [...parent.childNodes];
      next.forEach((n, i) => {
        const o = prev[i];
        if (!o) parent.appendChild(attach(n));
        else if (!sameKind(o, n)) parent.replaceChild(attach(n), o);
        else if (n.nodeType === 1) morph(o, n);
        else if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
      });
      for (let i = next.length; i < prev.length; i++) prev[i].remove();
    }

    return {
      css,
      render: scope => build(tplNodes, scope, []),
      update(container, scope) { morphChildren(container, build(tplNodes, scope, [])); },
    };
  }

  /** The base class the design's Component extends: React-style state, props and setState. */
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(update) {
      const patch = typeof update === 'function' ? update(this.state, this.props) : update;
      if (!patch) return;
      this.state = { ...this.state, ...patch };
      if (this.__render) this.__render();
    }
  }

  /**
   * The design's Component, adapted for this site: its market + language (`loc`, e.g. { m: 'ae', l: 'en' }) comes
   * from the page, and the market / language switchers link to this site's addresses (/ae-en, /ae-ar, /sa-en,
   * /sa-ar) instead of the design tool's file names.
   */
  function makePage(Component, loc) {
    return class Page extends Component {
      constructor(props) {
        super(props);
        this.LOC = { m: loc.m, l: loc.l };
      }
      locVals(s) {
        const v = super.locVals(s);
        const href = (m, l) => `/axiom-by-tradeling-preview/${m}-${l}/`;
        v.hrefAE = href('ae', loc.l); v.hrefSA = href('sa', loc.l);
        v.hrefEN = href(loc.m, 'en'); v.hrefAR = href(loc.m, 'ar');
        v.wAEChecked = String(loc.m === 'ae'); v.wSAChecked = String(loc.m === 'sa');
        v.wENChecked = String(loc.l === 'en'); v.wARChecked = String(loc.l === 'ar');
        return v;
      }
    };
  }

  root.DCLogic = DCLogic;
  root.React = root.React || { createRef: () => ({ current: null }) };
  root.DC = { compile, makePage };
})(typeof window !== 'undefined' ? window : globalThis);
