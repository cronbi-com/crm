# P1 — Partner: Bugün and Hakediş

Agent: Claude. Use 10+ parallel subagents.

## You own
`src/ozellik/bugun/`, `src/ozellik/hakedis/`, `src/ceviri/tr/bugun.json`,
`src/ceviri/tr/hakedis.json`, `api/paths/ozet.yaml`, `api/paths/hakedis.yaml`,
`api/schemas/ozet.yaml`, `api/schemas/hakedis.yaml`, `src/baglanti/api/mock/ozet.ts`,
`src/baglanti/api/mock/hakedis.ts`, `testler/e2e/bugun*`, `testler/e2e/hakedis*`.

## Screens
1. `/` Bugün — order exactly as in `docs/plan/03-FRONTEND_PLANI.md` "Ortak için Bugün":
   dark answer block (this month's earnings + payment date sentence), level block (this month's
   collection, current rate, amount to next level, written as sentences), numbered to-do list,
   last three movements + "Hepsini görün". Role-aware: kadrolu uzman sees salary, quota and
   prim; mevcut müşteri sees free-usage months, never cash.
2. `/hakedis` — months list (phone rows / desktop table), each month with a sentence, status
   (açık, ön kapanış, onaylı, ödendi) as distinct tags, filter by year in search params.
3. `/hakedis/:ay` — month detail: summary sentences, lines grouped by customer and period
   (ilk 12 ay, 2. yıl ...), contribution type (tanıştırma / satışı kapatma), level reached.
4. `/hakedis/:ay/satir/:no` — "Bu tutar neden bu kadar?": numbered plain-Turkish explanation
   rendered from the server trace (see example in the plan), rule set version, source event,
   and a link back. Corrections and reversals shown as separate, clearly worded rows.
