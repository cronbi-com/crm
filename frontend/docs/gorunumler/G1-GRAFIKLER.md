# G1 — Grafikler (phone)

Views, in order:
1. **Aylar** (`/hakedis`, feature `hakedis`, route `hakedis-aylar`): monthly earnings bar chart
   (`Grafik`, last 12 months from the API), under it the month rows as cards with status tags.
   The owner and a partner both use it; sentences depend on role (see existing view model).
2. **Kârlılık** (`/yonetim/karlilik`, feature `yonetim-karlilik`): collections vs partner payments
   line chart by month, then per-type/per-partner rows as cards with Statistic numbers.
3. **Özet** (`/yonetim`, feature `yonetim-ozet`): add a donut chart of this month's partner
   payments by partner type to the phone view (keep the dark answer block, the single primary
   button and the existing Statistic cards). If the API lacks the split, extend `ozet` domain.

Phone entry files: `src/ozellik/hakedis/telefon.tsx` must still render the other hakedis routes
(`hakedis-ay`, `hakedis-satir`) by reusing the existing page components for those routes.

You own: `src/ozellik/hakedis/` (new `telefon.tsx`, `telefon/`, shared hooks), `src/ozellik/yonetim-karlilik/`,
`src/ozellik/yonetim-ozet/`, their translation files, API domains `hakedis`, `karlilik`, `ozet`.
