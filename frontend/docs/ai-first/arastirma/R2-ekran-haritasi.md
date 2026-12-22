# R2: AI-first screen map (research)

Research note, 19 November 2026. Read-only research. No code was changed.
Status: proposal. Every server contract below is **proposed** unless it is marked "exists".
Nothing here is verified in a browser or against a real backend.

## 0. Why this document exists

The owner wants the product AI-first on every screen, lifted from PoC to scale, on Ant Design X.
This map takes every catalog part and every screen and proposes concrete AI-first
augmentations. Each row says: current state, augmentation, Ant Design X component(s),
server contract needed, priority.

Sources read: `AGENTS.md`, `docs/plan/03-FRONTEND_PLANI.md`,
`~/.claude/skills/coding-standards/references/ai-first-ui.md`, `src/katalog/*/tanim.ts`,
`src/ozellik/asistan/**`, `src/baglanti/asistan/**`, `api/paths/*.yaml`, `api/schemas/*`,
every feature's `telefon.tsx` / `masaustu.tsx` and their main parts.

Priority meaning:

- **P0**: foundation or safety. Without it, the rest is unsafe or not AI-first at all.
- **P1**: high user value, builds on P0 contracts.
- **P2**: useful polish or later scale work.

## 1. Baseline (observed in the repo)

| Item | Observed |
|---|---|
| Versions (exact pins in `package.json`) | `antd` 6.6.8, `@ant-design/x` 2.10.0, `@ant-design/x-card` 2.10.0, React 19.3.1, TanStack Router 1.170.46, Query 5.105.3 |
| X modules present in `node_modules/@ant-design/x/es` | actions (Item, Copy, Feedback, Audio), attachments, bubble, code-highlighter, conversations, file-card, folder, mermaid, notification, prompts, sender, sources, suggestion, think, thought-chain, welcome, x-provider |
| X modules in use today | `Bubble`, `Conversations`, `Prompts`, `Welcome`, `ThoughtChain` (`AracAdimlari`), `XProvider`, `Sender` (via `NiyetYuzeyi`/`SoruAlani`) |
| Not installed | `@ant-design/x-sdk` (useXChat / XStream), `@ant-design/x-markdown`. Adding either needs an ADR in `docs/kararlar/` and a compatibility check (AGENTS.md section 2). |
| Assistant port | `src/baglanti/asistan/port.ts`: `oneriler(baglam)`, `sor(soru)` as an event stream: `adim` (real tool call), `metin`, `kart` (catalog id + data), `kaynak`, `bitti` (`uretim: kural or yapay_zeka`, `zaman`). |
| Context sent today | `AsistanBaglami = { ekranKimligi, ay?, ortakKodu? }`. Scope chips can switch each one off. |
| X Cards catalog | `local://sp-asistan-kartlari`, 4 cards: `hakedis-aciklama`, `senaryo-karsilastirma`, `karar`, `kaynak`. Data validated before render, only internal links allowed. A2UI v0.9 commands. |
| Run strip | `GET /asistan/isler` (exists). Types: `ay_kapanisi`, `senaryo`, `aktarim`. States: `sirada`, `calisiyor`, `tamamlandi`, `hata`. Polled, no stream. |
| Intent surface | Desktop only (`NiyetCubugu` shell slot, Ctrl/Cmd+K opens a Drawer). Modes `ara / sor / taslak / islem`. Phone has only the `/asistan` page. |
| Server trace | `GET /hakedis/{id}/aciklama` (exists) returns `ozet_cumlesi` and `iz[]` with `sira, blok, kural_surumu, girdi, sonuc, aciklama`. Schema says "no AI used". |
| Sample data flag | `X-Ornek-Veri: 1` header (exists). UI shows "Örnek veri". |

## 2. Hard rules and how the UI enforces them

