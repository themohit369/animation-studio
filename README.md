# Animation Studio

A local-first animation workstation that runs in the browser: 2D character
rigging, frame-by-frame drawing, 3D and hybrid staging, storyboard tools,
audio tracks, and a shared asset library. Projects are stored locally in
your browser — no account and no server required.

## Features

- **2D rigging** — pose a character rig with keyframes on a timeline
  (select, drag, copy/paste, duplicate and delete keyframes), with
  undo/redo across the whole document.
- **2D canvas** — draw frame by frame alongside the rig.
- **3D & hybrid staging** — place 3D objects and a camera in the scene and
  composite them with the 2D rig.
- **Storyboard** — plan shots as cards tied to real timeline ranges; open a
  shot to jump the playhead to its first frame.
- **Audio** — import audio tracks with waveform, volume, mute and trim.
- **Export** — render the full timeline to video (rig + 2D + 3D composite
  with mixed audio) or export a PNG sequence. A single frame can also be
  exported as PNG for painting in Krita and re-imported as an asset.
- **Shared asset library** — keep reusable assets and characters in one
  place across projects.
- Light theme by default, dark theme optional.

## Run locally

Prerequisites: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

No API key or `.env` file is needed.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Run the TypeScript checker |
| `npm test` | Run the automated tests |
| `npm run verify` | Type-check, test and build in one go |

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS and Three.js.

## Project data

Projects and settings live in your browser's local storage. Corrupt or
partially invalid saved data is quarantined with the raw data preserved, so
a bad save cannot silently overwrite your work.

## Status

Early, actively developed prototype. Desktop builds for Windows and macOS
are planned; for now it runs as a local web app.
