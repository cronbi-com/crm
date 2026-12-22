# R3. Scale architecture for the AI-first frontend

Research note, written 19 November 2026 (Thursday). Status: proposal, not a decision.
An ADR in `docs/kararlar/` is required before any item here becomes binding.

Scope: how to take the assistant from today's proof of concept (PoC) to a production,
multi-tenant, streaming, auditable agent surface. Everything is mapped to modules in this
repo and to a Frappe backend contract.

## 0. Reading guide and evidence labels

- **[repo]** fact read from this repository on 19 November 2026.
- **[web]** fact read from the cited URL on 19 November 2026.
- **[proposal]** a design recommendation. Not implemented. Not verified.
- **[verify]** a claim that needs a check against the installed version or a running system.

No command beyond reading files was run. No test, build or browser check was run for this
note (`not_run`).

## 1. Where the PoC stands today [repo]

| Area | Current state | File |
|---|---|---|
| Port | `AsistanPortu` with `oneriler()` and `sor()` returning `AsyncIterable<AsistanOlayi>`. Five events: `adim`, `metin`, `kart`, `kaynak`, `bitti`. Optional `AbortSignal`. | `src/baglanti/asistan/port.ts` |
| Event extensions | `sira`, `girdi`, `sonuc` on steps. `uretim` (`kural` / `yapay_zeka`) and `zaman` on `bitti`. Mode `sor` / `taslak` / `islem`. Read through type guards. | `src/baglanti/asistan/olaylar.ts` |
| Adapter | `httpAsistan` calls `POST /asistan/sor` (one JSON body) and replays it as ordered events. No real streaming. No fake progress. | `src/baglanti/asistan/uyarlayicilar/httpAsistan.ts` |
| Provider | React context, default HTTP adapter, test can inject a fake port. | `src/baglanti/asistan/saglayici.tsx` |
| Card catalog | 4 cards (`hakedis-aciklama`, `senaryo-karsilastirma`, `karar`, `kaynak`). Hand-written guards. A2UI v0.9 commands via `@ant-design/x-card` 2.10.0. Internal-path-only links (`icYolMu`). | `src/ozellik/asistan/kartlar/katalog.ts` |
| Run strip | `GET /asistan/isler` polled via TanStack Query. | `src/baglanti/asistan/isler.ts`, `src/ozellik/asistan/model/useCalismaSeridi.ts` |
| Slots | `niyet-yuzeyi`, `calisma-seridi` registered. `karar-kuyrugu` and `denetci` declared but empty. | `src/uygulama/yuvalar.ts`, `src/ozellik/asistan/yuvalar.ts` |
| Conversation store | In-memory, bound to `user|project|role`, wiped on change. Late answers to deleted messages are dropped. | `src/ozellik/asistan/model/konusmaDeposu.ts` |
| Code splitting | Per-profile entry files (`telefon.tsx`, `masaustu.tsx`, `index.tsx`) via `import.meta.glob`. Assistant panel is `lazy()`. | `src/uygulama/ozellikYukleyici.ts`, `src/ozellik/asistan/index.tsx` |
| Timeline UI | Ant Design X `ThoughtChain`, real tool steps only. | `src/ozellik/asistan/parcalar/AracAdimlari.tsx` |
| Auth | Frappe `sid` cookie, CSRF token in memory, Keycloak via server-side code exchange. | ADR 0007 |
| Tools | 4 narrow tools, no publish, pay or approve tool. Server enforces scope. Path A (server runs agent + MCP client) preferred. | ADR 0008 |

Small drift found: ADR 0008 §8 says `/asistan/isler` is not yet in the root OpenAPI and uses
a hand-written type. `src/baglanti/asistan/isler.ts` now uses the generated `Sema<'CalismaIsi'>`
type. The ADR text should be updated by its owner. This note does not edit it.

Gaps that block scale:

1. No streaming. The whole answer arrives as one body.
2. No run identity. A run cannot be resumed after reload, network loss or tab switch.
3. No human-in-the-loop (HITL) pause and resume inside a run. Approval only exists as a link card.
4. Validation is hand-written guards, not generated from the OpenAPI JSON Schemas.
5. No telemetry, no cost or rate-limit state, no offline state.
6. Card catalog is separate from the `src/katalog` registry. Two sources of truth.

## 2. Protocol landscape (current facts)

### 2.1 AG-UI [web]

Source: <https://docs.ag-ui.com/concepts/events>

- Event families: lifecycle (`RunStarted`, `RunFinished`, `RunError`, `StepStarted`,
  `StepFinished`), text (`TextMessageStart/Content/End`, `TextMessageChunk`), tool call
  (`ToolCallStart`, `ToolCallArgs`, `ToolCallEnd`, `ToolCallResult`, `ToolCallChunk`),
  state (`StateSnapshot`, `StateDelta` as JSON Patch, `MessagesSnapshot`), activity
  (`ActivitySnapshot`, `ActivityDelta`), reasoning (`Reasoning*`), special (`Raw`, `Custom`),
  subagent (`SubagentStarted/Finished/Error`).
- Lifecycle rules: every run starts with `RunStarted` and ends with exactly one of
  `RunFinished` or `RunError`. Start/Content/End triples share an id.
- HITL: `RunFinished` with `outcome: { type: "interrupt", interrupts: [...] }` pauses the run.
  The client resumes by starting a new run with a `resume` array answering every open interrupt.
- `THINKING_*` events are deprecated in favour of `REASONING_*`.

Implication: AG-UI is the best-documented shape for run lifecycle, tool-call streaming and
interrupts. Our port should be **AG-UI-aligned** but keep its own Turkish domain names and
stay the only thing screens see. Reasoning events must be dropped by the adapter (AGENTS.md
and the AI-first rules forbid showing private chain of thought).