| Rule | UI mechanism (MUST) |
|---|---|
| Amounts and explanations never come from an LLM | Amounts render only through `TutarCumlesi` fed by API fields. "Bu neden böyle?" renders only server trace (`iz[]`). LLM text (`metin` events) never contains a number that is not also in a `kart` or trace payload. The adapter rejects `kart` data whose amounts do not come from a tool result (server side check, client shows `uretim`). |
| Sample data and simulated AI are labelled | Every AI surface shows `OrnekAsistanEtiketi` when `X-Ornek-Veri` or `uretim` is simulated. Proposed: a `simulasyon: true` flag on `bitti` so a scripted mock answer is never shown as model output. |
| No fake progress | `ThoughtChain` items come only from real `adim` events. No percent bar unless the server sends `adim_toplam` and `adim_sira`. `Bubble` typing state only while a stream is open. |
| No private reasoning | `Think` is **not** used for model reasoning. It may only show a server-provided, human-readable plan (Plan Preview), labelled as a plan. Default: do not use `Think`. |
| Human approval for money actions | AI can only create drafts (`taslak`). Money endpoints (`odemeTalepleriniOnayla`, `odemeTalebiIslemi`, `kararVer` with money effect, `ayKapanisiIlerlet`, `kuralSurumunuYayinla`) are never in the agent tool list. The user approves in the existing two-step `OnayPenceresi`. |
| Permissions per section, block and field | Server sends an action and field manifest per object (contract C6). The UI hides actions the user lacks. The server redacts hidden fields before they reach the model. The client never puts hidden data into `baglam`. |
| Generative UI only from the approved catalog | AI renders only X Cards ids in the registry. New card = new `tanim`, validator, test. No generated JSX, HTML or CSS. |
| Visual rules | One dark section per screen: the assistant result card counts as that section when open in the page body. No box inside a box: `Sources`, `ThoughtChain`, `Actions` inside a card render without their own surface. No enclosing focus ring on X components (override in `XSaglayici` tokens). Texts at least 14 CSS px, body 16. Outfit first. |

## 3. Shared server contracts (define once, reuse on every screen)

| Id | Contract (proposed unless marked) | Purpose |
|---|---|---|
| C1 | `GET /aciklama/{nesne}/{kimlik}` generalising `GET /hakedis/{id}/aciklama` (exists for lines). Response: `ozet_cumlesi`, `iz[]` (same `IzAdimi` shape), `kaynaklar[]`, `veri_zamani`, `uretim: "kural"`. `nesne` in `hakedis-satiri, hakedis-ayi, odeme, odeme-talebi, karar, kapanis-adimi, seviye, ag-payi, karlilik-satiri, vergi-profili, belge-eslesmesi, huni-adimi`. | One "Bu neden böyle?" for every number and state. Server trace only. |
| C2 | Extend `AsistanBaglami` (exists) with `nesne?: { tur, kimlik }`, `secim?: string[]`, `suzgec?: Record<string,string>` (current URL search params), `alan?: string`. Server re-checks scope and permission. | Ask/explain about exactly what is on screen. |
| C3 | `GET /asistan/oneriler` (exists) extended: per screen and per object, each item has `kip`, `neden` (one plain sentence why it is suggested), `oncelik`, `kaynak` (rule id). Ranking is rule based on server. | Next best action `Prompts`. |
| C4 | `POST /asistan/suzgec-coz` body `{ ekranKimligi, metin }` returns `{ arama: Record<string,string>, cumle, belirsiz?: Secenek[] }`. The client validates `arama` against the route's typed search schema before navigating. Unknown keys are dropped. | Natural language filter to URL search params. Shareable, back button works, undo = back. |
| C5 | `POST /taslaklar` and `GET /taslaklar/{no}`: draft with `tur`, `degisiklikler[]` (`alan, once, sonra`), `etkiler[]` (server computed amounts), `kaynaklar[]`, `uretim`, `olusturan` (user or assistant), `durum: taslak, incelemede, onaylandi, reddedildi`. Approval goes through the existing domain endpoint, never through the draft endpoint. Idempotency key on approve. | Assistant-drafted decisions, rules, messages, with ChangeSet review. |
| C6 | `eylemler[]` and `alan_izinleri` on every object response: `{ kimlik, etiket, kip: okuma, taslak, islem, para, izinli, onay_gerekli, geri_alinabilir, neden_yok? }`. | Drives `Actions` on cards and rows. Permission per section, block and field. |
| C7 | `geri_al` on mutation responses: `{ jeton, son_zaman }` and `POST /geri-al/{jeton}`. Only for reversible ops (filters, draft edits, profile fields, view prefs). Money and publish ops return `geri_alinabilir: false`. | Honest undo. |
| C8 | Provenance envelope on every response: `kaynaklar[]` (`tur, baslik, adres, zaman`), `veri_zamani`, `uretim`, header `X-Ornek-Veri`. | `Sources` and freshness on every block. |
| C9 | `GET /asistan/isler` (exists) plus stream `GET /asistan/isler/akis` (SSE) with real step events: `adim_sira`, `adim_toplam`, `adim_adi`, `durum`, `bekleyen_karar?`. | Live run strip, run timeline. No polling guesswork. |
| C10 | X Cards catalog extension (client registry + server card ids). See section 5. | Generative UI only from catalog. |
| C11 | `POST /asistan/geri-bildirim` `{ mesaj, deger: iyi, kotu, neden? }` and audit `GET /asistan/kayit` (every tool call, who, when, scope). | Scale: quality loop and audit. Plan says every tool call is recorded. |
| C12 | `GET /asistan/arama?q=` server search across records the user may see (partners, customers, payments, decisions). Today `ara` mode searches pages only (`sayfaArama.ts`). | `Suggestion` in search with real records. |

