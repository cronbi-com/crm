# P6 — Assistant: Ant Design X, X Cards, intent surface, run strip

Agent: Codex. Use 10+ parallel sub-agents.

## You own
`src/ozellik/asistan/`, `src/ceviri/tr/asistan.json`, `api/paths|schemas/asistan.yaml`,
`src/baglanti/api/mock/asistan.ts`, the assistant adapter implementation under
`src/baglanti/asistan/` (the port interface is P0's; implement adapters only), matching tests.

## Deliver
1. Intent surface (fills `IntentSurfaceSlot`): modes Ara / Sor / Taslak hazırla / İşlem yap
   with visible scope chips (current page, month, partner); Cmd/Ctrl+K opens it.
2. Assistant panel with Ant Design X (Sender, Bubble list, Prompts with suggested questions in
   plain Turkish, Conversations, Attachments where useful). Show only real tool steps
   (ThoughtChain-like list of tool calls with status), never private reasoning.
3. X Cards / declarative cards rendered only from a whitelisted catalog: hakediş açıklama
   kartı, senaryo karşılaştırma kartı, karar kartı, kaynak kartı. Cards carry source and time.
4. Mock assistant runtime: deterministic, clearly labelled "Örnek asistan" — answers from the
   mock API data via semantic tools (ozet_getir, hakedis_acikla, senaryo_calistir,
   kural_taslagi_hazirla). Drafts only; publishing/payment tools do not exist. Every tool
   call is listed with inputs and result.
5. Run strip (fills `RunStripSlot`): long jobs (ay kapanışı, senaryo, aktarım) as persistent,
   openable items with real states from the mock API.
6. MCP-ready adapter interface documented in `docs/kararlar/` (how a real MCP/agent backend
   plugs in later; scopes, HITL approval boundary).
