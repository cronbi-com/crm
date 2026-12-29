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
- Two home pages for every role (owner decision, 23 December 2026): `dashboard` (`/dashboard`,
  "İş nasıl gidiyor?") is the first menu item and the landing page after login; `bugun` (`/`,
  "Bugün ne yapmalıyım?") is the second. Both live in `src/ozellik/bugun`; the backend decides
  what each role sees and sends every sentence. Design note: `docs/tasarim/BUGUN-VE-DASHBOARD.md`.

## 5. Visual and comprehension rules (MUST)

The product test: a reader who needs support while reading must understand each screen at a
glance, and the owner must grasp the first viewport in 5 seconds.

- Every screen answers: Where am I? What does it tell me? What should I do now?
- **Two themes, no toggle** (owner request of 23 December 2026). The binding text is
  `docs/tasarim/TEMA.md`. The theme is light or dark. Standalone, the system preference decides
  (`prefers-color-scheme`). Inside the panel, the host decides: `html.dark` means dark. The switch is
  live and instant, with no reload and no cross-fade. `src/tasarim/temaSecimi.ts` writes
  `data-sp-tema` (on `html` standalone, on the module root and its overlay layer in the module).
  Every colour has a value in four regions (`acik`, `koyu`, `karanlik`, `karanlikKoyu`) in
  `tokenlar.ts`; components never write a colour.
- **Dark sections**: at most one primary dark section per screen (answer block, decision queue,
  assistant result card). Implement them with `KoyuBolum` (nested antd `ConfigProvider`, dark
  algorithm, our own tokens). In the dark theme a dark section is an elevated ink-blue surface, so it
  still stands out from the page. The quote document and e-mail previews stay paper white in both themes.
- **Contrast**: body text ≥ 7:1, large headings ≥ 4.5:1, control boundaries ≥ 3:1, measured
  separately in each of the four colour regions (light page, dark section, dark page, dark-theme
  dark section) by `npm run denetim:kontrast`. Brand yellow is never body text on white.
- **Ant Design colours**: antd derives its colours from seed colours, and derived colours escape
  the contrast gate. Every colour token read by an antd component we import is mapped explicitly,
  per colour region and from our own tokens, in `src/tasarim/antdRenkleri.ts`.
  `src/tasarim/antdRenkleri.test.tsx` renders every imported component and fails on an unmapped
  token. Non-text marks (select arrow, date icon, switch track) are ≥ 3:1. Every select shows the
  same option states (hover on the secondary surface, selected in the info tone).
- **"On-fill" colours** (`vurguUstuMetin`, `birincilUstuMetin`, `birincilUstuIsaret`) are readable
  only on their own fill. Write them in the rule that paints the fill, or in a rule under it; other
  elements use `color: inherit`, so the colour leaves together with the fill.
  `npm run denetim:kontrast` rejects an on-fill colour without its fill.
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
  A focusable region (scrolling table, tab panel) can be taller than the screen, so its bar sits
  inside its top edge. On a primary fill (selected tab) the bar takes the "mark on primary" colour.
  In keyboard mode the focused element is scrolled to the nearest edge with room for the bar.
  The shell's sticky bars carry `data-kabuk-cubugu`. `src/tasarim/odak/kaydirmaPayi.ts` is the one
  place that measures them and writes `scroll-padding` on the root, so a keyboard-focused control
  never sits under the top bar or behind the phone's bottom tabs. Never hard-code a bar height.
  `testler/e2e/odak-cizgisi.spec.ts` checks the bar on Chromium and WebKit (visible, ≥ 3:1).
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
  instead of jumping, never cover the record's own text, and leave with an exit motion. Small state
  changes (hover colour, selection) use the short motion tokens, never instant swaps.
- **Concentric radii** (owner decision, 19 November 2026, Apple style). Nested rounded elements
  share a centre: inner radius = outer radius − the padding between them, minimum
  `--sp-yaricap-kucuk`. A container holding circles or pills is a pill itself (radius = inner
  radius + padding). Use `--sp-yaricap-ic` with `--dis-yaricap` and `--dis-dolgu`.
- **Motion system** (owner decision, 23 December 2026, replaces the "slide or clip, not fade" rule of
  19 November). The binding text is `docs/tasarim/HAREKET.md`. Read it before touching motion.
  Two readable versions of one region are never on screen together. When one record replaces
  another in place, use the master `Gecis`: the old record leaves at once and the new one gets a
  short opacity enter. That is a text update under the owner's contract, not a departure from it.
  When a part appears or disappears in flow, use the master `Acilir`: positive duration both ways,
  reversible mid-flight, removed on the real end event (no timers). Layout size (`height`, `width`, `max-height`, grid tracks) and `clip-path` never animate;
  only `opacity` and `transform` move, colours and shadows only as feedback. No motion on first paint,
  no list or card stagger. Patterns live only in `src/tasarim/hareket.css` and are chosen with
  `data-gecis`; components do not write `@keyframes`. Durations: 120/100, 160/120, 220/160 ms.
  The skeleton waits 300 ms. `npm run denetim:hareket` and `testler/e2e/hareket.spec.ts` enforce this.
  A duration token is never multiplied. Decorative motion (AI mascot gestures, skeleton shimmer) is a
  short registered list in the gate and in HAREKET.md ("Süs hareketi"); ask the owner before adding one.