## 4. Catalog parts (`src/katalog`)

| Part (id) | Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|---|
| `tutar-cumlesi` | Amount always inside a sentence, from API. | Optional `aciklama={ nesne, kimlik }` prop adds a quiet "Bu neden böyle?" link. It opens the Explain inspector (Drawer on desktop, bottom sheet on phone) with the server trace. Amount itself never changes. | `Actions.Item` (explain), `Sources` (inline) in the inspector | C1, C8 | P0 |
| `iz-adimlari` | Numbered calculation steps from server trace. | Keep numbered list (ordered content rule). Add per-step provenance: rule version link and source record. Add "Bu adımı sorun" (ask with `nesne` = step). Do **not** render as `ThoughtChain`: that is for agent tool calls, mixing them blurs trust. | `Sources` inline per step, `Actions` | C1, C2 | P0 |
| `cevap-bolumu` | Dark answer block per screen. | Add a footer row: data time, source chips, "Örnek veri" label, and 2 or 3 actions (Açıklayın, Sorun, Paylaşın). Stays the one dark section. | `Actions`, `Sources` | C8, C6 | P0 |
| `karar-karti` | One decision and its deadline. | Show "Asistan taslağı" origin when `olusturan = asistan`. Add ChangeSet preview (before, after, server computed effect). Actions: Açıklayın, İnceleyin. Approve stays the existing two-step flow. | `Actions`, `Sources`, X Card `karar` (exists) | C5, C6, C1 | P0 |
| `veri-gorunumu` / `veri-tablosu` / `satir-listesi` | Same data: rows on phone, table on desktop. | Row-level `Actions` (explain, ask, draft) from C6 manifest. Selection can be sent as context (`secim`). Optional "Bu listeyi özetleyin" with server aggregates only. | `Actions`, `Prompts` (wrap) above list | C6, C2 | P1 |
| `sekme-grubu` (filters) | Filter, view and state chips, written to URL. | Add a natural language filter field before chips: "Bekleyen ödemesi olan çözüm ortakları". Server returns params. UI shows the parsed chips first, the user applies. Undo is the back button. | `Sender` (single line) + `Suggestion` | C4 | P1 |
| `markali-secim` | Branded antd Select. | Suggest values from recent and server ranked options (no free AI values). | `Suggestion` pattern inside Select dropdown, or antd `Select` with server options | C12 | P2 |
| `sema-form` | Form from server JSON Schema. | "Taslak hazırlayın" fills a draft of form values via the assistant. Each prefilled field gets an "Asistan önerisi" marker and source. User edits and saves. Per-field permission from `alan_izinleri`. Never auto-submit. | `Actions`, `Sources` (per field popover), `Attachments` for "fill from document" (P2) | C5, C6 | P1 |
| `bilgi-kutusu` / `uyari-kutusu` | Info and warning, distinct looks. | Warning gets "Ne yapmalıyım?" which opens next steps from server rules. Not an LLM guess. | `Prompts` (vertical, max 3) | C3 | P1 |
| `bos-durum` | Says nothing is here and what to do. | Add 1 to 3 server suggested next actions. | `Prompts` | C3 | P1 |
| `hata-durumu` | Explains the error, retry. | Add "Sorunu anlatın" that sends error code and screen to assistant for a plain explanation from a known error table (rule based). | `Prompts`, `Bubble` | C2, C3 | P2 |
| `yukleniyor-durumu` | Waiting state. | Unchanged for data. For AI streams use real stream state, never a timer. | `Bubble` loading, `ThoughtChain` | C9 | P0 |
| `numarali-adimlar` | Ordered tasks. | Each to-do can carry a "Benim yerime hazırlayın" draft action when the server allows. | `Actions` | C5, C6 | P1 |
| `grafik` | Server data chart. | "Bu grafikte ne görüyorum?" returns a server-built sentence list (rule templates over the same data). Accessible text equivalent. | `Actions`, `Sources` | C1 (`nesne=grafik`), C8 | P2 |
| `durum-etiketi` | Short state word. | Tap to see why the state is so (trace). | `Actions.Item` | C1 | P1 |
| `sayfa-basligi` | Name and the question the screen answers. | Context Scope Bar line under the title: chips for screen, month, partner, filters. Same chips as assistant context. | antd `Tag` (no X) | C2 | P0 |
| `ana-dugme` / `ikincil-dugme` | One primary action per screen. | Assistant entry points are always secondary. AI never becomes the primary button. | none | none | P0 (rule) |
| `ay-metni` / `tarih-metni` | Formatting. | None. Assistant uses the same formatter for dates in cards. | none | none | n/a |
| `sekmeler` | Record tabs. | Optional "Asistan" tab on record pages (partner, customer) that keeps the object scope. | `Bubble.List`, `Sender` | C2 | P2 |
| **New** `aciklama-paneli` | Not present. | Explain inspector: summary sentence, numbered trace, sources, rule version, data time, ask follow up. Used by every "Bu neden böyle?". | `Sources`, `Actions`, `Sender` | C1, C8 | P0 |
| **New** `degisiklik-incelemesi` | Only `FarkGorunumu` in month close. | ChangeSet Review: before and after, affected records, partial accept, server computed effect. Shared by decisions, rules, profile, drafts. | `Actions`, `Sources`, X Card `taslak-degisiklik` | C5 | P0 |
| **New** `oneri-seridi` | Prompts only in assistant panel. | Next best action strip under the answer block, max 3 items, each with `neden`. | `Prompts` | C3 | P1 |
| **New** `ornek-etiketi` | `OrnekAsistanEtiketi` inside assistant only. | Promote to catalog. One look for "Örnek veri" and "Benzetim" labels everywhere. | none | C8 | P0 |
| **New** `geri-al-bildirimi` | Not present. | After a reversible change: "Değişikliği geri alın" with deadline. | `notification` (X) or antd `message` | C7 | P1 |

