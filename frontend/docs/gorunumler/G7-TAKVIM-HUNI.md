# G7 — Takvim ve huni (phone)

Views, in order:
1. **Takvim** on the month close screen (`/yonetim/ay-kapanisi`, feature `yonetim-ay-kapanisi`):
   a phone calendar: a month strip with dots on event days, then an agenda list grouped by day with
   payment days, month closes and link expiry dates (influencer links valid n months). Data from a new
   `GET /takvim?ay=2026-11` endpoint in a new API domain `takvim`. Keep the month close steps view
   as the first section and put the calendar after it.
2. **Huni** on links (`/baglantilar`, feature `baglantilar`): a funnel (catalog `Grafik`, funnel type)
   for click → sign-up → customer → collection, with each step's count as a sentence and the drop
   between steps. Counts come from the API: extend `baglantilar` domain and mock.

You own: `src/ozellik/yonetim-ay-kapanisi/`, `src/ozellik/baglantilar/`, their translation files,
API domains `takvim` (new), `baglantilar`.