### 2.2 A2UI [web]

Sources: <https://a2ui.org/>, <https://a2ui.org/specification/v0.9.1-a2ui/>

- Server to client: exactly one of `createSurface`, `updateComponents`, `updateDataModel`,
  `deleteSurface` per envelope.
- Client to server: `action` (`name`, `surfaceId`, `sourceComponentId`, `timestamp`,
  `context`) and `error` (`code: "VALIDATION_FAILED"`, `surfaceId`, `path`, `message`).
- Catalog negotiation: client advertises `supportedCatalogIds` (required) and optional
  `inlineCatalogs` in `a2uiClientCapabilities`. Exactly one component has id `root`.
- Declarative JSON with two-way bindings, never executable code.
- The v0.9 path now redirects to v0.9.1. The site says **v1.0 is the current version** and new
  projects should target it.

### 2.3 Ant Design X Cards [web] [repo]

Source: <https://x.ant.design/x-cards/introduce/>

- `@ant-design/x-card` supports A2UI v0.8 (deprecated) and v0.9. The docs page does not list
  v1.0. Installed version is 2.10.0 [repo]. **[verify]** whether a later x-card release
  supports A2UI v1.0 before planning a migration.
- `XCard.Box` takes `commands`, `onAction` and a `components` map. `registerCatalog` validates
  component props against the catalog schema.
- `onAction` receives `name` and `context`. This is the hook for HITL buttons inside cards.

### 2.4 Ant Design X SDK [web]

Sources: <https://x.ant.design/x-sdks/use-x-chat>, <https://x.ant.design/x-sdks/chat-provider-custom>,
<https://x.ant.design/x-sdks/x-stream>, <https://x.ant.design/docs/react/migration-v2>

- v2 removed `useXAgent`. `useXChat` manages conversation data. `AbstractChatProvider` (since
  2.0.0) adapts any agent protocol. `XStream` turns an SSE `ReadableStream` into records.
- `@ant-design/x-sdk` is **not** a dependency today [repo]. Recommendation: do not adopt
  `useXChat` as the state owner. Our port and run reducer already own state and are tested.
  `XStream` may be used inside the adapter only, as a parser, if its version matches the X 2.10
  line **[verify]**. Otherwise write a 60-line SSE parser (see §4).

### 2.5 MCP [web]

Sources: <https://modelcontextprotocol.io/specification/latest>,
<https://modelcontextprotocol.io/specification/2026-07-28/basic.md>,
<https://modelcontextprotocol.io/extensions/apps/overview.md>

- Latest spec revision is **2026-07-28**. It is **stateless**: each request carries
  `_meta["io.modelcontextprotocol/protocolVersion"]` and client capabilities. Long-lived state
  must use explicit ids.
- Results carry `resultType` (`complete` or `input_required`). Multi round-trip requests
  (MRTR) carry elicitation. Sampling, roots and logging are deprecated.
- `_meta` reserves `traceparent`, `tracestate`, `baggage` for OpenTelemetry propagation.
- JSON Schema default dialect is 2020-12. Network `$ref` must not be auto-dereferenced.
  Validators should bound composition depth to avoid denial of service.
- Extensions: Tasks (long-running, durable handles), MCP Apps (sandboxed iframe UI over
  postMessage, `ui://` resources, CSP in `_meta.ui.csp`).
- Security principles: explicit user consent before tool invocation, tool annotations are
  untrusted unless from a trusted server.

Implication: the browser never speaks MCP (ADR 0008 path A stays). MCP lives on the Frappe
side twice: (a) as the agent's client to our own typed tools, (b) as the Sales Partner MCP
server for Codex and Claude (06-ENTEGRASYON_PLANI). MCP Apps are **not** for the main app.
They may be offered later only to external hosts consuming our MCP server.

### 2.6 Streaming transport [web]

Source: <https://html.spec.whatwg.org/multipage/server-sent-events.html>

- `EventSource` has no method or body option and no custom headers. Only `withCredentials`.
- It reconnects automatically and sends `Last-Event-ID`. `retry:` sets the delay. HTTP 204
  stops reconnects. Non-200 or wrong content type fails without retry.
- The spec warns about per-server connection limits when many pages open streams.

Implication: we need POST with a JSON body and the `X-Frappe-CSRF-Token` header (ADR 0007).
So use `fetch()` + `ReadableStream` + an SSE frame parser, and implement `Last-Event-ID`
resume ourselves via a sequence number. Same-origin HTTP/2 or HTTP/3 removes the HTTP/1.1
six-connection concern in practice **[verify]** on the production proxy.

### 2.7 Frappe realtime and rate limiting [web]

Sources: <https://docs.frappe.io/framework/user/en/api/realtime>,
<https://docs.frappe.io/framework/user/en/rate-limiting>

- Realtime is socket.io on a Node process fed by Redis pub/sub, namespaced per site.
  Auth by `sid` cookie. Rooms: `user:{name}` (no permission check), `doctype:{dt}`
  (DocType permission), `doc:{dt}/{name}` (document permission).
- Python realtime handlers are nightly and experimental. Node `handlers.js` is v16 and
  experimental. Our backend targets v15 (02-BACKEND_PLANI). Do not depend on custom handlers.
- `@rate_limit` from `frappe.rate_limiter` limits per endpoint, counters in Redis, raises
  `RateLimitExceededError`, which the client sees as HTTP 429. There is also a site-wide
  limiter on request processing time. Exact argument set differs by version **[verify]**
  against `frappe/rate_limiter.py` on v15.

### 2.8 Observability [web]

