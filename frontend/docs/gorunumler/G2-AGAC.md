# G2 — Ağ ağacı (phone)

Views, in order:
1. **Ağ** (`/ag`, feature `ag`, route `ag`): the partner network as a tree. Every partner has exactly
   one upline. On phone use an expandable tree (antd `Tree` styled with tokens, or nested Collapse
   rows) with: avatar initials, name, type tag, level, this month's earning sentence, customer count.
   First level open, deeper levels collapsed. A summary card on top ("Ağda 48 ortak var.").
   Respect the visibility policy the API returns (hidden names, hidden totals).
   A partner sees only themself and their downline. The owner sees the whole network.
2. **Ağ ortağı** (`/ag/$kod`, route of the partner detail in the same feature): a header card for the
   partner, a monthly earnings list, and a breadcrumb-like path of uplines back to the viewer.

You own: `src/ozellik/ag/` (new `telefon.tsx`, `telefon/`, shared hooks), `src/ceviri/tr/ag.json`,
API domain `ag`.
