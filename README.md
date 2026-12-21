# Axiom by Tradeling: design preview

A static, shareable preview of the new Axiom by Tradeling distribution website, for review only. It is **not** the
live site (distribution.tradeling.com) and is not maintained as one. Partner quotes on the pages are sample copy.

**Preview:** https://alihamxa-bot.github.io/axiom-by-tradeling-preview/ (redirects to UAE, English)

| Market | English                                                     | Arabic                                                      |
| ------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| UAE    | https://alihamxa-bot.github.io/axiom-by-tradeling-preview/ae-en/ | https://alihamxa-bot.github.io/axiom-by-tradeling-preview/ae-ar/ |
| KSA    | https://alihamxa-bot.github.io/axiom-by-tradeling-preview/sa-en/ | https://alihamxa-bot.github.io/axiom-by-tradeling-preview/sa-ar/ |

This repo holds only the built pages (`site/`), built from the private source repo `alihamxa-bot/axiom-by-tradeling`
at the commit in `SOURCE_COMMIT`. No server code, no secrets.

## What differs from the real site

- **Paths:** each page is a folder (`/ae-en/`, `/sa-ar/`, …) and links to CSS, JS, images and pages, including the
  market/language switcher, are under `/axiom-by-tradeling-preview/`. The root redirects to `/ae-en/`.
- **Not indexed:** every page has `<meta name="robots" content="noindex,nofollow">`, `robots.txt` disallows
  everything, there is no sitemap, and canonical/hreflang/Open Graph URLs point here, not to distribution.tradeling.com.
- **No analytics:** the Google Tag Manager snippets are removed.
- **Form not connected:** "Get in touch" checks the fields, then shows "Preview only … nothing was sent". It makes no
  network request (`/api/config` and `/api/leads` exist only in the real app), and reCAPTCHA is not loaded.
- A small "Preview · not the live site" label sits in the bottom-left corner.

## Refreshing after the source changes

```bash
scripts/build-preview.sh <branch|tag|sha>   # default: stage
git add -A && git commit -m "Preview of axiom-by-tradeling@$(cut -c1-7 SOURCE_COMMIT)" && git push
```

The script clones the source at that commit (needs `gh` signed in with access to it, Node 24 and Yarn 1), runs
`yarn install` and `yarn workspace @axiom/web site` to pre-render the four pages, lays them out for Pages (`public/`
at the root, each page as `<slug>/index.html`, plus `404.html`), and runs `scripts/postprocess.mjs`, which stops with
an error if it cannot apply every change above. Pushing `site/` to `main` runs `.github/workflows/pages.yml`, which
re-checks noindex / no GTM / no reCAPTCHA / no API calls and deploys to Pages.
