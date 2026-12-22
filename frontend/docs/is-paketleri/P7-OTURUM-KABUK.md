# P7 — Session, login, roles, error pages, Keycloak readiness

Agent: Codex. Use 10+ parallel sub-agents.

## You own
`src/ozellik/giris/`, `src/ozellik/hata/`, `src/ceviri/tr/{giris,hata}.json`,
`api/paths|schemas/oturum.yaml`, `src/baglanti/api/mock/oturum.ts`, adapter implementations in
`src/baglanti/oturum/` (P0 owns the port interface), matching tests.

## Deliver
1. `/giris` — plain Turkish login (e-posta + parola for Frappe session; CSRF handled as the
   TradeHub admin panel does: token kept in memory, `credentials: "include"`), error messages
   that say what to do. Logout. Session-expired flow returns to the same URL after login.
2. `frappeSession` adapter fully implemented against Frappe endpoints (`/api/method/login`,
   `/api/method/logout`, session user), with MSW mocks and tests.
3. `keycloak` adapter behind a config flag: OIDC Authorization Code + PKCE flow design and
   implementation with a mock identity provider in tests; document how Frappe trusts Keycloak
   (identity provider login creating a Frappe session) in `docs/kararlar/`.
4. Role-aware navigation data (which routes a role may see) consumed by the shell via the
   existing registry; 403 page ("Bu sayfayı görme izniniz yok."), 404, 500 and offline pages in
   plain Turkish with one clear action each.
5. Development role switcher (mock only, hidden in production builds) to view the app as
   Sahip, Muhasebe, Operasyon, Ağ lideri, Ortak (each of the 4 partner types).
