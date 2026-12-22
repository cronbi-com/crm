# Görünüm paketleri: ortak kurallar (önce bunu okuyun)

You are one of seven parallel workers. Each worker builds new **phone views** for a few screens of the
Sales Partner panel. The owner reviews progress live on http://localhost:5600, which serves the
integration branch `ui-estetik`. An orchestrator merges your commits there while you keep working.

Read `AGENTS.md` first (sections 3, 4, 5, 6 are binding). Then read your own package file here.

## The owner's decisions for this round (MUST)

1. **Phone first, 320 CSS px first.** Build every view for 320 px, then check 360, 375, 390 and
   landscape phone (844×390). Desktop is a later job. Do not build desktop views now.
2. **Phone code and desktop code never load on the other profile.**
   - Put the phone entry in `src/ozellik/<feature>/telefon.tsx` (default export: page component with
     prop `adresKimligi`, choosing the screen by route id like `index.tsx` does).
   - Put phone-only parts in `src/ozellik/<feature>/telefon/`.
   - The loader `src/uygulama/ozellikYukleyici.ts` loads `telefon.tsx` only in the phone shell and
     `index.tsx` (or a future `masaustu.tsx`) in the desktop shell. Each is its own chunk.
   - Do **not** edit `index.tsx` or the existing desktop view files. The desktop keeps the current
     view until the desktop round.
   - Phone code must not import desktop view files and vice versa. Lint enforces this for
     `telefon*` and `masaustu*` paths. ViewModel hooks (`use*.ts`), `model.ts`, `sorgular.ts` are
     shared and may be extended (add fields, do not break existing ones).
   - Heavy libraries load only when their view appears: use the catalog `Grafik` part
     (`src/katalog/Grafik`, ECharts loaded by dynamic import). Never import `echarts` directly.
3. **No tests.** Do not run vitest, Playwright or `npm run kalite`. Do not write new tests.
   Allowed checks: `npm run typecheck`, `npx eslint <your paths> --max-warnings 0`,
   `npx prettier --write <your paths>`, `npm run denetim:metin`, `denetim:ceviri`, `denetim:odak`,
   `denetim:hareket`, `denetim:kontrast`, `npm run api:tipler` and `api:denetim` if you change the API.
   You may run your own dev server on `$PANE_PORT` (`PORT=$PANE_PORT npm run dev`) and look at your
   screens at 320 px with the browser tool to check the look. Never use port 5600.
4. **Rich Ant Design and Ant Design X.** Use real antd components (Card, Statistic, Tag, Badge,
   Segmented, Tabs, Collapse, Timeline, Tree, Drawer, List rows, Avatar, Progress, Calendar parts,
   Empty, Result, Skeleton, Descriptions where no table is forbidden) styled through tokens.
   The owner liked the run-strip cards (`src/ozellik/asistan/parcalar/parcalar.module.css`, class `.is`):
   white surface, `var(--sp-yaricap-buyuk)`, `var(--sp-golge-yuzey)`, generous padding, no border.
   Clusters must be clearly separated (own surface + spacing); people/groups must never blur together.
5. Every number comes from the API. The frontend never computes commission, tax or totals that the
   server does not send. Counting list items for display is fine. Each number has a plain Turkish
   sentence next to it.
6. Turkish UI text in `src/ceviri/tr/<feature>.json` (keys English). Plain sentences, "siz" address,
   no semicolons or em dashes. Readable text ≥ 14 px, body 16 px. Touch targets ≥ 44 px (48 coarse).
7. Focus: never add an enclosing focus ring. Motion: tokens only. No coloured stripe on a rounded edge.
   One primary button per screen. Branded antd Select only.

## API and mock data

If a view needs data the API does not give, extend only the API domain files your package owns:
`api/paths/<domain>.yaml`, `api/schemas/<domain>.yaml`, the mock `src/baglanti/api/mock/<domain>.ts`
(derive values from the generated fixtures in `src/baglanti/api/mock/veri/`, never invent amounts
that contradict them). A new domain also needs a `$ref` line in `api/openapi.yaml`; add only your
line. Then run `npm run api:tipler`. The orchestrator regenerates `tipler.ts` on merge conflicts.

## Work order and commits

- Build your views **in the order listed** in your package. Finish one view fully, then the next.
- After each finished view: run the allowed checks, then commit on your branch with a Turkish
  conventional message, e.g. `feat(ag): telefon ağaç görünümü`. No AI trailers. Never push.
  Never touch `main` or `ui-estetik`.
- After each commit run
  `runpane report --state ready --summary "<view> bitti, <commit sha>"` so the orchestrator can merge it
  and the owner can see it on 5600. Then continue with the next view without waiting.
- When all your views are done: `runpane report --state done --summary "<package> bitti"`.
- Do not ask the person questions. Decide sensibly, note the decision in the commit body.
- If truly blocked: `runpane report --state blocked --question "<one line>"`.