## 5. X Cards catalog extension (generative UI)

Today: `hakedis-aciklama`, `senaryo-karsilastirma`, `karar`, `kaynak`.
Each new card needs: `tanim`, validator in `kartlar/katalog.ts`, test, phone and desktop look,
amounts only from tool results, internal links only.

| New card id | Shows | Used on | Priority |
|---|---|---|---|
| `taslak-degisiklik` | ChangeSet: fields before and after, effect, approve link (to the real screen, not inline approve) | Kararlar, Türler, Profil, Ödeme talepleri | P0 |
| `ozet-rakam` | One number with its sentence and source (catalog `tutar-cumlesi` look) | Bugün, Özet, Kârlılık | P1 |
| `liste-ozeti` | Up to 5 rows with link to the filtered URL (uses C4 params) | Ortaklar, Müşteriler, Ödemeler, Ağ | P1 |
| `filtre-onerisi` | Parsed filter chips + "Süzgeci uygulayın" link | Every filtered list | P1 |
| `kapanis-engeli` | Month close blocker, owner, next step, link | Ay kapanışı, Özet | P1 |
| `belge-durumu` | Which invoice is missing, amounts to write (server) | Belgeler, Ödemeler | P1 |
| `ag-kisisi` | Sub-partner summary with masked name when policy hides it | Ağ | P2 |
| `karlilik-karsilastirma` | Two channels or types side by side, server numbers | Kârlılık, Senaryolar | P2 |

## 6. Screens

### 6.1 Bugün (`/`, partner) and Özet (`/yonetim`, owner)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Dark answer "Bu ay X ₺ kazandınız", level section, numbered to-dos, last movements, side column recent events. Owner variant: three facts and "Kararları görün". | "Bu neden böyle?" on the monthly total and on the level rate. Opens the trace panel. | `Actions`, `Sources` | C1 (`hakedis-ayi`, `seviye`) | P0 |
| No suggestions on the page. | Next best action strip under the answer: e.g. "Kasım faturanızı yükleyin", "Seviye için 18.000 ₺ tahsilat kaldı. Hangi müşteriler?". Each has a server reason. | `Prompts` | C3 | P1 |
| To-dos are static. | Each to-do can have "Hazırlayın" (draft invoice info, draft share message for a link). | `Actions` | C5, C6 | P1 |
| Phone has no assistant entry here. | Phone: secondary "Sorun" button in the header opens a bottom sheet with `Sender` and the screen scope chips. | `Sender`, `Prompts`, `Bubble.List` | C2 | P0 |
| Owner Özet: three facts. | Each fact gets explain. "3 karar sizi bekliyor" gets an inline preview of drafted decisions (origin labelled). | `Actions`, X Card `karar` | C1, C5 | P1 |
| Recent events list. | "Ne değişti?" daily digest built from server events (template sentences, no LLM numbers). | `Bubble` (rule answer, `uretim: kural`) | C8, C3 | P2 |