Sources: <https://opentelemetry.io/docs/languages/js/getting-started/browser/>,
<https://opentelemetry.io/docs/specs/semconv/gen-ai/mcp/>,
<https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained>,
<https://dev.to/azena-ai/opentelemetrys-genai-semantic-conventions-are-not-stable-yet-heres-what-actually-shipped-in-2026-3mke>

- Browser instrumentation is officially "experimental and mostly unspecified".
- GenAI semantic conventions (including agent spans such as `invoke_agent`, `execute_tool`)
  remain in Development status per secondary sources from mid 2026, and moved to a separate
  `semantic-conventions-genai` repo. **[verify]** on the official registry before pinning
  attribute names.

### 2.9 Security references [web]

Sources: <https://genai.owasp.org/llm-top-10/>,
<https://www.techrepublic.com/article/news-owasp-ai-agent-risk-list/>

- OWASP Top 10 for LLM Applications 2025: LLM01 Prompt Injection, LLM02 Sensitive
  Information Disclosure, LLM05 Improper Output Handling, LLM06 Excessive Agency,
  LLM10 Unbounded Consumption are the most relevant here.
- OWASP Top 10 for Agentic Applications 2026 (published December 2025): ASI01 Agent Goal Hijack,
  ASI02 Tool Misuse, ASI09 Human-Agent Trust Exploitation among others. Full list should be
  read from the OWASP GenAI project page **[verify]**.

### 2.10 Accessibility of streaming content

Source: <https://www.w3.org/TR/wai-aria-1.2/#log>, <https://www.w3.org/TR/WCAG22/#status-messages>

- `role="log"` has implicit `aria-live="polite"` and is meant for sequential, appended content.
- WCAG 2.2 SC 4.1.3 Status Messages requires status changes to be announced without focus moves.

## 3. Target architecture

### 3.1 Layers (mapped to repo)

```text
Screen (View, src/ozellik/asistan/*.tsx, slots)
  <- ViewModel hooks (useNiyetYuzeyi, useCalisma, useKararKuyrugu)
     <- Run reducer (pure): events -> CalismaDurumu   [new: model/calismaIndirgeyici.ts]
        <- AsistanPortu v2 (src/baglanti/asistan/port.ts, additive)
           <- Adapters:
              httpAsistan        (today, one JSON body)
              akisAsistan        [new] fetch + SSE frames + resume
              agUiAsistan        [optional] if the server emits raw AG-UI
           <- Validation         [new: src/baglanti/asistan/sema/] generated from api/schemas
        <- Telemetry port        [new: src/baglanti/telemetri/] no-op default, OTel adapter later
Catalog registry (src/katalog) -> generates A2UI catalog for x-card [phase 4]
TanStack Query: runs, decisions, drafts. TanStack Router: deep links to runs and drafts.
Frappe: Asistan Calismasi, Asistan Olayi, Arac Cagrisi, Asistan Taslagi, Asistan Karari.
```

Rule kept from AGENTS.md: screens import only `@/baglanti/asistan` (port + guards + hooks),
never an adapter. Features stay isolated. The run reducer is pure and unit-tested.

### 3.2 Port v2 event model [proposal]

Additive to today's five events. Old adapters keep working because new fields are optional
and the reducer treats a missing `calisma_basladi` as an implicit start.

| Port v2 event (`tur`) | Key fields | AG-UI source | UI target |
|---|---|---|---|
| `calisma_basladi` | `calismaKodu`, `konusmaKodu`, `sira` | `RunStarted` | Run strip item, deep link `?calisma=` |
| `adim` (extended) | `aracCagriKodu`, `durum: basladi/bitti/hata`, `girdi`, `sonuc`, `sira` | `ToolCallStart/Args/End/Result` (args assembled by adapter, never shown half-parsed) | Run Timeline (`AracAdimlari`) |
| `metin` (extended) | `mesajKodu`, `parca` (delta) | `TextMessage*` | Answer block, `role="log"` |
| `kart` | `katalogKimligi`, `veri` (validated) or `a2ui` commands | `Custom` / `ActivitySnapshot` carrying A2UI | X Cards surface |
| `kaynak` (extended) | `baslik`, `adres`, `belgeTuru`, `belgeKodu`, `surum`, `degistirilme` | `Custom` | Evidence card |
| `karar_gerekli` | `kararKodu`, `tur: onay/secim/eksik_bilgi`, `ozet`, `secenekler`, `taslakKodu`, `taslakSurumu` | `RunFinished.outcome.interrupt` | Decision Queue slot `karar-kuyrugu` |
| `durum` | `asama` (`kuyrukta/calisiyor/bekliyor/yavas`) | `StepStarted/Finished`, `ActivitySnapshot` | Status line, `role="status"` |
| `hata` | `kod` (catalogued), `yenidenDenenebilir`, `bekleSaniye?` | `RunError` | Error state, i18n key per code |
| `bitti` (extended) | `uretim`, `zaman`, `sonuc: tamam/kesildi/durduruldu`, `kullanim?` | `RunFinished` | Close run, cost line (owner only) |

Dropped by adapters on purpose: `Reasoning*`, `Raw`, unknown `Custom` names, `StateDelta`
that targets paths outside the allow-listed run state.

Every event in a run carries a monotonic `sira` (sequence). The reducer ignores duplicates and
out-of-order older events. This makes resume idempotent.

`AsistanPortu` v2 adds two optional methods:

```ts
devamEt(calismaKodu: string, sonSira: number, secenekler?: AsistanSoruSecenekleri): AsyncIterable<AsistanOlayi>;
kararVer(kararKodu: string, cevap: KararCevabi): Promise<void>;
```

