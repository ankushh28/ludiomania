# SEO for Ludomania

What is already built into the site, and the steps only you can do (they need your Google account and your domain).

## What the code already does

**Crawlable content.** Every public page is rendered on the server, so Google, Bing and link previews see real text, not an empty app shell.

**Pages that can rank** (all in the sitemap, all linked from the landing page and the footer):

| URL | Target search |
|---|---|
| `/` | "play ludo online free", "ludo online" |
| `/play-ludo-online` | "play ludo online", "ludo game online multiplayer" |
| `/how-to-play-ludo` | "how to play ludo", "ludo rules" |
| `/ludo-strategy-tips` | "ludo tips", "how to win ludo" |
| `/play-ludo-with-friends` | "play ludo with friends online", "ludo room code" |
| `/ludo-master-mode` | "ludo master mode", "ludo variations" |

The guides are defined in `apps/web/src/lib/guides.ts`. To add one: add an entry there, create `apps/web/src/app/(info)/<slug>/page.tsx` (copy an existing guide), and it appears in the sitemap, footer and "more guides" lists by itself. Update a guide's `updated` date when you change its content.

**Tags on every page:** unique `<title>` and meta description, canonical URL, Open Graph and Twitter cards with a generated share image, one `<h1>`, `lang="en"`, `en_IN` locale, `max-image-preview:large`.

**Structured data (JSON-LD):** Organization, WebSite and a free browser game (WebApplication + VideoGame) with FAQ on the home page; Article + Breadcrumb + FAQ on each guide. There are no fake ratings or reviews: never add them, search engines penalise invented ones.

**Technical:** `sitemap.xml` with real last-modified dates, `robots.txt`, `llms.txt` (a plain summary for AI assistants), a web manifest, an SVG icon, security headers, gzip, and `X-Robots-Tag: noindex` on player-only pages (room, profile, store, admin and so on) so they never show in search.

## What you must do (about 30 minutes, once)

1. **Google Search Console** (search.google.com/search-console). Add a **Domain** property for `ludomania.in`. It asks you to add a TXT record in your DNS: do that where you manage the domain, then click Verify.
2. In Search Console, open **Sitemaps** and submit `https://ludomania.in/sitemap.xml`. Then use **URL inspection** on `https://ludomania.in/` and the five guide URLs, and click **Request indexing**.
3. **Bing Webmaster Tools** (bing.com/webmasters). Use **Import from Google Search Console**, which verifies the site and submits the sitemap in one step.
4. Check that `https://ludomania.in/robots.txt`, `/sitemap.xml` and `/llms.txt` open in your browser, and that `http://` and `https://www.` both redirect to `https://ludomania.in` (the Caddy setup does this).
5. Test the share preview by pasting `https://ludomania.in` into WhatsApp or Telegram, and run the page through **PageSpeed Insights** and the **Rich Results Test** (search.google.com/test/rich-results). Fix anything marked as an error.
6. Optional: if you prefer meta-tag verification, put the code in `.env` as `GOOGLE_SITE_VERIFICATION=...` (and `BING_SITE_VERIFICATION=...`), then rebuild the web image with `docker compose up -d --build`.

## What moves rankings after launch (the code cannot do this for you)

SEO for a new site mostly comes down to time and links.

- **Backlinks.** Share the site on communities where Ludo players are: Reddit (r/WebGames, r/Ludo, r/IndiaGaming), Product Hunt, Indie Hackers, Hacker News "Show HN", gaming Discords, WhatsApp and Facebook family groups. List it in free web-game directories. One good link from a real site is worth more than anything on the page.
- **Content.** Add a new guide every few weeks aimed at a question people really search (for example "Ludo rules in Hindi", "Ludo for 2 players", "history of Ludo", "Ludo vs Pachisi"). Write for people first. Longer, accurate pages beat thin ones, and do not copy text from other sites.
- **Hindi and regional pages.** Much of the Ludo audience searches in Hindi. A Hindi version of the rules page (`/hi/how-to-play-ludo` with `hreflang`) is the next biggest opportunity.
- **Social profiles.** Create YouTube, Instagram and X accounts named Ludomania, and link the site from them. Short clips of funny captures are good fuel for sharing.
- **Speed and mobile.** Most players are on phones. Watch Core Web Vitals in Search Console after a few weeks, and keep images small.
- **Be patient.** A new domain usually needs weeks before it ranks for anything competitive. Check Search Console's Performance report weekly to see which searches bring people, and write more of what works.

## Things that would hurt, so avoid them

- Do not buy links or use "SEO packages" that promise rankings.
- Do not copy another Ludo site's text, and do not use another company's trademark ("Ludo King", "Ludo Star") in titles or page text.
- Do not add the player-only paths to the sitemap, and do not remove the `noindex` header from them.
- Do not change a page's URL once it is indexed. If you must, add a redirect.