- **Motion carries the user between states** (owner decision, 19 November 2026). Selecting an item
  must not feel like a new page: keep scroll position and layout stable. How the changed part moves
  is set by the motion system above. Honour reduced motion.
- **Phone shell and overlays** (owner request of 23 December 2026). The binding text is
  `docs/tasarim/KABUK-320.md`. First acceptance screen: 320 × 480 CSS px (iPhone 4).
  - One sticky header row: screen name plus the compact assistant entry. The screen name is drawn
    once: when the page `h1` equals the shell title (`useKabukBasligi`), `SayfaBasligi` keeps the
    `h1` in the DOM but does not draw it. Never add a second visible title on the phone.
  - Without the sample strip the first content block starts at about y = 200 or higher up, and
    fixed plus sticky bars take at most 30% of the height. Short screens (`max-height: 420px`) get
    slimmer bars. `testler/e2e/kabuk-320.spec.ts` enforces the numbers.
  - Every `Drawer` follows the one contract in `src/tasarim/katman.css`: title left, 44 px close
    control, body scrolls, the primary action sits in the pinned footer, one inset
    (`--katman-kenari`, the page gutter on phones), safe areas and the on-screen keyboard
    (`gorunenAlan.ts`). Components do not restyle drawer padding or the close control. A form in a
    sheet submits from the footer (`SemaForm gonderYeri="disari"`); a failed submit scrolls to and
    focuses the first invalid field. The phone/desktop switch of the contract comes from the
    generated `--sp-katman-*` variables at `yerlesim.masaustuEsigi`, the same token as
    `useYerlesim`: never write an `em` breakpoint for something tied to the layout switch.
    The keyboard inset is written only on open bottom sheets, never on the root.
  - A select popup must fit the free space and never cover its trigger (`acilirYerlesimi.ts`).
    It reads the real row height (48 px on coarse pointers) and re-measures while open.
    Sticky shell bars carry `data-kabuk-cubugu`. Root `scroll-padding` for those bars is transient
    (`odak/kaydirmaPayi.ts`): a persistent value makes the page jump when a bar control takes focus.
  - Tab and segmented strips wrap when they do not fit (`useSarma`). Never clip or shrink them.
  - Touch-only behaviour is tested with `test.use({ hasTouch: true })`: both engines then report
    `(pointer: coarse)`. Screen-only clipping lives in `@media screen` so that print keeps the title.
  - Hit area and visible size are separate: a dense-row link keeps its text height and gets a
    44 px hit area with a pseudo-element. Locally defined CSS variables do not use the `--sp-`
    prefix: that prefix belongs to the generated tokens.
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
- Edit and delete sit in one place on every CRM record page: `KayitYonetimi`, in the top card beside
  the record name. On a phone they are visible without scrolling. List rows use `SatirIslemleri`.
  When an action is not possible, the reason and the next step are written in its place (`engel`).
  Do not add a second edit or delete button elsewhere, and do not build another confirm window:
  call `silmeIste` from `src/ozellik/crm/ortak/silme/depo.ts`. The window shows the server's
  `silme-onizleme` answer first. A blocked delete shows the reason instead of the button.
  Gate: `testler/e2e/kayit-silme.spec.ts`.
- A form that edits an existing record keeps its values and `surum` together from the moment it opens.
  Use `useAcilisKaydi` and pass `acilis` to `FormCekmecesi`. Never send the record's live `surum`:
  a background refetch would silently overwrite someone else's change.
  Gate: `src/ozellik/crm/ortak/eskiKayit.test.tsx`.

## 6. Turkish text rules

All UI text is Turkish and must be plain: everyday words, subject first and verb last, one idea
per sentence, ~10 words for instructions and ~15 for explanations, no semicolons or em dashes,
no "-mektedir/-maktadır", address the user as "siz". Explain an unavoidable term the first time.
Say who does the action and put the condition before the action.
Run `node ~/.claude/skills/coding-standards/scripts/yalin-turkce-denetim.mjs <file>` on Turkish
docs when available; for `src/ceviri/tr/*.json` the repo script `npm run denetim:metin` runs
the same checks.

## 7. Mobile first, TDD first

- Build and accept every screen at **320 × 480 CSS px first** (iPhone 4; owner decision of
  23 December 2026), then 360, 375, 390, landscape phone, tablet, 1024×768 and desktop. Height
  counts: sticky bars, drawers, modals and select lists must fit or scroll inside 480 px.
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
