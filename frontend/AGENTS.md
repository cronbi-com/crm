# AGENTS.md — sales-partner-web

Binding rules for every human and AI agent (Claude, Codex, others) working in this repository.
Read this file fully before any change. Then read `docs/plan/03-FRONTEND_PLANI.md`,
`docs/plan/01-ESNEKLIK_MODELI.md` and `docs/plan/04-TEST_VE_KALITE_PLANI.md`.

## 1. What this app is

- **Sales Partner** SaaS panel frontend: partners see their earnings (hakediş), the owner (Murat Bey)
  manages partner types, rule sets, period close, payments, tax and profitability.
- 100% headless: the app talks only to an HTTP API. **No business calculation in the frontend.**
  Commission math lives on the server. The frontend renders server data, server-provided
  JSON Schemas and server-provided explanation traces.
- Until the Frappe backend exists, the API is served by **MSW mocks** built from the 19ekim
  simulation (`veri/simulasyon/`). Mock data must be visibly labelled in the UI as
  "Örnek veri" (sample data). Never present sample data or simulated AI as live.

## 2. Stack (do not change without an ADR in `docs/kararlar/`)

- React + TypeScript (strict, no `any`), Vite.
- Ant Design (antd) + `@ant-design/pro-components` for business/CRUD UI,
  `@ant-design/x` for agent surfaces, X Cards for structured agent cards.
  Pin exact versions in `package.json`. Verify compatibility of antd, pro-components and
  `@ant-design/x` with each other before pinning.
- TanStack Query for server state. TanStack Router (typed routes and search params).
- i18next + react-i18next. Default and only shipped language: Turkish (`tr`). Keys in English,
  values in Turkish. One namespace file per feature: `src/ceviri/tr/<feature>.json`.
- API client types generated from `api/openapi.yaml` (OpenAPI 3.1, contract first).
- Tests: Vitest + Testing Library, Playwright (Chromium + WebKit only, **never Firefox**),
  axe-core.
- Package manager: npm. Commit `package-lock.json`.

## 3. Architecture

- MVVM per screen: `View` (`*.tsx`, draws only) ← `ViewModel` hook (`use*.ts`, state + actions,
  unit-tested) ← `Model` (generated API client + TanStack Query hooks in `src/baglanti/api/`).
- Ports & adapters: `src/baglanti/oturum/` (auth port; adapters: `frappeSession`, later
  `keycloak`), `src/baglanti/api/`, `src/baglanti/asistan/` (assistant/MCP port).
  Screens never import an adapter directly.
- Component catalog `src/katalog/`: the only approved building blocks. Every catalog part has a
  stable id, purpose, props schema, phone and desktop presentation, a11y notes and a story/test.
  AI surfaces may only render catalog parts (declarative spec), never generated JSX/HTML/CSS.
- Schema-driven forms: `src/katalog/semaForm/` maps JSON Schema field types to antd controls.
  New partner type fields or rule blocks must need **zero** frontend code.
- Feature folders `src/ozellik/<feature>/` are isolated. A feature may import from
  `src/katalog`, `src/tasarim`, `src/baglanti`, `src/uygulama/hooks` and its own folder only.
  Never import another feature's internals. Boundary rule is enforced by lint.

## 4. URL rules

- Turkish, lowercase, ASCII (`ag`, `odemeler`), paths name places not actions.
- Month as `2026-11` in the URL; display "Kasım 2026".
- Filters in search params (`?tur=cozum-ortagi&durum=bekliyor`). Every URL shareable,
  back button always returns to the previous screen.
- Same URL for every role; data scope comes from the server.
- Route table is defined once in `src/uygulama/adresler.ts`. Do not add routes elsewhere.

## 5. Visual and comprehension rules (MUST)

The product test: a reader who needs support while reading must understand each screen at a
glance, and the owner must grasp the first viewport in 5 seconds.