### 6.2 Hakediş: Aylar (`/hakedis`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Month list by year with sentences. | Month-over-month "Neden değişti?" per month: server diff of trace blocks (which block moved the total). | `Actions`, `Sources` | C1 (`hakedis-ayi` with `onceki_ay` diff) | P1 |
| Year filter. | NL filter: "Geçen yıl en çok kazandığım 3 ay". Server returns params or a ranked list card. | `Sender`, `Suggestion` | C4, X Card `liste-ozeti` | P2 |
| No suggestions. | Prompts: "Bu ay neden az kazandım?" (exists in assistant), shown in page. | `Prompts` | C3 | P1 |

### 6.3 Hakediş: Ay (`/hakedis/2026-11`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Month summary, lines grouped by payment form, link to each line. | Row action "Bu neden böyle?" opens the line trace in the inspector, no page change on desktop (keeps scroll, motion rule). | `Actions`, `Sources` | C1 (exists for line), C6 | P0 |
| Grouping only. | "Bu ayı özetleyin": server aggregates by block (rate, quota, network share). Rendered as `hakedis-aciklama` card. | X Card `hakedis-aciklama`, `ThoughtChain` (real tool steps) | C2 with `nesne=hakedis-ayi` | P1 |
| No anomaly cue. | Server rule flags (late payment, clawback, missing invoice) shown as warnings with "Ne yapmalıyım?". | `Prompts` | C3 | P1 |

### 6.4 Hakediş: Satır (`/hakedis/2026-11/satir/{no}`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| "Bu tutar neden bu kadar?" from server trace (no AI). | Keep as the gold standard. Add provenance per step: rule version, payment record, date, data time. | `Sources` inline | C1, C8 | P0 |
| No follow up. | "Bu adımı sorun" sends step context to assistant. Answer text may explain words, but numbers come from the trace card only. | `Sender`, `Bubble`, X Card `hakedis-aciklama` | C2 (`alan` = step) | P1 |
| No dispute path. | "İtiraz taslağı hazırlayın": draft message to support with the trace attached. User sends. | `Actions`, `Attachments` (trace as file card) | C5 | P2 |

### 6.5 Ağ (`/ag`, `/ag/{ortak-kodu}`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Tree on the left, selected person panel on the right, months chart and table. Names may be hidden by policy. | "Bu kişi bana ne kadar kazandırdı, neden?" on the network share number. Trace from `ag-payi` block. | `Actions`, `Sources` | C1 (`ag-payi`) | P0 |
| No search in the tree. | Search with record suggestions (only visible people, masked names stay masked). | `Suggestion` on `Sender` | C12 with visibility policy | P1 |
| No guidance. | Prompts: "Kim bu ay aktif değil?", "Kim seviye atlamaya yakın?". Answers as `liste-ozeti` card with links that select the node. | `Prompts`, X Card `liste-ozeti` | C3, C2 (`secim`) | P1 |
| No outreach help. | Draft a motivation message to a sub-partner (user copies or sends). No auto send. | `Actions`, `Bubble` | C5 | P2 |

### 6.6 Müşteriler (`/musteriler`, `/musteriler/{kod}`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Search, state filter, 30 at a time, split view on desktop, customer detail with payments. | NL filter: "Bu ay ödeme yapmayan müşterilerim". | `Sender` + `Suggestion` | C4 | P1 |
| Search by name only on client. | Server record search suggestions as you type. | `Suggestion` | C12 | P1 |
| Detail shows facts. | "Bu müşteri bana ne kazandırdı?" explain on totals. Follow-up prompts on the detail. | `Actions`, `Prompts`, `Sources` | C1, C3 | P1 |
| No churn cue. | Server rule flags (tracking period ends soon, no payment 60 days). | `Prompts` | C3 | P2 |

### 6.7 Bağlantılar (`/baglantilar`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Answer, funnel chart and step table, link table, cookie info. | "Bu adımda neden kayıp var?" per funnel step. Server explains with counts it owns. | `Actions`, `Sources` | C1 (`huni-adimi`) | P1 |
| Share text is fixed. | "Paylaşım metni hazırlayın" drafts text per channel. The link and numbers are inserted by the server, not the model. Copy action. | `Actions.Copy`, `Bubble` | C5 (`tur=paylasim-metni`) | P1 |
| No suggestions. | Prompts: "Hangi bağlantım en çok müşteri getirdi?". | `Prompts` | C3 | P2 |

### 6.8 Ödemeler (`/odemeler`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Next payment answer, year summary, pending payments with breakdown, timeline, missing invoice warning. | "Bu ödeme neden bekliyor?" from server state trace (missing invoice, close not done, approval pending). | `Actions`, `Sources` | C1 (`odeme`) | P0 |
| Withholding info is static. | "Stopaj neden bu kadar?" from the tax trace. | `Actions` | C1 (`vergi-profili`) | P1 |
| Warning links to Belgeler. | Next action prompt "Faturayı şimdi yükleyin" with deep link and the amounts to write. | `Prompts`, X Card `belge-durumu` | C3 | P1 |

