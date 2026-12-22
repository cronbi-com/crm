# G4 — Ana liste ve ayrıntı (phone)

On phone, master–detail means: the list screen, then tapping a row opens the detail as its own
screen (URL changes, back button returns to the same list position and filters).

Views, in order:
1. **Ortaklar** (`/yonetim/ortaklar` and the partner detail route, feature `yonetim-ortaklar`):
   search box, Segmented/Select filters in search params (type, status), partner cards with avatar
   initials, type tag, this month's earning sentence. Detail: header card, Statistic cards,
   Tabs (Özet, Müşteriler, Ödemeler, Kurallar) with lazy tab content.
2. **Müşteriler** (`/musteriler`, feature `musteriler`): same pattern for customers: list with
   search and filters, detail with the customer's payments as a list and which partner brought them.

You own: `src/ozellik/yonetim-ortaklar/`, `src/ozellik/musteriler/`, their translation files,
API domains `ortaklar`, `musteriler`.
