# P3 — Partner: Ödemelerim, Belgelerim, Profilim, Yardım

Agent: Claude. Use 10+ parallel subagents.

## You own
`src/ozellik/{odemeler,belgeler,profil,yardim}/`, their `src/ceviri/tr/*.json`,
`api/paths|schemas/{odemeler,belgeler,profil}.yaml`, `src/baglanti/api/mock/{odemeler,belgeler,profil}.ts`,
`testler/e2e/{odemeler,belgeler,profil,yardim}*`.

## Screens
1. `/odemeler` — payments made and waiting, each with date sentence, amount excluding VAT,
   VAT and withholding (stopaj) as separate plainly named lines, status tags.
2. `/belgeler` — which invoice the partner must issue: numbered steps, amounts to write on the
   invoice, upload of the issued invoice (file input with Turkish messages; mock only stores
   metadata), status of matching. Kadrolu uzman sees "Priminiz bordroya eklenir." instead.
3. `/profil` — partner details rendered by the schema-driven form from the type's JSON Schema
   (`GET /api/v1/sema/ortak-turu/{tur}`) plus tax profile summary; save with Turkish
   validation. Proves zero-code fields: add a field in mock schema and it appears.
4. `/yardim` — who to ask, plain FAQ as numbered answers, contact actions.