### 6.9 Belgeler (`/belgeler`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Invoice info (amounts, buyer, steps), upload area, match state list. | Upload via `Attachments` drop area. Server extracts invoice fields and returns a match check: each mismatch named. Extraction result is labelled "otomatik okuma" with source document. | `Attachments`, `FileCard`, `Sources` | `belgeYukle` (exists) extended with `eslesme: { alan, beklenen, okunan, uygun }[]` | P1 |
| Match state list. | "Neden eşleşmedi?" per document from server match trace. | `Actions` | C1 (`belge-eslesmesi`) | P1 |
| Steps are static. | Prompts after upload: "Eksik bilgi var. Düzeltilmiş faturayı yükleyin." | `Prompts` | C3 | P2 |

### 6.10 Profil (`/profil`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Read-only person info, schema form for partner fields, tax summary. | "Bilgilerim doğru mu?" check: server validation rules list missing or inconsistent fields (IBAN format, tax no). Rule based. | `Prompts`, `Bubble` (`uretim: kural`) | C3, `profilGuncelle` (exists) validation | P1 |
| Form edits save directly. | ChangeSet review before save (before and after). Undo within window. | `Actions`, new `degisiklik-incelemesi` | C7 | P2 |
| Tax summary text. | Explain the rate from the tax profile trace. | `Actions` | C1 (`vergi-profili`) | P2 |

### 6.11 Yardım (`/yardim`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Numbered FAQ, contact list (sample addresses, labelled in code). | Ask the help corpus. Answers cite FAQ items and policy pages. If no source, the answer says "Bilmiyorum" and shows who to contact. | `Sender`, `Bubble`, `Sources` | C2 (`ekranKimligi=yardim`), help corpus tool | P1 |
| Contact by e-mail. | "Destek mesajı hazırlayın": draft with screen context. User sends from own mail client. | `Actions`, `Bubble` | C5 | P2 |
| Sample contacts. | Must keep "Örnek" label until real data comes from server. | `ornek-etiketi` | C8 | P0 |

### 6.12 Yönetim: Kararlar (`/yonetim/kararlar`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Sticky filter bar, list, detail panel. Decision has `neden`, `etki`, `etki_tutari`, `secenekler`. Two-step approve in `SecimPenceresi`. Some decisions belong to month close or to the owner only. | Assistant-drafted decisions: origin chip "Asistan taslağı", ChangeSet and server effect, sources. Human approves in the existing window. | X Card `karar`, `taslak-degisiklik`, `Sources`, `Actions` | C5, C6 | P0 |
| `neden` is a sentence. | "Bu neden benden bekleniyor?" shows the rule trace that created the decision. | `Actions`, `Sources` | C1 (`karar`) | P0 |
| Queue order by date. | Server-ranked order with a visible reason ("Son gün yarın", "Ödemeyi bekletiyor"). | `Prompts` (top 3) | C3 | P1 |
| No batch help. | "Benzer kararları gösterin" groups same type. Approve stays one by one or the existing bulk flow with explicit list. | `Prompts`, X Card `liste-ozeti` | C4 | P2 |

### 6.13 Yönetim: Ay kapanışı (`/yonetim/ay-kapanisi/2026-11`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Steps column (summary, blocker, next step, steps, done list), calendar, diffs (`FarkGorunumu`), confirm window per step. Read only on open. | Live run timeline from real step events instead of polling. Run strip updates. | `ThoughtChain` (server steps only), X `notification` on done | C9 | P0 |
| Blocker shown as text. | "Kapanışı ne engelliyor?" with trace and owner. Next action prompt deep links to the blocker. | `Prompts`, X Card `kapanis-engeli` | C1 (`kapanis-adimi`), C3 | P0 |
| Diffs view. | Reuse `degisiklik-incelemesi`. Ask about a diff row. | `Actions`, `Sources` | C1 | P1 |
| Step runs only after confirm. | Keep. Assistant may prepare a "kapanış kontrol listesi" draft. It cannot run steps. | `Actions` | C5 | P1 |

### 6.14 Yönetim: Ödeme talepleri (`/yonetim/odemeler`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Month, state, document filters in URL. List, detail (amount, tax breakdown, actions). Two-step `OnayPenceresi`, bulk approve window. | NL filter: "Belgesi gelmiş ve 10.000 ₺ üstü bekleyenler". Parsed chips shown, user applies. | `Sender`, `Suggestion` | C4 | P1 |
| Detail amounts. | Explain every amount and the withholding from trace. | `Actions`, `Sources` | C1 (`odeme-talebi`) | P0 |
| Bulk approve by selection. | Assistant may propose a selection ("hazır olan 12 talep") with reasons per item. User reviews list and approves in the existing window. Assistant never approves. Payment is not undoable: say so before approve. | X Card `liste-ozeti`, `Actions` | C5, C6 (`para`, `geri_alinabilir:false`) | P0 |
| No risk cues. | Server rule flags (IBAN changed this month, amount spike vs. last 3 months). | `Prompts`, `uyari-kutusu` | C3 | P1 |

