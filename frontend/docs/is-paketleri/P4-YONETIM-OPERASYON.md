# P4 — Owner: Özet, Kararlar, Ay kapanışı, Ödeme talepleri, Vergi

Agent: Claude. Use 10+ parallel subagents.

## You own
`src/ozellik/{yonetim-ozet,yonetim-kararlar,yonetim-ay-kapanisi,yonetim-odemeler,yonetim-vergi}/`,
their `src/ceviri/tr/*.json`, `api/paths|schemas/{yonetim,vergi}.yaml`,
`src/baglanti/api/mock/{yonetim,vergi}.ts`, matching `testler/e2e/*`.

## Screens
1. `/yonetim` — 5-second screen: only three sentences (payout this month, contribution margin
   left to the company, number of decisions waiting) and one primary button "Kararları görün".
   No chart in the first viewport. Details below the fold.
2. `/yonetim/kararlar` — decision queue: each decision as a KararKarti with what, why, effect
   amount and two choices; fill the shell's `KararKuyruguSlot` via the registry.
3. `/yonetim/ay-kapanisi/:ay` — states açık → ön kapanış → onaylı → ödeme talebi açıldı as
   numbered steps; "Ayı kapatın" only for Sahip role; shows recalculation differences from the
   server; confirmation dialog in plain Turkish. Never auto-runs.
4. `/yonetim/odemeler` — payment requests per partner with excl-VAT, VAT, stopaj, document
   status; filters in search params; bulk approve only for Sahip, with confirmation.
5. `/yonetim/vergi` — tax profiles (legal form, VAT rate, withholding, document type) as data
   from the server with a visible note "Oranları mali müşavir onaylamalıdır."
Role checks are server-side in mocks; UI hides actions the role cannot do.
