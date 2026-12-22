# G5 — Zaman çizelgesi ve hareketler (phone)

Views, in order:
1. **Ödemelerim** (`/odemeler`, feature `odemeler`): the partner's payment history as an antd
   `Timeline` grouped by month (month header cards), each payment with amount sentence, status tag
   and document link. A Statistic card on top with the total paid this year if the API gives it.
2. **Son hareketler on Bugün** (`/`, feature `bugun`): an activity feed section (new customer,
   payment received, level reached, payment made) as a compact Timeline. Data from a new
   `GET /hareketler` endpoint in a new API domain `hareketler` (derive events from fixtures).
   Keep everything else on Bugün as it is; add the feed in the phone view after the existing sections.
3. **Hesap adımları** (`/hakedis/$ay/$satir` trace): do NOT edit the hakedis feature (G1 owns it).
   Instead polish the catalog part `src/katalog/IzAdimlari/` for phone (Timeline already used):
   larger numbered markers, the final result step as a highlighted card. Keep its props.

You own: `src/ozellik/odemeler/`, `src/ozellik/bugun/` (phone files and shared hooks),
`src/katalog/IzAdimlari/`, their translation files, API domains `odemeler`, `hareketler` (new).
