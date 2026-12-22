# Masaüstü turu: ortak kurallar

The phone round is finished and merged (`telefon.tsx` + `telefon/` in each feature). Now build the
**desktop views** for the same screens. Read `00-ORTAK.md` first; every rule there still applies
(no tests, tokens only, plain Turkish, no focus rings, numbers only from the API, one primary button,
rich antd / Ant Design X, the owner likes the run-strip `.is` card style). Changes for this round:

1. Put the desktop entry in `src/ozellik/<feature>/masaustu.tsx` (default export page component with
   `adresKimligi`, choosing the screen by route id) and desktop-only parts in
   `src/ozellik/<feature>/masaustu/`. The loader loads `masaustu.tsx` only in the desktop shell
   (≥ 1024 px). Desktop code must not import `telefon.tsx` or `telefon/` (lint enforces it).
   Reuse the shared ViewModels (`use*.ts`), `model.ts`, `sorgular.ts`, `parcalar/`, the catalog.
   Move a phone part into `parcalar/` only if it is truly layout-neutral; then update both imports.
2. Do not edit `index.tsx` or the old desktop view files. After your `masaustu.tsx` exists the old
   desktop view is no longer loaded; leave the old files in place (cleanup is a later task).
3. Desktop is not a stretched phone. Use the space: two or three columns, side panels, tables with
   contained scroll and min column widths, larger charts (`Grafik` with `yukseklik` 320–400),
   sticky filter bars, master–detail split views. Check at 1024×768 first, then 1280×800 and
   1440×900. No page horizontal overflow; text ≥ 14 px, body 16 px.
4. The same URL works on both profiles. Search params and route ids stay the same as the phone
   version, so a shared link opens the same state on desktop.
5. If you need data the phone round did not add, extend only your own API domains (as in 00-ORTAK.md).
6. Commit after each finished view (Turkish conventional commit, no AI trailers, never push, never
   touch `main` or `masaustu`). Do not run tests. Allowed checks: typecheck, eslint on your paths,
   prettier, the `denetim:*` scripts, `api:tipler`, `api:denetim`. For a look at the screen, run
   your own dev server on the port your brief gives and take screenshots with a small headless
   Chromium script (the shared browser pane cannot register the mock worker). Never use port 5600.

## Desktop pattern per package

- **G1 Grafikler:** Aylar: chart and month table side by side or chart on top + table. Kârlılık:
  wide line chart, then type and partner tables. Özet: answer block + donut + Statistic grid.
- **G2 Ağ:** wide tree with connector lines on the left, the selected partner's detail panel on the
  right (master–detail). `/ag/$kod` shows the same split with that partner selected.
- **G3 Onay:** inbox: list of decisions/requests on the left, the selected item's detail and actions
  on the right. Ödeme talepleri: a table with row selection for bulk approve plus a detail panel.
- **G4 Liste–ayrıntı:** Ortaklar and Müşteriler as split view: filterable table on the left, detail
  (Tabs) on the right, URL keeps the selected code. `/musteriler/$musteriKodu` must work on desktop.
- **G5 Zaman çizelgesi:** Ödemelerim: year summary + timeline column + pending card side column.
  Bugün: dashboard grid with the activity feed as a side column. IzAdimlari stays shared.
- **G6 Karşılaştırma–matris:** Senaryolar: current vs draft in true side-by-side columns + bar chart.
  Ortak türleri: a real matrix table (rule blocks × types) with check/cross cells, tier table,
  type comparison in two columns.
- **G7 Takvim–huni:** Ay kapanışı: steps on the left, a full month calendar grid (antd Calendar
  styled with tokens, events in day cells) on the right. Bağlantılar: funnel chart beside the step
  table, links table below.
