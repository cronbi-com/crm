# P0 — Foundation (blocking; every other package starts from your result)

Agent: Claude. You alone create the shared foundation. Other packages start only after your
branch is merged into `main`, so finish completely and keep it stable. Use 10+ parallel
subagents (scaffold, tokens/theme, focus system, motion, fonts, router, i18n, API contract,
fixture generator, MSW, catalog parts, test infra, quality scripts, stories).

## You own

Everything in the repository except `docs/plan/` and `veri/`.

## Deliver

1. **Scaffold**: Vite + React + TypeScript strict, npm, ESLint 9 flat config (with an
   import-boundary rule enforcing `AGENTS.md` §3, no `console.log`, no `any`), Prettier,
   Vitest + Testing Library + happy-dom/jsdom, Playwright (projects: Chromium and WebKit only;
   devices/widths 320, 360, 375, 390, 844×390 landscape, 768×1024, 1024×768, 1440×900),
   axe-core. Pin exact, mutually compatible versions of antd, @ant-design/pro-components,
   @ant-design/x (and the X Cards package if separate) after checking peer dependencies with
   `npm view`. Record the chosen versions and why in `docs/kararlar/0001-yigin.md`.
2. **Design tokens** `src/tasarim/`: one semantic token source (colour sets for light page and
   dark section, status colours with distinct warning/info/success/error, typography scale with
   body 16 px and floor 14 px, spacing/gutter/gap tokens per the density table in the plan,
   radius, hit-area tokens 44/48, motion tokens with `cubic-bezier(.65,0,.35,1)`), exported to
   both the antd theme and CSS variables. A `KoyuBolum` component (nested ConfigProvider, dark
   algorithm, our tokens). Outfit self-hosted WOFF2 (400/500/600, Latin Extended; verify the
   font licence is OFL and record it). Brand: neutral high-contrast base with an iStoc yellow
   accent usable only as fill or on dark sections; project brand selected by host
   (`istoc` default, `segika` second) via a token pack.