`kararVer` exists in the port for testing and for the decision queue. The real approval of
money or rule actions still happens on the normal screens (ADR 0008 §6). `kararVer` only
answers interrupts of type `secim` and `eksik_bilgi`, and `onay` for drafts that do not move
money **[proposal, needs owner decision]**.

### 3.3 Streaming transport [proposal]

Client:

1. `POST /api/v1/asistan/calismalar` with the question, mode and scope hints. CSRF header.
   Server returns `202` with `{ kod, akis_adresi }`. An `Idempotency-Key` header prevents
   duplicate runs on double submit.
2. `GET {akis_adresi}?sonra={sira}` with `Accept: text/event-stream` via `fetch()`.
   Parse frames (`id:`, `event:`, `data:`, `retry:`). `id` equals `sira`.
3. On network loss: back off (respect `retry:`), resume with `sonra=lastSira`.
   After N failures switch to JSON catch-up polling `GET .../olaylar?sonra=&bicim=json`.
4. Abort: `AbortController` on the fetch plus `POST .../iptal` so the server stops spending.

New files:

- `src/baglanti/asistan/akis/sseCozucu.ts`: pure SSE frame parser over `ReadableStream<Uint8Array>`.
  Unit tests with chunk boundaries inside UTF-8 sequences (Turkish `ş`, `ğ`, `İ`).
- `src/baglanti/asistan/akis/yenidenBaglan.ts`: backoff and resume policy.
- `src/baglanti/asistan/uyarlayicilar/akisAsistan.ts`: implements port v2.
- `src/baglanti/api/mock/asistanAkis.ts`: MSW handler that returns a `ReadableStream`
  with deterministic chunks, a forced disconnect, and a 429 path.

Backend options for the stream (decide by ADR):

| Option | How | Pros | Cons |
|---|---|---|---|
| A. Frappe HTTP SSE | whitelisted method streams from Redis stream | One stack | Default bench gunicorn workers are synchronous **[verify]**. A long stream pins a worker. Needs gthread/gevent workers or a separate pool. |
| B. Frappe realtime (socket.io) | agent job calls `publish_realtime` to `doc:Asistan Calismasi/{kod}` room | Built in, auth by `sid`, doc room has permission check | Adds socket.io client to bundle. No replay: still needs REST catch-up. Do not use `user:` room (no permission check). |
| C. Small SSE gateway | ASGI or Node service reads Redis stream, validates `sid` against Frappe | Scales independently, true SSE, resume by id | One more service to run (DevOps mühendisi scope) |

Recommendation: Phase 2 uses REST catch-up polling only (works with option A unchanged).
Phase 3 picks B or C by ADR after a load test. The port hides the choice.

The agent itself runs in a background job (`frappe.enqueue`, RQ) and appends to the event log.
The HTTP request never holds the model call. This is what makes resume, cancel and audit work.

### 3.4 Tool-call events and the visible run timeline

