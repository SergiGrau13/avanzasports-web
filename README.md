# Avanza Sports — website

Static website for Avanza Sports ("Changing lives through sports"), built with `build.py` and published with GitHub Pages.

## How it works
- `build.py` generates every page, SEO/GEO files (`sitemap.xml`, `robots.txt`, `llms.txt`) and one page per Journal story.
- `content/posts.json` — Journal stories (edited from `/admin.html`).
- `content/site.json` — site settings: home film video, contact form email, indexing, custom domain.
- Every push to `main` rebuilds and redeploys the site (`.github/workflows/deploy.yml`, ~1 minute).

## Journal CMS
Open `/admin.html` on the live site and sign in with a GitHub fine-grained token that has **Contents: read and write** on this repository (optional: **Actions: read** to see deploy status). Stories, images and the home film video are committed to this repository.

## Going live on the final domain
1. Set `"domain": "www.example.com"` and `"indexable": true` in `content/site.json`.
2. Point the domain's DNS to GitHub Pages and add it in *Settings → Pages → Custom domain*.

## Local build
```
pip install pillow
AVZ_TARGET=web python build.py
python -m http.server
```
