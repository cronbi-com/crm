# P2 — Partner: Ağım, Müşterilerim, Bağlantılarım

Agent: Claude. Use 10+ parallel subagents.

## You own
`src/ozellik/ag/`, `src/ozellik/musteriler/`, `src/ozellik/baglantilar/`, their
`src/ceviri/tr/*.json`, `api/paths|schemas/{ag,musteriler,baglantilar}.yaml`,
`src/baglanti/api/mock/{ag,musteriler,baglantilar}.ts`, `testler/e2e/{ag,musteriler,baglantilar}*`.

## Screens
1. `/ag` — the partner's network tree as an accessible, phone-friendly list (levels as indented
   rows with clear words "1. seviye", not only indentation), totals only where the visibility
   policy allows; hidden data shown as a plain sentence ("Bu bilgiyi göremezsiniz.").
2. `/ag/:kod` — one downline partner: what they brought, limited by policy.
3. `/musteriler` — my customers with sentences (who, since when, how much they paid, whether
   the introduction is still valid and until which date), filter in search params.
4. `/baglantilar` — my tracking links: copy button (clipboard with Turkish confirmation),
   share text, validity period of my type ("Bu bağlantı 120 gün geçerlidir."), click and
   conversion counts as sentences. Explain cookie/validity plainly.
Mock scoping: a partner only receives own subtree per the type's visibility policy.
