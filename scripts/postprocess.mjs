#!/usr/bin/env node
// Turns the Axiom by Tradeling page build (alihamxa-bot/axiom-by-tradeling: apps/web/public/ plus the pre-rendered
// apps/web/site/pages/, laid out by scripts/build-preview.sh) into a safe-to-share GitHub Pages preview, in place:
//
//   node scripts/postprocess.mjs <dir> [base] [pages url]
//        base defaults to /axiom-by-tradeling-preview, pages url to https://alihamxa-bot.github.io<base>
//
// - Paths: root-absolute links (CSS, JS, locale scripts, images, icons, manifest) get the Pages base path, and page
//   links (/ae-en, /sa-ar, the market/language switcher, the Group bar's Distribution link) become <base>/<slug>/,
//   since Pages serves the site under /<repo>/ with each page as <slug>/index.html. The root redirects to ae-en/.
// - No indexing: every page gets <meta name="robots" content="noindex,nofollow">, robots.txt disallows everything, the
//   sitemap is removed (Pages cannot send an X-Robots-Tag header), and canonical/hreflang/Open Graph/structured-data
//   URLs point at the preview, not distribution.tradeling.com.
// - No analytics: the Google Tag Manager snippets are removed from every page.
// - No leads: the contact form checks its fields, then shows a "Preview only … nothing was sent" notice. It makes no
//   network request; reCAPTCHA and /api/config are never loaded, and /api/leads is gone from the code.
// - A small "Preview · not the live site" label in the corner of every page.
//
// Every edit is checked: if the source changes so that a pattern no longer matches, the script stops with an error
// instead of publishing a preview that might post leads, load analytics or be indexed.

import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const DIR = process.argv[2];
const BASE = (process.argv[3] || '/axiom-by-tradeling-preview').replace(/\/+$/, '');
const PAGES_URL = (process.argv[4] || `https://alihamxa-bot.github.io${BASE}`).replace(/\/+$/, '');
const LIVE_URL = 'https://distribution.tradeling.com';
const SLUGS = ['ae-en', 'ae-ar', 'sa-en', 'sa-ar'];
const DEFAULT_SLUG = 'ae-en';

if (!DIR || !SLUGS.every(s => existsSync(join(DIR, s, 'index.html'))) || !existsSync(join(DIR, '404.html'))) {
  console.error('usage: node scripts/postprocess.mjs <dir with <slug>/index.html, 404.html and public/ files> [base] [pages url]');
  process.exit(1);
}

const fail = msg => { console.error('postprocess: ' + msg); process.exit(1); };
const files = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    statSync(p).isDirectory() ? files(p, out) : out.push(p);
  }
  return out;
};
const count = (text, find) => text.split(find).length - 1;
/** Replaces the one occurrence of `find`, or fails. */
function replaceOnce(text, find, repl, file, what) {
  const n = count(text, find);
  if (n !== 1) fail(`${file}: expected 1 ${what}, found ${n}. The source changed; update scripts/postprocess.mjs.`);
  return text.replace(find, () => repl);
}
/** Replaces everything from the one `start` up to (not including) the one `end`, or fails. */
function replaceBetween(text, start, end, repl, file, what) {
  const a = text.indexOf(start), b = text.indexOf(end);
  if (a < 0 || b < a || count(text, start) !== 1 || count(text, end) !== 1)
    fail(`${file}: could not find ${what}. The source changed; update scripts/postprocess.mjs.`);
  return text.slice(0, a) + repl + text.slice(b);
}

// ---- Paths -----------------------------------------------------------------------------------------------------
// Root-level files and folders the pages link to with a leading slash (apps/web/public/).
const ROOT_PATHS = '(?:assets|js|locales)/|(?:tokens|design|styles)\\.css|favicon\\.(?:ico|svg)|favicon-512\\.png|icon-192\\.png|apple-touch-icon\\.png|site\\.webmanifest|og-image\\.jpg';
const SLUG = '(?:ae|sa)-(?:en|ar)';
const assetPath = new RegExp(`(["'(])/(?=${ROOT_PATHS})`, 'g'); // "/assets/…", '/assets/flags/', \"/assets/…\", url(/…)
const pagePath = new RegExp(`(["'])/(${SLUG})(?=["'#?\\\\])`, 'g'); // href="/ae-en", "href":"/ae-en", \"/sa-ar\"
const liveUrl = new RegExp(`${LIVE_URL.replace(/\./g, '\\.')}/(?:(${SLUG})(?=["#])|)`, 'g'); // canonical, hreflang, og, JSON-LD