### 6.15 Yönetim: Vergi (`/yonetim/vergi`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Tax profiles list (who sends which document). | "Kimden hangi belge gelecek, neden?" per profile from the tax rule trace. | `Actions`, `Sources` | C1 (`vergi-profili`) | P1 |
| No reminders. | Draft reminder messages for missing documents. User sends. | `Actions`, `Bubble` | C5 | P2 |
| No filter. | NL filter by document type and state. | `Sender`, `Suggestion` | C4 | P2 |

### 6.16 Yönetim: Ortaklar (`/yonetim/ortaklar`, `/{kod}`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Type, state, name filter in URL. Split view. Partner panel with tabs: rules, payments. | NL filter: "Bu ay kotayı geçen çözüm ortakları". | `Sender`, `Suggestion` | C4 | P1 |
| Name search. | Record search suggestions. | `Suggestion` | C12 | P1 |
| Performance sentences from server. | "Bu ortak nasıl çalışıyor?" summary card from server aggregates, with sources. Explain on each number. | X Card `ozet-rakam`, `Actions`, `Sources` | C1, C2 (`nesne=ortak`) | P1 |
| Rules tab. | "Bu ortağa hangi kural neden uygulanıyor?" trace by rule version. | `Actions`, `Sources` | C1 | P1 |
| Schema fields. | Field permissions from server. Hidden fields never sent to the model. | none | C6 `alan_izinleri` | P0 |

### 6.17 Yönetim: Ortak türleri + kural sürümü (`/yonetim/turler/...`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Types list, new type drawer (schema form), type page with rule blocks and matrix, rule version page. Draft save, open, publish endpoints exist. | "Kural taslağı hazırlayın" from a plain request: assistant calls `kural_taslagi_hazirla` (tool exists in assistant names). Result is a draft in `kuralTaslagiKaydet`. ChangeSet review shows block settings before and after. Publish stays human, two-step. | `ThoughtChain`, X Card `taslak-degisiklik`, `Actions` | C5 + `kuralTaslagiKaydet` (exists) | P0 |
| Version page. | "Bu sürümde ne değişti?" computed diff of block settings by server. Plain sentences per block. | `Sources`, new `degisiklik-incelemesi` | `GET /turler/{tur}/kurallar/{surum}/fark` | P1 |
| No cost preview. | "Bu kural bana kaça mal olur?" starts a scenario run (existing `senaryoBaslat`) and links to it. Shows in run strip. | `Prompts`, `ThoughtChain` | C9, `senaryoBaslat` (exists) | P1 |
| New type drawer. | Draft type fields from a description. User reviews each field. Zero frontend code stays true (schema). | `Sender`, `Actions` | C5 + `turEkle` (exists) | P2 |

### 6.18 Yönetim: Senaryolar (`/yonetim/senaryolar`, `/{no}`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Scenario list and detail, state chip. Scenario compare card exists in assistant. | Start a scenario from natural language ("Taban oranı 2 puan artarsa?"). Server parses into scenario parameters. The user confirms parameters before run. | `Sender`, `Suggestion`, `Actions` | `POST /senaryolar/coz` returns parameters, then `senaryoBaslat` (exists) | P1 |
| Detail. | Results as `senaryo-karsilastirma` card in page, explain each total, sources. Clearly labelled "Benzetim" (simulation). | X Card `senaryo-karsilastirma`, `Sources` | C1, C8 | P0 (label), P1 (rest) |
| Running scenario. | Live steps in run strip and timeline. | `ThoughtChain`, X `notification` | C9 | P1 |
| No follow-up. | "Bu senaryodan kural taslağı hazırlayın" creates a rule draft. | `Actions` | C5 | P2 |

### 6.19 Yönetim: Kârlılık (`/yonetim/karlilik`)

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Filters in URL (`tur`, more), bar chart with zero line, data table. | NL filter and compare: "Çözüm ortakları ile bayileri karşılaştırın". | `Sender`, `Suggestion`, X Card `karlilik-karsilastirma` | C4 | P2 |
| Numbers. | Explain each channel's margin from server breakdown. | `Actions`, `Sources` | C1 (`karlilik-satiri`) | P1 |
| Chart. | "Bu grafikte ne görüyorum?" text summary from server templates. | `Actions` | C1 (`grafik`) | P2 |

