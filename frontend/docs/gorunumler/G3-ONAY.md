# G3 — Onay ve gelen kutusu (phone)

Views, in order:
1. **Kararlar** (`/yonetim/kararlar`, feature `yonetim-kararlar`): an inbox queue. Segmented filter
   (Bekleyen / Geciken / Tamamlanan) with counts as Badges, then decision cards ordered by due date,
   each with the reason, the amount sentence, due date and its one action. Overdue ones stand out
   (warning tone, icon and the word "Gecikti"). Keep the existing decision slot behaviour.
2. **Ödeme talepleri** (`/yonetim/odemeler`, feature `yonetim-odemeler`): an approval view.
   Requests grouped by status, each request a card with partner avatar, amount, tax breakdown sentence
   from the API, and approve/hold actions with a confirmation Drawer. Bulk approval only if the API
   supports it. Money actions always need an explicit confirm step.

You own: `src/ozellik/yonetim-kararlar/`, `src/ozellik/yonetim-odemeler/`, their translation files,
API domain `yonetim` (decision and payment-request paths only).
