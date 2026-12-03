# Astro Starter Kit: Blog

```sh
npm create astro@latest -- --template blog
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

Features:

- ✅ Minimal styling (make it your own!)
- ✅ 100/100 Lighthouse performance
- ✅ SEO-friendly with canonical URLs and Open Graph data
- ✅ Sitemap support
- ✅ RSS Feed support
- ✅ Markdown & MDX support

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
├── public/
├── src/
│   ├── components/
│   ├── content/
│   ├── layouts/
│   └── pages/
├── astro.config.mjs
├── README.md
├── package.json
└── tsconfig.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

The `src/content/` directory contains "collections" of related Markdown and MDX documents. Use `getCollection()` to retrieve posts from `src/content/blog/`, and type-check your frontmatter using an optional schema. See [Astro's Content Collections docs](https://docs.astro.build/en/guides/content-collections/) to learn more.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Check out [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

## Credit

This theme is based off of the lovely [Bear Blog](https://github.com/HermanMartinus/bearblog/).

## Referral landing page (`/get-started`)

A link-only page for referred prospects: a short form, then Rich's Calendly. It is `noindex` and not in the sitemap.

- **Partner links:** `https://www.aquifergrowth.com/get-started?ref=<code>`. The code is read from `ref` (or `utm_source`), kept for the browser session, sent with the submission as "Referral Code", and passed to Calendly as `utm_source`. No code means `none`. A new partner only needs a new code.
- **Page:** `src/pages/get-started.astro`. The Calendly link is the `CALENDLY_URL` constant at the top; set it to an empty string and step 2 falls back to "our team will reach out within one business day".
- **Form backend:** the site is static, so the form posts to `/api/referral-intro`, handled by `worker/referral-intro.js`. Submissions are emailed with the subject prefix `[Referral Intro Form]`.
- **Configuration:** who gets every submission is `REFERRAL_NOTIFY_TO` in `wrangler.toml`. Everything else is set in Cloudflare: open the `ag-website-git` Worker, then Settings, then Variables and Secrets, and add each one as a Secret so a deploy never wipes it. Do not also add `REFERRAL_NOTIFY_TO` there, because a name defined in both places makes the deploy fail.

| Name | Required | What it does |
|---|---|---|
| `RESEND_API_KEY` | yes | Sends the notification email through Resend. |
| `REFERRAL_NOTIFY_TO` | set in `wrangler.toml` | Comma-separated addresses that get every submission. Currently Rich. |
| `REFERRAL_PARTNER_EMAILS` | no | JSON map of code to address, e.g. `{"jay":"jay@example.com"}`. A partner only gets submissions carrying their own code. |
| `REFERRAL_FROM_EMAIL` | no | Sender on a domain verified in Resend. Defaults to `AquiferGrowth Referrals <referrals@aquifergrowth.com>`. |
| `REFERRAL_WEBHOOK_URL` | no | The web app URL of the lead log script. Each submission is added as a row on the AquiferGrowth tab of the "Aquifer Referral Leads" Google Sheet. |

Until `RESEND_API_KEY` (or the webhook) is set, the form shows an error and offers the visitor the calendar directly.

**Lead log.** `integrations/referral-log.gs` is the Google Apps Script behind the sheet. It is pasted into the sheet under Extensions, then Apps Script, and deployed as a web app (execute as you, access for anyone). The AquiferCFO Webflow site posts to the same URL and lands on its own tab. After editing the script, create a new deployment version or the old code keeps running.

A successful submission answers with the state of each channel, for example `{"ok":true,"email":"ok","sheet":"ok"}`. `off` means that channel is not configured and `failed` means it was tried and did not work.

## Video testimonials

Video testimonials are driven by one file, `src/data/videoTestimonials.json`. The section is already placed on `/testimonials` (directly under the hero) and in the homepage "Trusted by Modern Operators" section, and it renders nothing until an entry is published.

To add a video:

1. Put the video and a poster image in `public/videos/`, for example `public/videos/client-name.mp4` and `public/videos/client-name.jpg`. Keep each file under 25 MB, which is Cloudflare's limit per file. For anything larger, host it on YouTube or Vimeo and use that link instead.
2. Copy the template entry in `src/data/videoTestimonials.json`, fill it in, and set `"published": true`.

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Any unique label. |
| `published` | yes | `true` to show it. Entries without a `video` never show. |
| `name`, `role`, `company` | name only | Shown beside the video. |
| `quote` | yes | One or two sentences pulled from the video. |
| `video` | yes | A path such as `/videos/client-name.mp4`, or a YouTube or Vimeo link. |
| `poster` | recommended | Still frame shown before play. YouTube links fall back to YouTube's thumbnail. |
| `aspect` | no | `16:9` (default), `9:16` for a phone recording, `1:1` or `4:5`. |
| `duration` | no | Shown on the poster, for example `1:24`. |
| `captions` | no | A `.vtt` captions file for self-hosted video. |
| `date` | no | `YYYY-MM-DD`. With a poster, it also publishes video details to search engines. |
| `showOnHomepage` | no | `true` to also show it on the homepage. |

The first published entry is the large dark feature block. Any further entries appear as cards in a grid beneath it on `/testimonials`. The homepage only ever shows the first one flagged for it.