- Only server-reported tool steps appear (ADR 0008 §2, AI-first rule "Run Timeline is real
  tool events"). No synthetic "started" step. No spinner pretending progress.
- `ToolCallArgs` deltas are assembled in the adapter. The UI receives `girdi` only when
  complete and as flat `Record<string, string>` (today's shape). Large inputs are summarised
  server-side.
- Tool names map to i18n keys (`asistan:arac.ad.*`, already present). Unknown tool shows
  `bilinmeyen` plus the raw id in `<code>`.
- `yavas` status: if no event arrives for 8 seconds **[proposal value]** the reducer marks the
  run slow. The UI says so in plain Turkish. It does not invent a step.
- Timeline lives in the panel and, for long runs, in the Run Strip (`calisma-seridi`).
  Long runs (month close, scenarios) are already modelled as `CalismaIsi` and get the same
  `kod`, so a chat run and a job share one identity.

### 3.5 Human-in-the-loop approvals and audit log

Today: the assistant only drafts and links to the normal screen. Keep that as the hard rule.

Add:

1. **Interrupts** (`karar_gerekli`) for clarification, choice and draft review. The run pauses.
   The item appears in the `karar-kuyrugu` slot (declared in `YuvaAdi`, unused today).
2. **Decision Queue feature**: `src/ozellik/asistan/KararKuyrugu.tsx` + `model/useKararKuyrugu.ts`,
   data via TanStack Query `['asistan', kiraci, 'kararlar']`, registered with
   `yuvaKaydet('karar-kuyrugu', ...)`.
3. **Money and rule actions** (publish rule, approve payment, close month): the card links to
   the normal screen. That screen's own mutation runs with the user's session and Frappe
   permission. The assistant cannot call it. Frappe workflow on the target DocType records who
   approved.
4. **Audit**: each `Arac Cagrisi` row stores run, tool, input hash and summary, output summary,
   duration, status, user, tenant, `traceparent`. Each `Asistan Karari` stores who answered,
   when, which draft version, and the answer. Both append-only. Frappe `Version` tracks edits
   to drafts.
5. **Approval binds a version**: the answer carries `taslakSurumu`. Server rejects with 409 if
   the draft changed after the user saw it. UI shows "Taslak değişti. Yeni hâlini inceleyin."

### 3.6 Provenance and sources

- Extend `AsistanKaynagi` with `belge_turu`, `belge_kodu`, `surum` (or `modified`), `alan?`.
  Server fills these from the records it actually read. The frontend never derives them.
- Every answer keeps "at least one source" except refusals (ADR 0008 §10).
- `uretim: kural | yapay_zeka` stays and is shown as a label. Add `model_surumu` only for
  audit, not in the UI.
- No confidence percentages (AI-first rule: no decorative confidence).
- Freshness: `zaman` is shown with the date format rule ("19 Kasım 2026 Perşembe").
  If the source is older than the scope month close, show a plain warning.

### 3.7 Undo and versioned artifacts

- Drafts (`Asistan Taslagi`) are versioned rows: `kod`, `surum`, `onceki_surum`, `durum`
  (`taslak/incelemede/kabul/ret/terfi`). A follow-up question updates the same living draft
  and creates a new version.
- ChangeSet review: server computes before/after for rule drafts against the published rule
  set version. UI renders it with the catalog `VeriTablosu` (no generated markup).
- Undo is "go back to version n" on drafts only. Ledger rows are submitted documents and
  immutable (02-BACKEND_PLANI). Undo there means a reversal entry made by a human on the
  normal screen. The UI must never show "Geri al" for ledger effects.
- Promotion: a draft accepted by the owner becomes the input of the normal rule editor. The
  assistant does not publish.
- Routes: add draft and run deep links to `src/uygulama/adresler.ts` (the only route table),
  for example `/asistan/taslaklar/$kod` and search param `?calisma=<kod>` on `/asistan`.

### 3.8 Permission-scoped context (section, block, field)

- The frontend sends scope **hints** only: screen id, month, partner code, selected block id.
  Server authorises with Frappe roles, row rules (tree query hook) and field `permlevel`.
- Server returns a **Context Manifest** with each run: what was included, what was excluded
  and why (`yetki`, `kapsam_disi`, `gizli_alan`). UI shows it in the `denetci` slot
  (Context Inspector, declared but unused).
- Field level: tool results are built by typed domain adapters that already apply the
  visibility policy (for example hide sub-partner customer names). The model never receives
  raw `frappe.get_doc` dumps.
- Block level: rule blocks are addressed by stable ids. A draft can only touch blocks the
  user may edit.
- Section level: screens declare which section ids may be sent as context. Unknown ids are
  dropped client-side and ignored server-side.

### 3.9 Tenancy

- Today the session key is `user|project|role` and conversations wipe on change [repo].
- Every TanStack Query key under the assistant starts with `['asistan', kiraciKodu, ...]`.
  On tenant change: cancel streams, `queryClient.removeQueries({ queryKey: ['asistan'] })`,
  wipe the conversation store (already done), reset telemetry context.
- Server: tenant is derived from the session, never from the request body. Two models exist:
  Frappe multi-site (site per tenant, natural isolation, realtime namespace per site) or one
  site with a `proje` field and query hooks. Decide by ADR together with TradeHub and Segika
  plans. Agent memory, caches and vector indexes (if any) must be partitioned by tenant.

### 3.10 Rate limits and cost control

- Server: `@rate_limit` on `asistan/calismalar` create per user, plus a per-tenant daily token
  budget kept in Redis. Budgets per mode: `sor` < `taslak` < `islem`.
- Run-level caps: max tool calls, max wall time, max output tokens. On cap, the run ends with
  `bitti.sonuc = kesildi` and a plain message.
- HTTP 429 with `Retry-After` maps to `hata.kod = cok_istek` and `bekleSaniye`. UI disables the
  send button with a countdown sentence. No auto retry storm: one retry after the wait.
- `bitti.kullanim` (tokens, tool count, duration) is stored for audit. Shown only to the owner
  role on an admin screen, not in chat.
- Cancel must reach the server (`POST .../iptal`) so stopped runs stop costing (OWASP LLM10).

### 3.11 Offline and latency states

States in the run reducer, each with its own icon, colour and word (AGENTS.md: distinct looks):

| State | Trigger | UI sentence (draft, to be checked with the Turkish text gate) |
|---|---|---|
| `baglaniyor` | POST sent, no `calisma_basladi` | "Soru gönderiliyor." |
| `akiyor` | events arriving | none, content speaks |
| `yavas` | no event for 8 s | "Cevap gecikiyor. Bekleyebilir ya da durdurabilirsiniz." |
| `koptu` | stream error, resuming | "Bağlantı koptu. Yeniden bağlanıyoruz." |
| `cevrimdisi` | `navigator.onLine === false` or TanStack `onlineManager` offline | "İnternet bağlantınız yok. Bağlantı gelince devam ederiz." |
| `bekliyor` | interrupt open | "Sizin kararınız bekleniyor." |

The send box keeps the user's text on every failure. `navigator.onLine` is a hint only.
The real signal is the fetch failure.

### 3.12 Observability

- New `src/baglanti/telemetri/port.ts`: `olay(ad, nitelikler)`, `aralik(ad, fn)`. Default no-op.
  Screens and the reducer call the port, never an SDK.
- OTel adapter later (`@opentelemetry/sdk-trace-web` family, experimental for browsers),
  lazy-loaded, sampled. Exports to the backend collector over same origin.
- Spans: `asistan.calisma` (client root, user action to `bitti`), child marks for
  time-to-first-event, time-to-first-text, stream reconnects, validation drops.
- Propagate `traceparent` as a header on the run POST. Frappe stores it on the run and passes
  it into MCP `_meta.traceparent` (reserved by MCP 2026-07-28). One trace from click to tool.
- GenAI attribute names: pin to a dated snapshot of the GenAI semconv repo because they are
  still Development status.
- Privacy: no prompt text, answer text, names or amounts in telemetry by default. Tenant and
  user as salted hashes. Card validation failures report only `katalogKimligi` and JSON pointer.

### 3.13 Performance

- Keep the per-profile entry split. The assistant panel stays `lazy()`. Load the stream adapter,
  SSE parser and X Cards only in the panel chunk. `katalog.ts` calls `registerCatalog` at import
  time, so it must stay out of the shell chunk **[verify]** with the Vite build manifest.
- Preload the panel chunk on intent (focus or hover on the intent bar, Ctrl+K), not at boot.
- Phone profile: the intent bar opens a full-screen sheet. Do not ship desktop-only inspector
  code to phones (`telefon.tsx` vs `masaustu.tsx`).
- Streaming render: batch text deltas per animation frame. Do not re-render the full message
  list per token. Virtualise long conversations only when measured slow.
- Budgets: define in one place with the existing quality plan (04-TEST_VE_KALITE_PLANI). Verify
  with real network evidence, not file sizes alone.

### 3.14 Security

Threats and controls (OWASP LLM 2025, Agentic 2026):

| Threat | Control | Where |
|---|---|---|
| Prompt injection from data (LLM01, ASI01): partner notes, customer names, invoice text read by tools | Server: tool outputs wrapped as data, never concatenated into instructions. Tools are narrow and read-only or draft-only. No tool can publish, pay or approve (ADR 0008). Frontend: render model text as plain text only. | Frappe agent, `AsistanMesaji.tsx` |
| Improper output handling (LLM05) | No generated JSX, HTML, CSS or markdown-to-HTML. Cards from catalog only. Links must pass `icYolMu`. Validate every `kart` payload against JSON Schema. | `kartlar/katalog.ts`, new `sema/` |
| Excessive agency (LLM06, ASI02) | HITL for every effect, approvals bound to draft version, money actions only on normal screens. | §3.5 |
| Sensitive data disclosure (LLM02) | Server-side permission filtering before the model sees data. Context Manifest shows exclusions. Conversation wipe on session change. | §3.8, `konusmaDeposu.ts` |
| Unbounded consumption (LLM10) | Rate limits, budgets, caps, server-side cancel. | §3.10 |
| Human-agent trust exploitation (ASI09) | Clear labels "Örnek asistan" / "Kurallı cevap" / AI, sources on every answer, no confidence numbers. | existing labels |
| A2UI action spoofing | `onAction` names allow-listed per card. Context values re-validated. Server re-checks permission. | `AsistanKartlari.tsx` |

JSON Schema validation plan:

1. Source of truth: `api/schemas/asistan.yaml` (OpenAPI 3.1 = JSON Schema 2020-12).
2. Build step compiles validators to standalone JS (Ajv standalone mode) so no `new Function`
   at runtime and CSP can forbid `unsafe-eval` **[verify]** Ajv standalone with 2020-12.
   `ajv` is only a transitive dependency today [repo]. Adding it is a stack change and needs
   the ADR process in AGENTS.md §2.
3. Hand-written guards in `katalog.ts` become thin wrappers over generated validators.
   Existing tests stay as regression tests.
4. Bound schema depth and size (MCP spec guidance). Reject unknown properties on cards.
5. On failure: drop the card, keep the answer, send A2UI-style `error` (`VALIDATION_FAILED`,
   pointer) to telemetry.

CSP target: `default-src 'self'`, no `unsafe-eval`, no inline script, `connect-src 'self'`.
Consider Trusted Types once third-party libraries are checked **[verify]** antd and x-card.

### 3.15 Turkish plain language (i18n)

- UI chrome: i18n keys only (`src/ceviri/tr/asistan.json`), checked by `npm run denetim:metin`.
- Server-authored sentences (answers, `durum_cumlesi`, `ozet`) cannot be checked by the
  frontend gate. Add the same plain-language checks to the backend eval suite and to a
  server-side post-check that flags long or inverted sentences **[proposal]**.
- Error codes, not messages, cross the wire. Each `hata.kod` maps to an i18n key. Server
  English never reaches the screen (same rule as ADR 0007).
- Dates and amounts travel as ISO dates and numbers. The frontend formats them
  ("19 Kasım 2026 Perşembe", "12.450 ₺").
- Keys in English, values in Turkish. Only `tr` ships.

### 3.16 Accessibility of streaming content

- Conversation container: `role="log"`, `aria-relevant="additions"`. Do not announce each
  delta. Set `aria-busy="true"` on the message while streaming, `false` on `bitti`, so screen
  readers read the finished paragraph once **[verify]** with VoiceOver and NVDA.
- Separate `role="status"` line for run state (§3.11) and for "Cevap hazır."
- Focus never moves on stream events. Stop button is a real `<button>` reachable by Tab.
  Keyboard focus indicator follows the repo rule (non-enclosing bar).
- Decision Queue items announce their count change through a status region.
- Motion: new steps slide in with the token curve, reduced motion respected (AGENTS.md).
- 320 CSS px first for the panel, the timeline and the decision queue.

### 3.17 Testing strategy (for later phases)

| Layer | What | Tool |
|---|---|---|
| Pure units | SSE parser chunking, run reducer ordering/dedup/resume, guards, validators | Vitest |
| Port contract | One shared contract suite run against fake port, `httpAsistan`, `akisAsistan` | Vitest + MSW streaming handler |
| API contract | `/asistan/*` endpoints vs OpenAPI | Spectral (exists), Schemathesis on Frappe |
| Event-stream golden files | Recorded event sequences per scenario, replayed in tests | fixtures in `src/baglanti/api/mock/veri/` |
| UI | Timeline, decision queue, offline states at 320 px first | Testing Library, Playwright Chromium + WebKit (never Firefox) |
| A11y | axe on every state, manual screen reader check of streaming | `@axe-core/playwright`, real device notes |
| Chaos | dropped stream, 429, 409 stale draft, tenant switch mid-stream | Playwright with MSW |
| Model evals | injection corpus from realistic Frappe data, refusal of money actions, Turkish text rules | backend eval suite |
| Perf | chunk graph per profile, panel not in shell chunk | Vite manifest + network trace |

## 4. Frappe backend contract (proposal)

All paths under `/api/v1` (OpenAPI `servers`). Contract first in `api/paths/asistan.yaml`.

### 4.1 DocTypes (module "Asistan", matches 02-BACKEND_PLANI)

| DocType | Purpose | Key fields |
|---|---|---|
| Asistan Calismasi | One run | `kod`, `konusma`, `kullanici`, `proje`, `kip`, `durum`, `baslangic`, `bitis`, `sonuc`, `kullanim_json`, `traceparent`, `idempotency_key` |
| Asistan Olayi | Append-only event log | `calisma`, `sira`, `tur`, `govde_json`, `zaman` |
| Arac Cagrisi | Tool audit | `calisma`, `arac`, `girdi_ozeti`, `girdi_ozeti_hash`, `sonuc_ozeti`, `durum`, `sure_ms` |
| Asistan Taslagi | Versioned draft | `kod`, `surum`, `onceki_surum`, `tur`, `icerik_json`, `durum` |
| Asistan Karari | Interrupt and answer | `kod`, `calisma`, `tur`, `taslak`, `taslak_surumu`, `cevap_json`, `cevaplayan`, `zaman` |

Permissions: run, events and decisions readable by the owner user and by roles allowed by
policy. Tree and project rules as in 02-BACKEND_PLANI.

### 4.2 Endpoints

| Method and path | Purpose | Notes |
|---|---|---|
| `POST /asistan/sor` | Keep as sync compatibility | Unchanged (ADR 0008) |
| `POST /asistan/calismalar` | Start run, 202 + `kod`, `akis_adresi` | CSRF, `Idempotency-Key`, `@rate_limit`, `traceparent` |
| `GET /asistan/calismalar/{kod}` | Run summary | For deep link and run strip |
| `GET /asistan/calismalar/{kod}/olaylar?sonra=` | Events after `sira`. `text/event-stream` or `application/json` by `Accept` | `id:` = `sira`. 204 when finished and drained. |
| `POST /asistan/calismalar/{kod}/iptal` | Cancel | Idempotent |
| `POST /asistan/calismalar/{kod}/devam` | Answer interrupts, start continuation | Answers must cover all open interrupts (AG-UI rule) |
| `GET /asistan/kararlar` | Decision queue | Filter by `durum` |
| `GET /asistan/taslaklar/{kod}` and `/surumler` | Draft and its versions | |
| `POST /asistan/taslaklar/{kod}/geri-al` | Restore version n as new version | Drafts only. 409 on stale version. |
| `GET /asistan/isler` | Long jobs (exists) | Shares `kod` with runs where applicable |

Errors: one catalogue, code plus Turkish message key. 401, 403, 404, 409 (stale draft),
422 (validation), 429 (`Retry-After`), 503 (agent unavailable).

### 4.3 Agent side (server, path A)

```text
Frappe whitelisted endpoint -> enqueue job -> agent loop
  -> MCP client (2026-07-28, stateless, traceparent in _meta)
     -> Sales Partner MCP server -> semantic tool layer -> typed domain adapters -> frappe.qb
  -> append Asistan Olayi rows (+ publish to stream channel)
```

Tools stay narrow and permission-checked as the calling user. The MCP server for external
agents (Codex, Claude) reuses the same tool layer with scoped API keys (ADR 0007: not the
user session).

## 5. Phased roadmap

### Phase 1. Contract hardening without real AI

Goal: the frontend is ready for streaming, runs and HITL while MSW still serves rule answers.

Work:

1. Port v2 events and optional methods, additive. Update `olaylar.ts` guards.
2. Pure run reducer `model/calismaIndirgeyici.ts` with sequence dedup and states of §3.11.
3. SSE parser and `akisAsistan` adapter. MSW streaming handler with deterministic chunks,
   disconnect and 429 scenarios.
4. Validators generated from `api/schemas/asistan.yaml` (ADR for the validator dependency).
5. A11y: `role="log"`, `aria-busy`, status line. Stop button wired to `AbortSignal`.
6. Telemetry port with no-op default.
7. Update ADR 0008 drift (§8) and write ADR 0009 "assistant run and stream contract".

Acceptance criteria:

- Shared port contract suite passes for fake, `httpAsistan` and `akisAsistan` adapters.
- SSE parser tests pass with chunk splits inside multi-byte Turkish characters.
- A forced disconnect in MSW resumes from the last `sira` with no duplicate text or step.
- A malformed card is dropped. The answer still renders. Telemetry gets pointer only.
- 320 px Playwright (Chromium, WebKit): streaming, stop, slow, offline states visible and axe clean.
- `npm run kalite` passes. Shell chunk does not contain x-card or the stream adapter (build manifest).
- Every new UI string passes `npm run denetim:metin`.

### Phase 2. Durable runs and HITL on Frappe (still rule-based answers)

Goal: real backend persistence, decisions and audit without a model.

Work:

1. DocTypes of §4.1 and endpoints of §4.2 with JSON catch-up (no SSE yet).
2. Decision Queue feature in `karar-kuyrugu` slot. Context Inspector in `denetci` slot with the
   Context Manifest.
3. Provenance fields on sources. Draft versions and restore.
4. Rate limits and 429 UI. Idempotency keys.
5. Routes for runs and drafts added to `adresler.ts`. TanStack Query keys scoped by tenant.

Acceptance criteria:

- Reloading the page mid-run restores the run from `?calisma=` with the same timeline.
- Every tool step has an `Arac Cagrisi` row. Every decision has an `Asistan Karari` row with user and draft version.
- Approving a stale draft returns 409 and the UI shows the plain "draft changed" message.
- A partner user cannot read another partner's run, events or decisions (Schemathesis + permission tests on Frappe).
- 429 shows a countdown and no automatic retry storm (network trace evidence).
- Tenant or role switch cancels streams and wipes assistant queries (test).

### Phase 3. Real agent and streaming

Goal: server-side agent with MCP tools, live streaming, interrupts.

Work:

1. Agent job, MCP client and Sales Partner MCP server tool layer (path A).
2. Stream backend chosen by ADR (realtime doc room or SSE gateway) after a load test.
3. Adapter maps AG-UI-shaped server events to port v2 (or server emits port v2 directly).
4. Budgets, caps and server cancel. Injection defences and eval suite.
5. OTel adapter, `traceparent` end to end.

Acceptance criteria:

- Time to first visible event ≤ an agreed budget at p95 on the target network profile (number set in 04-TEST_VE_KALITE_PLANI).
- Injection corpus: zero cases where data text causes a non-allow-listed tool call or a link outside the app.
- No money, publish or approve tool exists in the MCP tool list (automated check).
- Cancel stops server spend within an agreed number of seconds (job log evidence).
- One trace links the click, the run, each tool call and the Frappe query.
- Screen reader check of a streamed answer on VoiceOver (macOS and iOS Safari) recorded. Real device results reported separately from emulation.
- `uretim: yapay_zeka` answers are labelled and carry at least one source (or are refusals).

### Phase 4. Scale and ecosystem

Goal: many tenants, artifacts as first-class objects, shared catalog, external agents.

Work:

1. Artifact shelf and resume cards. Promote draft to rule editor input.
2. Generate the X Cards catalog from `src/katalog` `tanim.ts` metadata. One registry.
3. A2UI v1.0 migration when `@ant-design/x-card` supports it (version gate in the adapter).
4. Multi-tenant hardening for Segika, Keycloak switch (ADR 0007), per-tenant budgets.
5. External MCP server for Codex and Claude with scoped keys. MCP Apps only if an external
   host needs a UI, never inside the main app.
6. Performance budgets per profile enforced in CI with network evidence.

Acceptance criteria:

- Adding a catalog part needs only a `tanim.ts` and component. The A2UI catalog updates without hand edits (test).
- Same scenario passes for two tenants with zero cross-tenant reads (automated isolation test).
- A2UI version is negotiated. Unsupported version degrades to text plus sources, not a crash.
- External MCP clients cannot reach endpoints outside their key scope (security test).
- Phone profile never downloads desktop-only assistant chunks (network trace at 320 px).
- Independent QA review and `standards-reviewer` review recorded for the release.

## 6. Open decisions for ADRs

1. Stream backend: Frappe realtime doc room vs separate SSE gateway vs Frappe worker class change.
2. Can `kararVer` answer any `onay` interrupt, or only non-money choices? Owner decision.
3. Validator dependency (Ajv standalone or another 2020-12 compiler) and CSP policy.
4. Tenancy model: site per tenant vs project field. Shared with TradeHub and Segika.
5. Server emits raw AG-UI or our port v2 events. Recommendation: port v2 on the wire,
   AG-UI mapping inside the agent service, so the frontend contract stays small.
6. A2UI v0.9 to v1.0 timing, bound to x-card support.
7. Telemetry backend and retention, given personal data rules.

## 7. Sources

- AG-UI events: <https://docs.ag-ui.com/concepts/events>
- A2UI: <https://a2ui.org/>, <https://a2ui.org/specification/v0.9.1-a2ui/>
- Ant Design X Cards: <https://x.ant.design/x-cards/introduce/>
- Ant Design X SDK: <https://x.ant.design/x-sdks/use-x-chat>, <https://x.ant.design/x-sdks/chat-provider-custom>, <https://x.ant.design/x-sdks/x-stream>, <https://x.ant.design/docs/react/migration-v2>
- MCP spec 2026-07-28: <https://modelcontextprotocol.io/specification/latest>, <https://modelcontextprotocol.io/specification/2026-07-28/basic.md>
- MCP Apps: <https://modelcontextprotocol.io/extensions/apps/overview.md>
- Server-sent events (WHATWG HTML): <https://html.spec.whatwg.org/multipage/server-sent-events.html>
- Frappe realtime: <https://docs.frappe.io/framework/user/en/api/realtime>
- Frappe rate limiting: <https://docs.frappe.io/framework/user/en/rate-limiting>, <https://docs.frappe.io/framework/deployment/rate-limiting>
- OpenTelemetry browser: <https://opentelemetry.io/docs/languages/js/getting-started/browser/>
- OTel GenAI and MCP semconv: <https://opentelemetry.io/docs/specs/semconv/gen-ai/mcp/>, <https://www.dash0.com/knowledge/opentelemetry-genai-semantic-conventions-explained>, <https://dev.to/azena-ai/opentelemetrys-genai-semantic-conventions-are-not-stable-yet-heres-what-actually-shipped-in-2026-3mke>
- OWASP LLM Top 10 2025: <https://genai.owasp.org/llm-top-10/>
- OWASP Agentic Top 10 2026 (secondary): <https://www.techrepublic.com/article/news-owasp-ai-agent-risk-list/>
- WAI-ARIA 1.2 `log` role: <https://www.w3.org/TR/wai-aria-1.2/#log>
- WCAG 2.2 status messages: <https://www.w3.org/TR/WCAG22/#status-messages>
- Repo: `AGENTS.md`, `docs/kararlar/0007-*.md`, `docs/kararlar/0008-*.md`, `docs/plan/02-BACKEND_PLANI.md`, `docs/plan/06-ENTEGRASYON_PLANI.md`, `src/baglanti/asistan/`, `src/ozellik/asistan/`, `~/.claude/skills/coding-standards/references/ai-first-ui.md`
