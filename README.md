# FRAMED

A free, open-source, mobile-first photography companion PWA.

**Find the shot. Develop the frame.**

## What it does

- Camera capture using the browser MediaDevices API.
- Local composition analysis: brightness, contrast, edge density and estimated horizon.
- Optional on-device object detection using Transformers.js and the public Xenova DETR model (downloaded on first scan; no inference API or API key).
- Three practical composition guide cards with viewfinder overlays.
- Photo import and capture.
- Non-destructive-style editing controls and film-inspired presets.
- Local photo library using IndexedDB.
- PWA installation and offline app shell.
- No account, paid API, backend, database or API key required.

## Important note about AI

The composition engine uses deterministic on-device image heuristics and optionally enriches suggestions with a locally executed DETR object-detection model through Transformers.js. Model weights are downloaded from Hugging Face on first use and inference runs on the user's device. This avoids paid inference APIs and photo uploads, but the first model load requires internet and may be slow on older phones. It detects common objects; it is not a vision-language model and does not understand every scene or provide professional-grade camera tracking.

## Run locally

Requirements: Node.js 18+.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Camera access generally requires HTTPS or localhost.

## Build

```bash
npm run build
npm run preview
```

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project**.
3. Import the `framed` GitHub repository.
4. Framework preset: **Vite**.
5. Build command: `npm run build`.
6. Output directory: `dist`.
7. Deploy. No environment variables are required.

The Vercel Hobby plan is intended for personal, non-commercial use. Check current provider terms and quotas before sharing widely or using commercially.

## Privacy

Photos are stored in the browser's IndexedDB on the current device. They are not automatically uploaded to a server. Clearing browser site data can remove locally stored photos, so export important images.

## License

MIT. See `LICENSE`.