const PREVIEW_LABEL = `
<div id="preview-label" lang="en" dir="ltr" role="note" style="position:fixed;bottom:12px;left:12px;z-index:2147483000;padding:4px 10px;border-radius:999px;background:rgba(0,57,77,.9);color:#fff;font:600 12px/18px Inter,system-ui,sans-serif;letter-spacing:.02em;box-shadow:0 2px 8px rgba(0,0,0,.2);pointer-events:none">Preview · not the live site</div>
`;

// The contact form's reCAPTCHA loader and lead sender (site/design/component.js, copied into public/locales/<slug>.js),
// replaced by a check of the fields and a notice. Nothing is sent anywhere.
const CONTACT_START = '  // ---- Contact form: ';
const CONTACT_END = '  // ---- How it works';
const PREVIEW_CONTACT = `  // ---- Contact form, preview build: the fields are checked, then a notice says nothing was sent. No reCAPTCHA, no
  // /api/config, no /api/leads: this code makes no network request. ----
  recaptcha() { return Promise.resolve(null); } // preview: no reCAPTCHA

  sendLead(form) {
    if (!form.reportValidity()) return;
    const ar = this.LOC.l === 'ar';
    let note = document.getElementById('preview-form-note');
    if (!note) {
      note = document.createElement('div');
      note.id = 'preview-form-note';
      note.setAttribute('role', 'status');
      note.setAttribute('aria-live', 'polite');
      note.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483001;width:max-content;max-width:min(560px,calc(100vw - 32px));padding:14px 18px;border-radius:12px;background:#00394D;color:#fff;font:500 15px/22px Inter,"IBM Plex Sans Arabic",system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.3);text-align:center';
      document.body.appendChild(note);
    }
    note.dir = ar ? 'rtl' : 'ltr';
    note.textContent = ar
      ? 'هذه نسخة معاينة فقط: النموذج غير متصل، ولم يُرسَل أي شيء.'
      : 'Preview only: this form is not connected, and nothing was sent.';
    note.hidden = false;
    clearTimeout(this.previewNoteT);
    this.previewNoteT = setTimeout(() => { note.hidden = true; }, 7000);
  }

`;

