# P5 — Owner: Ortaklar, Ortak türleri, Kural sürümleri, Senaryolar, Karlılık

Agent: Claude. Use 10+ parallel subagents. This package proves the flexibility model.

## You own
`src/ozellik/{yonetim-ortaklar,yonetim-turler,yonetim-senaryolar,yonetim-karlilik}/`, their
`src/ceviri/tr/*.json`, `api/paths|schemas/{ortaklar,turler,kurallar,senaryolar,karlilik,sema}.yaml`,
`src/baglanti/api/mock/{ortaklar,turler,kurallar,senaryolar,karlilik,sema}.ts`, matching tests.

## Screens
1. `/yonetim/ortaklar`, `/yonetim/ortaklar/:kod` — partner list and detail (type, start date,
   performance sentences, customers, earnings), filters in search params.
2. `/yonetim/turler` — partner types; create a new type with name, contributions, payment mode
   (nakit / ücretsiz kullanım / bordro), visibility policy and type fields (JSON Schema field
   builder producing a schema; no code needed).
3. `/yonetim/turler/:tur` and `/yonetim/turler/:tur/kurallar/:surum` — rule set versions
   (taslak / onaylı, effective date as a sentence), ordered rule blocks from the block catalog
   (takip süresi, taban oran, kota, kıdem, hak kazanma, pay bölme, maaş ve prim, ücretsiz
   kullanım, ağ payı, geri alma, ödeme takvimi, koşullu kural); each block's settings form is
   rendered from its server-provided JSON Schema; each block shows its plain Turkish summary
   from the server. Conditional rule block editor: a guided "Eğer … ise … olsun" builder
   producing JSONLogic, with a readable Turkish preview. Approved versions are read-only;
   "Yeni taslak açın" copies them. Publishing requires running a scenario first.
4. `/yonetim/senaryolar/:no` — scenario result: old vs draft totals side by side as sentences,
   per type and per month, biggest changes listed; built from mock scenario data derived from
   the simulation.
5. `/yonetim/karlilik` — contribution margin per project, partner type and partner, with the
   formula written as a sentence; desktop table + phone rows; charts only below the summary.
Seed the four types and their rule sets from `veri/simulasyon/KURAL_INCELEMESI.md` and the
user decisions in `veri/simulasyon/uret2.py` header.
