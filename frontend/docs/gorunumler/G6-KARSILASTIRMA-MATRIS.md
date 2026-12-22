# G6 — Karşılaştırma ve matris (phone)

Views, in order:
1. **Senaryolar** (`/yonetim/senaryolar` and scenario detail, feature `yonetim-senaryolar`):
   comparison of the current rule set vs the draft. On phone: Segmented switch "Şimdiki / Taslak /
   Fark", difference cards per partner type with up/down tags and amount sentences, a small bar chart
   (catalog `Grafik`) of the difference by type.
2. **Ortak türleri** (`/yonetim/turler`, type detail and rule version routes, feature
   `yonetim-turler`): a matrix of which rule block applies to which partner type. On phone the matrix
   becomes one card per type with check/cross tags per rule block, and a tier table (level → turnover
   threshold → rate) as a compact grid that scrolls inside its own box. Type comparison: pick two types
   with branded Select and see their rules side by side as stacked cards.

You own: `src/ozellik/yonetim-senaryolar/`, `src/ozellik/yonetim-turler/`, their translation files,
API domains `senaryolar`, `turler`, `kurallar`.
