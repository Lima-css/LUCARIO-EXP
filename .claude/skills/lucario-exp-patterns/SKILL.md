---
name: lucario-exp-patterns
description: "Use when working in LUCARIO-EXP, especially before editing the Laraigo panel, its animations, templates or OCR, testing changes, or committing."
metadata:
  version: "1.0.0"
  source: local-git-analysis
  analyzed_commits: "114"
---

# LUCARIO-EXP Patterns

## Commit conventions
- `docs/COMMIT_CONVENTION.md` asks for English, imperative subjects. History is mixed (recent commits are in Spanish; few use `feat:`/`fix:`). Follow the document.
- Work on branch `PRUEBAS`. Commit and push only when asked.

## Architecture
- Manifest V3. `src/content/` (panel: `content.js`, `styles.css`), `src/bridges/` (page and SAC bridges), `src/background/`, `src/toa/`, `ocr/`, `simulador/`.
- Most changed files: `src/content/content.js`, `src/content/styles.css`, `ocr/engine.js`, `manifest.json`.

## Animations
- CSS only, at the end of `src/content/styles.css`; reuse `lcRowIn` and `cubic-bezier(.32,.72,0,1)`, 0.25–0.35 s.
- Always include a `prefers-reduced-motion: reduce` override.
- Rules inside the panel need `#lc-template-assist` specificity.
- Do not measure the widget with `getBoundingClientRect` while it is being transformed.

## Testing
- `node --check` on every edited JavaScript file.
- Try the case in `simulador/simulador.html` with fictitious data (see `docs/PRUEBAS.md`). Never send messages or close real tickets.
- The simulator replaces `page-bridge.js`, so bridge changes must be tried in Laraigo.

## Security
- Never copy keys, tokens or customer data into code, logs or commits.
- Treat chat text, image URLs and SAC HTML as untrusted input.