3. **Focus system** `src/tasarim/odak/`: central keyboard-mode state (on only via Tab/Shift+Tab,
   off on pointerdown/touchstart), a non-enclosing focus indicator applied through tokens to all
   antd components (override antd's default outline/box-shadow focus styles), the forced-colors
   exception exactly as in `AGENTS.md`. Tests that FAIL on any enclosing ring and FAIL on
   invisible keyboard focus.
4. **App shell** `src/uygulama/`: providers (QueryClient, i18n, theme, router), route table
   `adresler.ts` with **every** route from the plan (partner and `/yonetim` routes, plus
   `/giris`, 403, 404, 500), each route lazy-loading `src/ozellik/<feature>/index.tsx`.
   Create every feature folder with a placeholder page that already shows its Turkish title and
   the question it answers, so later packages only replace the placeholder. Phone shell (top
   title + role, bottom 4 tabs: Bugün, Hakediş, Ağım, Daha fazla) and desktop shell (left nav,
   top workspace identity + project + month scope bar, main canvas, optional right inspector,
   run strip slot, decision-queue slot, intent-surface slot) chosen by available space, sharing
   one semantic core. A visible "Örnek veri" banner when the mock API is active.
   Formatters `src/uygulama/bicim/`: TL amount, percent, "30 Kasım 2026 Pazartesi" dates,
   "Kasım 2026" months, with tests.
5. **API contract** `api/openapi.yaml` (OpenAPI 3.1) split into `api/paths/<domain>.yaml` and
   `api/schemas/<domain>.yaml` for domains: `oturum, ozet, hakedis, ag, musteriler, baglantilar,
   odemeler, belgeler, profil, yonetim, ortaklar, turler, kurallar, senaryolar, karlilik, vergi,
   asistan, sema`. Define the core schemas (Ortak, OrtakTuru with JSON Schema fields, KuralSeti
   with versions and blocks, KuralBlogu with config schema, HakedisSatiri with trace steps,
   Ay, AyKapanisi with states, OdemeTalebi, VergiProfili, Musteri, Baglanti, AgDugumu, Karar,
   Senaryo, KarlilikSatiri, Oturum with roles) and the main endpoints from
   `docs/plan/02-BACKEND_PLANI.md`. Generate TypeScript types (`openapi-typescript`) into
   `src/baglanti/api/tipler.ts` with an `npm run api:tipler` script; lint the spec with Spectral.
6. **Fixtures and mocks**: `scripts/fixtur-uret.mjs` turning `veri/simulasyon/veri2.json`,
   `plan2_hakedis.csv` and `ozet2.json` into `src/baglanti/api/mock/veri/*.json`
   (partners, types incl. the 4 types with their rule sets from the 19ekim plan, customers,
   payments, commission lines with trace, kadrolu salary/prim, free-usage rewards, monthly
   summaries, a few decisions and payment requests). MSW setup with one handler file per domain
   (`src/baglanti/api/mock/<domain>.ts`, each exporting an array, some empty for later
   packages), a mock session with switchable roles (Sahip, Muhasebe, Operasyon, Ağ lideri,
   Ortak) for development, and server-side-style scoping so a partner only receives own data.
7. **Ports and adapters**: `src/baglanti/oturum/` auth port with a `frappeSession` adapter
   skeleton and a typed interface ready for a later `keycloak` adapter; `src/baglanti/asistan/`
   assistant port (interface only).
8. **Catalog** `src/katalog/`: the base parts every screen needs, each with stable id, props,
   phone/desktop behaviour, test and story: SayfaBasligi, CevapBolumu (dark answer block),
   TutarCumlesi (number + plain sentence), NumaraliAdimlar, UyariKutusu, BilgiKutusu (visually
   distinct), SatirListesi (phone) / VeriTablosu (desktop, contained scroll, min column widths)
   pair from one data model, BosDurum, HataDurumu, YukleniyorDurumu, AnaDugme, IkincilDugme,
   MarkaliSecim (antd Select), TarihMetni, AyMetni, DurumEtiketi, IzAdimlari (trace steps),
   KararKarti, and `semaForm/` (JSON Schema → antd Form, string/number/integer/boolean/enum/
   date/array/object, validation messages in Turkish).
9. **Quality scripts**: `npm run kalite` running typecheck, eslint, prettier check, vitest,
   i18n missing-key check (`scripts/ceviri-denetim.mjs`), Turkish text check for
   `src/ceviri/tr/*.json` (`scripts/metin-denetim.mjs`, porting the main rules: sentence length,
   semicolons, em dash, -mektedir, numeric dates), token contrast check ≥ 7:1 for text pairs in
   both light and dark sets (`scripts/kontrast-denetim.mjs`), motion token check, build.
   `npm run test:e2e` for Playwright. A GitHub Actions workflow file running the same gates
   (do not push it anywhere).
10. **Docs**: `README.md` (Turkish, plain: how to install, run, test), `docs/kararlar/` ADRs for
    stack, router, mock strategy, focus system, mixed light/dark sections.

## Acceptance

- `npm ci && npm run kalite && npm run test:e2e` all pass; record outputs in your status file.
- Every route opens at 320 px with no page horizontal overflow, its Turkish title visible.
- Contrast and focus tests run and pass (and you have shown them failing on a bad sample).
- Placeholders exist for every feature so other packages never edit shared files.

## Feature folder names (fixed; other packages rely on them)

`src/ozellik/` must contain exactly these folders, each with `index.tsx` placeholder:
`bugun, hakedis, ag, musteriler, baglantilar, odemeler, belgeler, profil, yardim, giris, hata,
yonetim-ozet, yonetim-kararlar, yonetim-ay-kapanisi, yonetim-odemeler, yonetim-vergi,
yonetim-ortaklar, yonetim-turler, yonetim-senaryolar, yonetim-karlilik, asistan`.
Each feature has its own translation file `src/ceviri/tr/<feature>.json` (create them, with the
placeholder texts), registered by the i18n setup automatically (glob import), so packages never
edit the i18n setup.
The shell exposes slots (`IntentSurfaceSlot`, `RunStripSlot`, `KararKuyruguSlot`,
`InspectorSlot`) that the `asistan` and `yonetim-kararlar` features fill through a registry
(`src/uygulama/yuvalar.ts`) without editing the shell.