### 6.20 Asistan (`/asistan`) and the shell

| Current state | AI-first augmentation | Ant Design X | Server contract | Priority |
|---|---|---|---|---|
| Page and desktop drawer share one VM. Modes, scope chips, prompts, conversations, bubbles, tool steps, 4 cards, stop button, sample label. Run strip polled. | Streaming at scale: move stream handling to a single adapter with backpressure and abort. Evaluate `@ant-design/x-sdk` (`useXChat`, `XStream`) by ADR. Keep port contract. | `Bubble.List`, `Sender`, `ThoughtChain` | `/asistan/sor` (exists), C9 | P0 |
| Answers have no feedback. | Thumbs up or down with reason, copy. Feeds quality loop. | `Actions.Feedback`, `Actions.Copy` | C11 | P1 |
| Sources shown as card. | Inline citations in answer text and a sources footer. | `Sources` (inline + list) | C8 | P0 |
| Conversations are local store. | Persist conversations per user and tenant on server. Resume card. Artifact shelf for drafts. | `Conversations`, `FileCard` | `GET/POST /asistan/konusmalar`, C5 | P1 |
| Ara mode searches pages only. | Search records too, grouped by type. | `Suggestion` | C12 | P1 |
| Run strip on desktop only. | Phone: run count badge in "Daha fazla" tab and a list page. Desktop: live updates. | X `notification`, `ThoughtChain` | C9 | P1 |
| Phone intent entry missing on non-assistant screens. | Phone `Sender` sheet from header (see 6.1). | `Sender` | C2 | P0 |
| No audit view. | Owner can open "Asistan kayıtları" (tool calls, scope, who). | antd Table (Pro), `ThoughtChain` per entry | C11 | P2 |

### 6.21 Out of scope

- `giris` (login) and `hata` (not found, no permission): no AI. Login must stay deterministic.
  `yetki-yok` may show "Kime sorabilirim?" from Yardım data (P2).

## 7. PoC to scale: cross-cutting work

| Topic | Proposal | Priority |
|---|---|---|
| One explain mechanism | `aciklama-paneli` + C1 everywhere. One component, one contract, many `nesne` types. | P0 |
| Context Scope Bar | Show screen, month, partner, filters under `sayfa-basligi`. Same source as `AsistanBaglami`. | P0 |
| Phone parity | Intent sheet, explain bottom sheet, run list on phone. Accept at 320 CSS px first. | P0 |
| Action manifest | C6 drives every `Actions` bar. No hard-coded AI actions in features. | P0 |
| Catalog growth rule | New X Card only with `tanim`, validator, test, phone and desktop look, a11y notes. | P0 |
| Bundle | Keep X lazy (already lazy in `NiyetCubugu`). Inline `Actions`/`Sources` on every screen need a light entry chunk. Measure with real network evidence. | P1 |
| Quality loop | Feedback (C11), offline eval set from 19ekim simulation questions, regression tests for "numbers only from trace". | P1 |
| Tenant and scope | Conversation store keyed by user, project, role (exists in `konusmaDeposu`). Server enforces again. | P0 |
| Accessibility | X components: check focus (no enclosing ring), 14 px minimum, keyboard on `Prompts`, `Suggestion`, `Actions`. Override via `XSaglayici` tokens. | P0 |
| Honesty | Every AI surface shows `uretim` (kural or yapay zeka), data time, sample or simulation label. | P0 |

## 8. Suggested order

1. P0 contracts: C1, C2, C6, C8 and the `simulasyon` flag. Explain panel and scope bar.
2. P0 screens: Satır, Ay, Bugün, Ödemeler explain. Kararlar and Ödeme talepleri drafts with ChangeSet. Ay kapanışı live steps (C9).
3. Phone parity (intent sheet, explain sheet).
4. P1: NL filters (C4), next best actions (C3), record search (C12), feedback (C11), new X Cards.
5. P2: drafts for messages, chart summaries, audit view, comparisons.

## 9. Open questions for the owner

1. Is `@ant-design/x-sdk` allowed? It needs an ADR and a compatibility check with antd 6.6.8.
2. Which actions count as "money"? Proposed: payment approve, payment action, month close step, rule publish, decision with `etki_tutari`.
3. Should conversations be stored on the server? Retention period?
4. Is document reading (invoice extraction) in scope for the first backend?
5. Who owns the next best action rules: product or finance?

## 10. Verification status

- Files read and versions observed: done.
- Browser, backend and test runs: `not_run`. This is a research note only.
- Reader test of the Turkish UI strings that these features will need: `not_run`.