- Every screen answers: Where am I? What does it tell me? What should I do now?
- **Light page, dark sections**: the page is light; at most one primary dark section per
  screen (answer block, decision queue, assistant result card). Implement dark sections with a
  nested antd `ConfigProvider` (dark algorithm) fed by our own tokens. No global dark mode toggle.
- **Contrast**: body text ≥ 7:1, large headings ≥ 4.5:1, control boundaries ≥ 3:1, measured
  separately in light and dark sections. Brand yellow is never body text on white.
- Font: **Roboto** first in every font-family list (owner decision of 22 December 2026, replaces
  Outfit; it covers the app, e-mails and PDF documents; self-hosted WOFF2, 400/500/600, Latin
  Extended). Body text ≥ 16 CSS px, every readable text ≥ 14 CSS px. Never shrink text to fit.
- All visual values from central semantic tokens in `src/tasarim/tokenlar.ts`, fed to antd theme
  and CSS variables from one source. Library defaults are not design decisions.
- Touch target ≥ 44×44 CSS px (48×48 on coarse pointer). Hit area and visual size are
  separate tokens.
- **Focus: an enclosing focus ring/outline/box-shadow around an element is forbidden** in all
  normal themes, for every input method. Show keyboard focus with one non-enclosing indicator
  (e.g. a straight bar under the element). Visible focus mode turns on only with Tab/Shift+Tab,
  turns off on pointerdown/touchstart. Only exception: under `forced-colors: active` with
  keyboard mode on, `:focus-visible` may use `outline: 2px solid CanvasText`.
  Focus is distinct from selected state. Never remove keyboard focus without an alternative.
- **No coloured accent stripe on the edge of a rounded box.** If a straight accent line is used,
  the corners it touches must be square.
- Do not wrap everything in cards/borders; separate with spacing and surface hierarchy.
- **No box inside a box** (owner decision, 19 November 2026). A tinted, bordered or rounded+shadowed
  surface (card, tile, chart card) never sits inside another such surface. Inside a card, separate
  content with spacing, headings, hairlines and typography. The catalog `Grafik` takes
  `yuzey="yok"` when it is inside a card.
- **AI-first genetics and master inheritance** (owner decision, 19 November 2026). Every catalog part
  carries the AI contract (`src/katalog/ai/`): its definition has an `ai` section (meaning, default AI
  actions, whether the assistant may render it, data schema, streaming) and its root spreads
  `aiOznitelikleri(...)` from an optional `ai` prop (record, topic, producer, data time, allowed actions).
  The shell `AiKatmani` gives every such part the same AI behaviour.
  Use Ant Design X 2 first. Where it is not enough, write a TypeScript component, but always as a
  master part in `src/katalog/` that features inherit; features never style or rebuild these parts.
- **AI button and triple bar** (owner decision, 19 November 2026). The AI entry of every field is the
  master `AiDugmesi`: a round yellow button with the animated robot from the master `AiKarakteri`
  (the assistant bar uses the same mascot). It opens the master `AiEylemCubugu` in `uclu` mode with
  exactly three actions side by side: "Açıklayın", "Asistana sorun", "Rapor oluşturun". Desktop: a
  pill popover anchored to the button. Phone: a bottom sheet with three equal buttons. "Rapor
  oluşturun" opens the master `RaporPaneli` (summary, tab 1 "Grafik", tab 2 "Tablo" with the same
  data, numbered cause and effect pairs, sources) fed by `GET /rapor/{nesne}/{kimlik}`. Records do not
  open a bar on hover. Alt+Enter on a focused record and a touch long-press open the same bar.
  `ozetle` and `taslak` stay in the type for old records, but default AI actions are only
  `acikla`, `sor` and `rapor` (enforced by `npm run denetim:katalog`).
- **AI button placement.** Each `tanim.ts` sets `ai.dugme` (`alan`, `satir`, `satirIci`, `aktar`, `yok`),
  checked by `npm run denetim:katalog`. An `alan` part puts one button right of its heading row via
  `aiAlani()` + `kapSinifi()` or `<AiBaslikSatiri>`. A `satir` part ends each row with
  `<AiDugmesi yer="satir">`. Amounts and tags (`satirIci`) draw none. Never place or style it locally.
