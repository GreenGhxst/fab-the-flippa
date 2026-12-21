# Fab the Flippa — Streaming, Analytics, Merch & PWA Hub

An installable Progressive Web App (PWA) built with Node.js, Express, and built-in SQLite (`node:sqlite`) for streaming and downloading music and videos, tracking audience & conversion analytics, selling merch across five retail categories, and saving a home-screen shortcut on Android and iOS.

## Features

- **Music & Video Vault**: HTTP `Range` (`206 Partial Content`) audio & HD MP4 video streaming, WebVTT captions, expandable transcripts, sticky audio player bar, and tracked direct downloads (`/api/releases/:id/download`).
- **Creator Success Analytics Dashboard**: Tracks total plays, completion rate, downloads, unique audience reach, visit frequency (`1x`, `2–4x`, `5+x`), returning listener %, home-screen shortcut vs browser share %, device/referrer breakdowns, daily SVG trends, release performance, and retail funnel conversion.
- **Creator Upload & Merch Studio**: Protected behind studio passcode sign-in (starter passcode: `FLIPPA2026` — change it in Settings or via `/api/auth/passcode`). Upload new audio/video drops with cover art, toggle free downloads, and add retail items.
- **Retail Merch Store (5 Categories)**: Clothing, Event Tickets, Apps, Drum Kits & Sample Packs (with inline audio previews), and Courses & Tutorials.
- **Modular Checkout ("Wired for Checkout TBD")**: Pre-wired checkout adapter (`server/checkout-provider.js`) currently running in Inventory Reservation Mode while ready to connect Stripe, Square, or Shopify Storefront.
- **Android & iOS Home-Screen Shortcut**: Full `manifest.webmanifest`, `sw.js` service worker, native `beforeinstallprompt` install flow on Android/Chromium, and guided **Share → Add to Home Screen** sheet on iOS Safari.

## Quick Start

Requires **Node.js 22+** (uses built-in `node:sqlite`).

```bash
npm install
npm start
```

The server starts on `http://localhost:3456` (or `PORT` env var) and automatically initializes and seeds `data/fabflippa.db` on first boot.

## Running Tests

```bash
node --test --no-warnings=ExperimentalWarning server/smoke.test.js
```

## Deploying Live (Required for iOS & Android Home-Screen Install)

To let fans install the app onto iOS and Android phones directly from your link, deploy this repository to any Node.js 22+ host with **HTTPS** enabled (e.g., Google Cloud Run, Railway, Render, or Fly.io):

- Set `SESSION_SECRET` to a strong random string in your host environment variables.
- Mount persistent storage for `/app/data` (SQLite) and `/app/storage` (uploaded audio/video/images) if you publish new drops from the Creator Studio in production.
- Change the starter Creator Studio passcode (`FLIPPA2026`) immediately after signing in.
