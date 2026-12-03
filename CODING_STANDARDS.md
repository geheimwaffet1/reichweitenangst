# Coding Standards

Judgement-call standards enforced during `/code-review`. Mechanical checks live in `scripts/check.sh`.

## Module boundaries

- Keep domain modules (`js/domain.js`, `js/*-domain.js`, `js/format.js`, `js/cities.js`) pure and free of DOM, `window`, or network access so they run directly in both browser and `node --test`.
- Keep external browser APIs (Leaflet in `js/map.js`, Open-Meteo and Geolocation in `js/app.js`) isolated in thin adapter layers.
- Keep shared formatters in `js/format.js` and shared calculation/search helpers in `js/domain.js` as the single source of truth instead of duplicating them across views.

## Zero-build & static hosting

- Serve native HTML, CSS, and browser ES modules without introducing a bundler, runtime backend, or third-party package dependency unless justified by a new ADR in `docs/adr/`.
- Keep all vehicle catalog data generated offline via `scripts/build-data.rb` and delivered statically as `data/ev-models.json` (see `docs/adr/0001-statische-datenpipeline-statt-backend-datenbank.md`).

## Testing

- Test observable external behaviour through public module interfaces (`node --test test/*.test.mjs` and `ruby test/build_data_test.rb`).
- Keep domain and UI logic tests independent of internal CSS class names, HTML markup regexes, or Leaflet/DOM mocks. Static crawler/SEO contract tests that directly inspect raw HTML, meta tags, or JSON-LD files are the explicit exception under the zero-build setup.

## Domain vocabulary & honest data

- Use the canonical terms from `GLOSSARY.md` consistently in UI copy, identifiers, and documentation, avoiding listed synonyms.
- Represent missing vehicle specs (such as unknown DC charging power or `Eigenes Fahrzeug` defaults) honestly as `null` so fallback UI triggers rather than fabricating values.