const REDIRECT = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Axiom by Tradeling · preview</title>
<link rel="canonical" href="${PAGES_URL}/${DEFAULT_SLUG}/">
<meta http-equiv="refresh" content="0; url=${BASE}/${DEFAULT_SLUG}/">
<script>location.replace('${BASE}/${DEFAULT_SLUG}/' + location.search + location.hash);</script>
</head>
<body>
<p><a href="${BASE}/${DEFAULT_SLUG}/">Axiom by Tradeling (preview)</a></p>
</body>
</html>
`;

let pages = 0;
for (const file of files(DIR)) {
  const ext = extname(file);
  if (!['.html', '.css', '.js', '.webmanifest', '.json'].includes(ext)) continue;
  const name = relative(DIR, file);
  let text = readFileSync(file, 'utf8');
  const before = text;

  text = text.replace(assetPath, `$1${BASE}/`);
  text = text.replace(pagePath, `$1${BASE}/$2/`);

  if (ext === '.html') {
    pages++;
    const isPage = SLUGS.some(s => name === join(s, 'index.html'));
    // Search tags point at the preview.
    text = text.replace(liveUrl, (m, slug) => (slug ? `${PAGES_URL}/${slug}/` : `${PAGES_URL}/`));
    // Any other root-absolute link in markup.
    text = text.replace(/\b(href|src|action)="\/(?!\/)/g, (m, attr, at, s) => (s.startsWith(BASE + '/', at + m.length - 1) ? m : `${attr}="${BASE}/`));
    // No analytics: remove both Tag Manager snippets.
    if (isPage) {
      text = replaceOnce(text, text.match(/<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->\n?/)?.[0] ?? '<!-- Google Tag Manager -->', '', name, 'Tag Manager snippet');
      text = replaceOnce(text, text.match(/<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->\n?/)?.[0] ?? '<!-- Google Tag Manager (noscript) -->', '', name, 'Tag Manager noscript snippet');
      // Before the page script takes over, a submit must not fall back to a native GET with the fields in the URL.
      text = replaceOnce(text, '<form ', '<form onsubmit="event.preventDefault()" ', name, '<form>');
    }
    if (/googletagmanager|GTM-/i.test(text)) fail(`${name}: Tag Manager left after removing its snippets.`);
    // No indexing: one robots meta, noindex,nofollow.
    text = text.replace(/<meta name="robots"[^>]*>\s*/g, '');
    text = replaceOnce(text, '<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex,nofollow">', name, '<meta charset>');
    // Preview label.
    text = replaceOnce(text, '</body>', PREVIEW_LABEL + '</body>', name, '</body>');
  }

  if (/^locales\/[a-z]{2}-[a-z]{2}\.js$/.test(name.split('\\').join('/'))) {
    // Market and language switcher links: /<market>-<lang> → <base>/<market>-<lang>/.
    text = replaceOnce(text, "f = (m, l) => '/' + m + '-' + l;", `f = (m, l) => '${BASE}/' + m + '-' + l + '/';`, name, 'the switcher link builder');
    // Contact form: no reCAPTCHA, no lead sent.
    text = replaceBetween(text, CONTACT_START, CONTACT_END, PREVIEW_CONTACT, name, 'the contact form code');
  }

  if (name.split('\\').join('/') === 'js/dc-runtime.js') {
    // makePage() overrides the design's switcher links with this site's addresses: /<market>-<lang> → <base>/<market>-<lang>/.
    text = replaceOnce(text, 'const href = (m, l) => `/${m}-${l}`;', `const href = (m, l) => \`${BASE}/\${m}-\${l}/\`;`, name, 'the switcher link builder');
  }

  if (text !== before) writeFileSync(file, text);
}

// ---- Root, robots and sitemap ----------------------------------------------------------------------------------
if (existsSync(join(DIR, 'index.html'))) fail('index.html already exists; expected the root to be free for the redirect.');
writeFileSync(join(DIR, 'index.html'), REDIRECT);
writeFileSync(join(DIR, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
rmSync(join(DIR, 'sitemap.xml'), { force: true });
writeFileSync(join(DIR, '.nojekyll'), '');

// ---- Final checks over the whole output ------------------------------------------------------------------------
const stray = new RegExp(`(?:["'(]|=)/(?:${ROOT_PATHS})` + '|(?:["\'`]|=)/' + SLUG + '(?![\\w-])|`/\\$\\{m\\}-');
for (const file of files(DIR)) {
  const ext = extname(file), name = relative(DIR, file);
  if (!['.html', '.css', '.js', '.webmanifest', '.json'].includes(ext)) continue;
  const text = readFileSync(file, 'utf8');
  if (/googletagmanager|GTM-5MPQK6P/i.test(text)) fail(`${name}: Tag Manager left in the output.`);
  if (/recaptcha\/api\.js|google\.com\/recaptcha/.test(text)) fail(`${name}: reCAPTCHA can still load.`);
  // (Comments in the page templates may still mention the API; any quoted /api/ address is code that could call it.)
  if (/["'`]\/api\//.test(text)) fail(`${name}: still calls an /api/ address.`);
  if (/sendBeacon|XMLHttpRequest/.test(text)) fail(`${name}: has a network call the preview does not expect.`);
  if (ext === '.html' && text.includes(LIVE_URL)) fail(`${name}: still links to ${LIVE_URL}.`);
  const m = text.match(stray);
  if (m) fail(`${name}: root-absolute path left: ${m[0]}`);
  if (ext === '.html' && count(text, '<meta name="robots" content="noindex,nofollow">') !== 1) fail(`${name}: no single noindex meta.`);
}
for (const s of SLUGS) {
  const js = readFileSync(join(DIR, 'locales', `${s}.js`), 'utf8');
  if (!js.includes('// preview: no reCAPTCHA') || /\bfetch\(/.test(js)) fail(`locales/${s}.js: contact form not patched.`);
}
console.log(`postprocess: ${pages} HTML pages ready under ${BASE}/ (root redirects to ${BASE}/${DEFAULT_SLUG}/)`);