- **Calm hover** (owner decision, 19 November 2026). Moving the pointer must never make the screen
  flicker, jump or teleport. Hover surfaces (tooltips, previews) open only after the pointer rests
  (hover intent, ~450 ms), stay while the pointer moves inside the same record, glide to a new record
  instead of jumping, never cover the record's own text, and leave slowly with an exit motion. Small state
  changes (hover colour, selection) use the short motion tokens, never instant swaps.
- **Concentric radii** (owner decision, 19 November 2026, Apple style). Nested rounded elements
  share a centre: inner radius = outer radius − the padding between them, minimum
  `--sp-yaricap-kucuk`. A container holding circles or pills is a pill itself (radius = inner
  radius + padding). Use `--sp-yaricap-ic` with `--dis-yaricap` and `--dis-dolgu`.
- **Motion carries the user between states** (owner decision, 19 November 2026). Selecting an item
  must not feel like a new page: keep scroll position and layout stable, and move the changed part
  in and out with the token easeInOut curve (slide or clip, not fade). Honour reduced motion.
- Each content type has its own distinct look: warning ≠ info (different icon, colour and the
  word "Uyarı"/"Bilgi"). Ordered tasks are numbered lists. Phone uses row lists, desktop uses
  tables (contained horizontal scroll, never page overflow, no mid-word breaks in headers/ids).
- Every number has a plain sentence next to it ("Bu ay 12.450 ₺ kazandınız.").
- Dates: day, month name, year, weekday: "30 Kasım 2026 Pazartesi". Never `30.11.2026`.
- One primary button per screen; button labels end with a verb ("Ayı kapatın").
- Branded antd Select, never the native OS dropdown.
- Motion: central tokens only, default `cubic-bezier(.65, 0, .35, 1)`, positive two-way
  durations, `prefers-reduced-motion` honoured, state/ARIA/focus update immediately, no
  `transition: all`.

## 6. Turkish text rules

All UI text is Turkish and must be plain: everyday words, subject first and verb last, one idea
per sentence, ~10 words for instructions and ~15 for explanations, no semicolons or em dashes,
no "-mektedir/-maktadır", address the user as "siz". Explain an unavoidable term the first time.
Say who does the action and put the condition before the action.
Run `node ~/.claude/skills/coding-standards/scripts/yalin-turkce-denetim.mjs <file>` on Turkish
docs when available; for `src/ceviri/tr/*.json` the repo script `npm run denetim:metin` runs
the same checks.

## 7. Mobile first, TDD first

- Build and accept every screen at **320 CSS px first**, then 360, 375, 390, landscape phone,
  tablet, 1024×768 and desktop.
- TDD: write the acceptance sentence, write the failing test (ViewModel unit test and a 320 px
  Playwright test), run it and see it fail, then implement. Bug fixes start with a failing test.
- Do not weaken checks, skip tests, or refresh visual baselines blindly.

## 8. Quality gates (`npm run kalite` must pass before any commit)

typecheck, eslint (incl. boundaries, no `console.log`, no `any`), prettier check, vitest,
i18n missing-key check, Turkish text check, contrast token check (7:1), focus-ring check,
motion token check, build. Playwright runs with `npm run test:e2e`.

## 9. Git rules

- Author and committer come from the machine's git config. **Never** add `Co-Authored-By`,
  "Generated with" or any AI/bot trailer. Never bypass hooks (`--no-verify`, `core.hooksPath`).
- Conventional commits with a short Turkish description, e.g. `feat(hakedis): ay ekranı eklendi`.
- Work only on your Pane's branch. Never push. Never rewrite `main`.
- Never commit secrets or real `.env` files.

## 10. Honesty

Report commands actually run and their results. A check that did not run is `not_run`.
Never claim a pass you did not observe.
