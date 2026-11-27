# Lumina Dental Studio
Fictional, multipage React/Vite portfolio demo. No paid dependencies or external image/font services. Original SVG illustrations can be replaced with licensed clinic photography (replace public/images/hero.svg and clinic.svg or update the image paths in src/main.jsx).

## Run locally
Install Node.js 22+, open this folder in VS Code, run `npm install` then `npm run dev`.

## Deploy
Run `npm run build` and deploy the dist folder to Cloudflare Pages, or connect a repository with build command `npm run build` and output directory `dist`. The included `_redirects` supports direct page URLs. Free-tier limits and terms apply. A custom domain is optional and normally costs money.

## Customize
Edit src/main.jsx for clinic information, services, pages, links and text; edit src/style.css for design. The booking page only previews a request, never sends/stores data. No real clinic, dentists, ratings or patient statistics are represented. Replace all placeholders with verified details before commercial launch. Add a secure, consent-based booking system separately if needed. Remove noindex in index.html only after converting to a real clinic website. This demo is not for collecting patient information.
