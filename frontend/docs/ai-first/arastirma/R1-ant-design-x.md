# R1: Ant Design X 2.10 and X Cards 2.10 inventory for the AI-first partner panel

Research date: 19 November 2026 Thursday. Scope: read-only research. Nothing was installed.

## 1. Evidence and method

| Evidence | Source | Status |
| --- | --- | --- |
| Installed versions | `package.json`, `node_modules/@ant-design/*/package.json` | observed |
| Props and types | `node_modules/@ant-design/x/es/**/*.d.ts`, `node_modules/@ant-design/x-card/es/**/*.d.ts` | observed |
| Runtime behaviour (a11y, validation, lazy imports) | `node_modules/@ant-design/x/es/**/*.js`, `node_modules/@ant-design/x-card/es/A2UI/*.js` | observed (static reading, not executed) |
| Latest registry versions and peers | `npm view <pkg> version peerDependencies dependencies` on 19 November 2026 | observed |
| Not-installed package APIs (x-sdk, x-markdown) | `unpkg.com/<pkg>@2.10.0/es/**/*.d.ts` and x.ant.design pages | read from the web, not from local files |
| Release notes | x.ant.design/changelog | read from the web |
| Built chunk sizes | existing `dist/assets` (built 19 November 2026 00:55) | observed, may be stale |
| Browser behaviour, screen reader output | none | `not_run` |

Project rules that frame this report: `AGENTS.md` (sections 2, 3, 5) and
`~/.claude/skills/coding-standards/references/ai-first-ui.md` (AI-first master page, semantic
architecture, trust boundary). X and X Cards are agent surfaces only. They do not replace the
registry, policy or runtime. The AI may only render catalog parts from `src/katalog/`.

## 2. Package matrix

| Package | Installed | Latest on npm | Peer dependencies | Runtime deps worth noting | Role |
| --- | --- | --- | --- | --- | --- |
| `antd` | 6.6.8 | 6.7.1 | react, react-dom >= 18 | rc-component family, dayjs | Base UI |
| `@ant-design/x` | 2.10.0 | 2.10.0 (dist-tags: latest 2.10.0, beta 2.8.0-beta.1, alpha 2.0.0-alpha.17) | antd ^6.1.1, react >= 18, react-dom >= 18 | **mermaid ^11.12.1**, **react-syntax-highlighter ^16.1.0**, lodash.throttle, cssinjs | Agent UI components |
| `@ant-design/x-card` | 2.10.0 | 2.10.0 | react, react-dom >= 18 (no antd peer) | rc-util, classnames, icons | A2UI v0.8/v0.9 card renderer |
| `@ant-design/x-markdown` | **not installed** | **2.10.0** | react, react-dom >= 18 | marked ^16.2.1, dompurify ^3.2.6, html-react-parser ^5.2.13, **katex ^0.16.22** | Streaming Markdown renderer |
| `@ant-design/x-sdk` | **not installed** | **2.10.0** | react, react-dom >= 18 | @rc-component/util only | Chat data flow: `useXChat`, `useXConversations`, `XRequest`, `XStream`, chat providers |
| `@ant-design/x-skill` | **not installed** | **2.10.0** | none | ora, figlet, progress | Dev-time CLI that installs AI coding skills. Not a runtime dependency. Not needed in the app. |
| `@ant-design/x-markdown-mini` | **not installed** | **1.1.1** | n/a | n/a | Mini-program (WeChat etc.) Markdown. Not relevant for this web app. |
| `@ant-design/pro-components` | **not installed** | latest **2.8.10** (peer antd ^4.24.15 or ^5.11.2), beta **3.1.15-9** (peer antd ^6.0.0) | | | Still no stable antd 6 release. ADR `docs/kararlar/0001-yigin.md` decision stays valid. |

Notes:

- The npm descriptions of `x-sdk` and `x-markdown` say "placeholder", but both ship real code at
  2.10.0 (x-sdk unpacked 3.3 MB, x-markdown 6.2 MB, mostly dist and katex fonts).
- In 2.0.0 (22 November 2025) the old monolith was split. `useXAgent` was removed. `useXChat`,
  `XRequest` and `XStream` now live in `@ant-design/x-sdk`. Markdown moved to
  `@ant-design/x-markdown`. Do not look for these in `@ant-design/x` 2.x.
- `antd` 6.7.1 exists. Upgrading is a separate decision. `@ant-design/x` 2.10.0 accepts it
  (`^6.1.1`).
- Release cadence: 2.6.0 (17 April 2026), 2.7.0 (30 April 2026), 2.8.0 (8 June 2026),
  2.9.0 (23 July 2026), 2.10.0 (29 October 2026). All four X packages move in lockstep.
  Pin them to the same exact version.

## 3. Current use in this repository

Observed imports under `src/`:

- `src/ozellik/asistan/AsistanPaneli.tsx`: `Bubble`, `Conversations`, `Prompts`, `Welcome`.
- `src/ozellik/asistan/NiyetYuzeyi.tsx`, `parcalar/senderRef.ts`: `Sender`.
- `src/ozellik/asistan/parcalar/AracAdimlari.tsx`: `ThoughtChain`.
- `src/ozellik/asistan/parcalar/XSaglayici.tsx`: `XProvider` with a Turkish `locale` object built
  from i18n keys (X ships only `en_US` and `zh_CN`).
- `src/ozellik/asistan/kartlar/AsistanKartlari.tsx`, `kartlar/katalog.ts`: `XCard`,
  `registerCatalog`, `XAgentCommand_v0_9`.
- The panel is already lazy: `src/ozellik/asistan/index.tsx` and `NiyetCubugu.tsx` use
  `lazy(() => import('./AsistanPaneli'))`. The built chunk `AsistanPaneli-*.js` is 180 KB raw and
  about 57 KB gzip. It does not contain the mermaid library (only two string references), so the
  barrel import is tree-shaken correctly in the production build.

## 4. Component inventory: `@ant-design/x` 2.10.0

Common conventions for every X component (observed in the `.d.ts` files):

- Semantic styling: `classNames` and `styles` keyed by named slots (`root`, `content`, ...),
  plus `rootClassName` and `prefixCls`. Use these with our CSS variables. Do not hard-code values.
- Global defaults: every component has a key in `XProvider` (`bubble`, `sender`, `thoughtChain`
  ...) that sets `style`, `styles`, `className`, `classNames`. Conversations also accepts
  `shortcutKeys` there.
- Design tokens: X components read antd tokens and their own component tokens through
  `theme.components.<Name>` on `XProvider` (it extends antd `ConfigProvider`). A nested provider
  with the dark algorithm gives our single "dark section".
- Refs: most components expose `{ nativeElement }`.

### 4.1 Bubble, Bubble.List, Bubble.System, Bubble.Divider

- Purpose: one message (`Bubble`), a scrollable message log (`Bubble.List`), a system notice
  (`Bubble.System`) and a divider row (`Bubble.Divider`).
- Key props (Bubble): `content` (string or any object when you supply `contentRender`),
  `contentRender(content, info)`, `placement: 'start' | 'end'`, `loading`, `loadingRender`,
  `streaming` (boolean, default false), `typing` (boolean, `{ effect: 'typing' | 'fade-in', step,
  interval, keepPrefix }` or a function), `variant: 'filled' | 'outlined' | 'shadow' |
  'borderless'`, `shape: 'default' | 'round' | 'corner'`, slots `header`, `footer`, `avatar`,
  `extra` (node or `(content, info) => node`), `footerPlacement: 'outer-start' | 'outer-end' |
  'inner-start' | 'inner-end'`, `editable` (string content only) with `onEditConfirm` and
  `onEditCancel`, `onTyping`, `onTypingComplete`. `info` carries `status` (`local | loading |
  updating | success | error | abort`), `key`, `extraInfo`.
- Key props (Bubble.List): `items: BubbleItemType[]` (each item needs `key` and `role`, plus any
  Bubble prop, `status`, `extraInfo`), `role` (a map from role name to default Bubble props or a
  function of the item; built-in roles `ai`, `user`, `system`, `divider`, custom roles allowed),
  `autoScroll`. Ref: `scrollTo({ key | top: number | 'top' | 'bottom', behavior, block })`,
  `scrollBoxNativeElement`.
- Streaming: yes. Set `streaming: true` while chunks arrive. `typing` only animates string content.
  For structured agent output render our own catalog parts via `contentRender`.
- Theming: semantic keys `root, content, body, header, footer, avatar, extra` and for the list
  also `scroll, bubble, system, divider`.
- A11y (observed): no `aria-live`, `role="log"` or `aria-busy` anywhere in X. Wrap the list in a
  region we control (`role="log"`, `aria-live="polite"`, announce only on `success`, not per
  chunk). The `typing` effect must be disabled under `prefers-reduced-motion`. `fade-in` is a fade,
  which conflicts with the project motion rule (slide or clip, not fade): prefer `typing: false`.
- Weight: about 44 KB source. Always in the assistant chunk.
- Variant note: `shadow` and `outlined` create a surface. Inside an answer card this would be a
  "box inside a box". Use `borderless` inside cards.

### 4.2 Sender, Sender.Header, Sender.Switch

- Purpose: the prompt input with send, cancel, speech, attachments header and inline slots.
- Key props: `value`, `defaultValue`, `onChange(value, event, slotConfig, skill)`,
  `onSubmit(message, slotConfig, skill)`, `onCancel`, `loading` (shows the stop button),
  `disabled`, `readOnly`, `submitType: 'enter' | 'shiftEnter'`, `placeholder`, `autoSize`
  (`{ minRows, maxRows }`), `allowSpeech` (boolean or controlled `{ recording,
  onRecordingChange }`), `onPasteFile(files)`, `onPaste`, `onKeyDown` (return `false` to block),
  `components.input` (replace the textarea), `prefix`, `suffix`, `header`, `footer` (each a node
  or `(oriNode, { components: { SendButton, ClearButton, LoadingButton, SpeechButton } }) =>
  node`), `skill: { title, value, toolTip, closable }`.
- Slots (`slotConfig`): typed inline fields inside the input: `text`, `input`, `select`
  (`options: string[]`), `tag`, `content`, `custom` (`customRender(value, onChange, props,
  item)`) and `skill`. Each may have `formatResult` to serialise the value. This is the natural
  way to show the Intent Surface mode and a scoped template, e.g. "Explain [month: Kasım 2026]
  for [partner]".
- Ref: `focus({ cursor: 'start' | 'end' | 'all' | 'slot', key })`, `blur`, `insert(slots |
  text, position, ...)`, `clear`, `getValue()`, `inputElement`, `nativeElement`.
- Sender.Header: collapsible panel above the input: `open`, `onOpenChange`, `title`, `closable`,
  `forceRender`. Typical home for `Attachments` or a context manifest.
- Sender.Switch: toggle chip in the footer (`value`, `onChange`, `checkedChildren`,
  `unCheckedChildren`, `icon`, `loading`). Fits the mode toggle "Ara / Sor / Taslak hazırla".
- Streaming: not a stream renderer. `loading` plus `onCancel` drive abort.
- Theming: semantic keys `root, prefix, input, suffix, footer, switch, content`.
- A11y (observed): the slot editor is a `contenteditable` with `role="textbox"` and
  `tabIndex=0`. Skill chips use `role="button"`, the close chip has an English
  `aria-label="Close skill"` (not localisable through `locale`). The style file sets `outline:
  none` and uses `:focus-visible` rules on the root. The project forbids an enclosing focus ring,
  so we must override the root focus style to our straight-bar indicator and test it. Speech uses
  the Web Speech API: hide it where unsupported and never make it the only path.
- Weight: the largest X component (about 96 KB source). Keep it inside the lazy assistant chunk,
  or accept it in the intent bar chunk.

### 4.3 Conversations (and Conversations.Creation)

- Purpose: list of past conversations or work threads with groups, menus and a "new" button.
- Key props: `items` (`{ key, label, group, icon, disabled }` or `{ type: 'divider' }`),
  `activeKey`, `defaultActiveKey`, `onActiveChange(key, item)`, `menu` (antd `MenuProps` or a
  function per item), `groupable` (boolean or `{ label, collapsible, ...CollapsibleOptions }`),
  `creation` (`{ label, icon, align, disabled, onClick, shortcutKeyInfo }`), `shortcutKeys` (`{
  creation, items }`).
- Streaming: n/a.
- Theming: `root, creation, group, item`.
- A11y (observed): items are `<li>` with `onClick`, no `tabIndex`, no key handler. Keyboard users
  get only the configured `shortcutKeys`. This fails our keyboard rule. Either wrap the label in a
  real link or button through `label`, or use our catalog `SatirListesi` instead.
- Fit: "Work Tabs" or "Resume Card" history. Persistence must come from the server.

### 4.4 Prompts

- Purpose: clickable starter prompts or next-step suggestions, nested one level (`children`).
- Key props: `items` (`{ key, icon, label, description, disabled, children }`), `title`,
  `onItemClick({ data })`, `vertical`, `wrap`, `fadeIn`, `fadeInLeft`.
- A11y: since 2.10.0 interactive items render as native `<button type="button">`, so Tab, Enter
  and Space work and `disabled` is honoured. Turn off `fadeIn` and `fadeInLeft` (fade animation,
  not allowed by our motion rule).
- Theming: `root, list, item, itemContent, title, subList, subItem`.
- Fit: "next action" suggestions under an answer, and the empty state of the assistant.

### 4.5 Welcome

- Purpose: empty-state header for the assistant.
- Key props: `icon`, `title`, `description`, `extra`, `variant: 'filled' | 'borderless'`.
- Theming: `root, title, description, icon, extra`.
- Fit: first screen of the assistant pane. Use `borderless` to avoid an extra surface.

### 4.6 ThoughtChain and ThoughtChain.Item

- Purpose: a vertical step list of tool calls or run steps with status.
- Key props (chain): `items` (`{ key, icon, title, description, content, footer, status:
  'loading' | 'success' | 'error' | 'abort', collapsible, blink, destroyOnHidden }`),
  `expandedKeys`, `defaultExpandedKeys`, `onExpand`, `line: boolean | 'solid' | 'dashed' |
  'dotted'`.
- Key props (`ThoughtChain.Item`, standalone row): `title`, `description`, `icon`, `status`,
  `variant: 'solid' | 'outlined' | 'text'`, `blink`, `disabled`.
- Streaming: update the `status` of each step as events arrive. `blink` animates the active step.
- A11y (observed): collapsible headers are `<div onClick>`, no `role`, no `tabIndex`, no
  `aria-expanded`. Do not rely on collapse for required information. If collapse is needed, put
  a real button in `title`.
- Rule fit: this is the "Run Timeline". Only real tool events from the server go here. Never
  invent progress and never show private model reasoning.
- Theming: `root, item, itemHeader, itemIcon, itemContent, itemFooter`.

### 4.7 Think

- Purpose: a collapsible "thinking" block with a status line.
- Key props: `title`, `icon`, `loading` (boolean or node), `expanded`, `defaultExpanded`,
  `onExpand`, `blink`, `destroyOnHidden`.
- Rule fit: the AI-first rules forbid showing private chain of thought. Use Think only for a
  server-provided plain summary ("Kayıtları inceliyorum"), or do not use it. Prefer ThoughtChain
  with real events.
- A11y: header is a clickable `div`. The icon has an English `aria-label="think"`.

### 4.8 Actions (Actions.Item, Actions.Copy, Actions.Feedback, Actions.Audio)

- Purpose: a row of icon actions under a message (copy, retry, like or dislike, read aloud,
  overflow menu).
- Key props: `items` (`{ key, label, icon, onItemClick, danger, subItems,
  triggerSubMenuAction, actionRender }`), `onClick({ item, key, keyPath, domEvent })`,
  `dropdownProps`, `variant: 'borderless' | 'filled' | 'outlined'`, `fadeIn`, `fadeInLeft`.
  Sub-parts: `Actions.Copy` (`text`, `icon`), `Actions.Feedback` (`value: 'like' | 'dislike' |
  'default'`, `onChange`), `Actions.Item` (`status: 'default' | 'loading' | 'running' | 'error'`,
  `defaultIcon`, `runningIcon`, `label`), `Actions.Audio` (`status`).
- A11y (observed): items render as `<div onClick>` and Feedback as `<span>`. Icon-only actions
  depend on `label` for a tooltip. On mobile (2.9.0) the Feedback tooltip is dropped. Supply our
  own buttons through `actionRender`, or use catalog `IkincilDugme`. Touch target must be at
  least 44 by 44 CSS px.
- Fit: "Kopyalayın", "Yeniden sorun", "Kaynağı açın" under an answer. Feedback only if the server
  stores it.

### 4.9 Attachments

- Purpose: file upload area for the prompt (inline list, drop zone, placeholder).
- Key props: everything from antd `UploadProps` except `fileList`, plus `items` (Attachment
  extends `UploadFile` and FileCard props), `placeholder` (config or element, or a function of
  `'inline' | 'drop'`), `getDropContainer`, `overflow: 'scrollX' | 'scrollY' | 'wrap'`,
  `disabled`. Ref: `upload(file)`, `select({ accept, multiple })`.
- Fit: later. Partners might attach an invoice or contract. Upload must go to our API, never to
  a model provider directly.

### 4.10 FileCard and FileCard.List

- Purpose: shows a file, image, audio or video as a card.
- Key props: `name`, `byte`, `size: 'small' | 'default'`, `description`, `loading`, `src`,
  `mask`, `icon` (preset `excel`, `pdf`, `word`, `image`, `zip`, ...), `type: 'file' | 'image' |
  'audio' | 'video'`, `imageProps`, `spinProps`, `videoProps`, `audioProps`, `onClick(info, e)`.
  List: `items`, `removable`, `onRemove`, `extension`, `overflow`.
- Fit: "Artifact Shelf" entries (statement PDF, payment export). Our catalog may wrap it.

### 4.11 Folder (file tree with preview), since 2.4.0

- Purpose: directory tree plus file preview pane.
- Key props: `treeData`, `selectable`, `selectedFile`, `onSelectedFileChange`,
  `expandedPaths`, `defaultExpandAll`, `fileContentService.loadFileContent(path)`,
  `previewRender`, `directoryTitle`, `previewTitle`, `contextMenu`, `onRightClick`,
  `directoryTreeWith`. Ref: `getNode`, `addNode`, `updateNode`, `deleteNode`.
- Fit: low. The panel has no file tree. Only for a future document archive.

### 4.12 Sources

- Purpose: list of cited sources, inline or as an expandable block, with popover cards.
- Key props: `items` (`{ key, title, url, icon, description }`), `title`, `inline`,
  `expanded`, `defaultExpanded`, `onExpand`, `activeKey`, `onClick(item)`,
  `expandIconPosition`, `popoverOverlayWidth`.
- A11y: items are real `<a>` elements. Good.
- Fit: "Evidence Card" sources: rule set version, period close record, payment record. Show the
  source time. Never add a decorative confidence percent.

### 4.13 Suggestion

- Purpose: a slash or mention style command menu attached to an input (antd Cascader based).
- Key props: `items` (or a function of trigger info), `children({ onTrigger, onKeyDown, open })`,
  `open`, `onOpenChange`, `onSelect(value, path)`, `block`, plus most Cascader props. Popup
  scrolls past 256 px since 2.9.0. Keyboard navigation via `useActive`.
- Fit: "/" command palette inside Sender: "/ay", "/ortak", "/odeme". Cmd or Ctrl+K stays our own.

### 4.14 notification (XNotification)

- Purpose: thin wrapper over the browser Notification API, not an in-page toast.
- API: `notification.open({ title, body, icon, tag, duration, onClick, onClose, onError, onShow,
  ... })`, `close(tags)`, `requestPermission()`, `permission`, `useNotification()`.
- Fit: only for long runs finishing in a background tab, and only after the user asks.
  The "Run Strip" must still show the state in the page. Requesting permission is a user choice.

### 4.15 CodeHighlighter, since 2.1.0

- Purpose: syntax highlighted code block with header and copy action.
- Key props: `children` (code string), `lang`, `header`, `highlightProps`
  (react-syntax-highlighter props), `prismLightMode`.
- Weight: imports `PrismLight` and `oneLight` statically and loads each language with a dynamic
  `import()` at runtime. react-syntax-highlighter is 2.8 MB on disk (esm). Memoised during
  streaming since 2.10.0.
- Fit: very low for business users. Do not ship to partners.

### 4.16 Mermaid, since 2.1.0

- Purpose: renders Mermaid diagrams with zoom, download and code view.
- Key props: `children` (diagram source), `config` (MermaidConfig), `header`, `actions: {
  enableZoom, enableDownload, enableCopy, customActions }`, `onRenderTypeChange`.
- Weight: imports `mermaid` statically. The mermaid package is 83 MB on disk with many lazy
  chunks. Never import `Mermaid` on a normal screen. If ever needed, put it behind its own
  `React.lazy` boundary.
- Fit: none for the panel. Charts come from our catalog `Grafik`.

### 4.17 XProvider

- Purpose: antd `ConfigProvider` plus X component defaults and X locale.
- Key props: all antd `ConfigProviderProps` except `theme` and `locale` are replaced by
  extended versions: `theme.components` accepts X component tokens; `locale` is `xLocale &
  antdLocale` (keys: Conversations.create, Sender.stopLoading, Sender.speechRecording, Actions
  feedback and audio labels, Bubble.editableOk and editableCancel, Mermaid labels, Folder
  labels). Per-component defaults: `bubble`, `conversations`, `prompts`, `sender`, `suggestion`,
  `thoughtChain`, `attachments`, `welcome`, `actions`, `think`, `fileCard`, `folder`, `sources`,
  `codeHighlighter`, `mermaid`. Changelog 2.7.0 adds a `zeroRuntime` option for build-time style
  extraction (through the antd provider props). Not evaluated here.
- There is no Turkish X locale. The repo already builds one in `XSaglayici.tsx`. Keep it.

### 4.18 Not exported publicly

- `useMobile` (2.9.0) is internal. Do not depend on it. Our own capability detection stays.
- `SenderSwitch` is also exported top level.

## 5. `@ant-design/x-card` 2.10.0 (X Cards, A2UI)

Exports: `XCard` (`{ Box, Card }`), `Box`, `Card`, `registerCatalog`, `loadCatalog`,
`validateComponent`, `clearCatalogCache`, types `Catalog`, `CatalogComponent`,
`ActionPayload`, `XAgentCommand_v0_9`, `XAgentCommand_v0_8`.

- `XCard.Box` props: `commands` (append-only array of A2UI commands), `components` (map from an
  uppercase component name to a React component), `onAction({ name, surfaceId, context })`,
  `children`.
- `XCard.Card` props: `id` (the surface id). Each Card consumes only commands for its surface.
- A2UI v0.9 commands (recommended): `createSurface { surfaceId, catalogId }`,
  `updateComponents { surfaceId, components: [{ id, component, child, children, ...props }] }`,
  `updateDataModel { surfaceId, path, value }`, `deleteSurface { surfaceId }`. All carry
  `version: 'v0.9'`.
- A2UI v0.8 (deprecated, compatible): `surfaceUpdate`, `dataModelUpdate`, `beginRendering`,
  `deleteSurface`.
- Data binding: any prop may be `{ path }` (JSON Pointer). Components receive injected
  `onAction(name, context)` and `onDataChange(path, value)` for two-way binding. Action context
  `{ path }` references resolve against the surface data model (2.7.0).
- No built-in components ship. The app must register every component. Unknown types render
  `null`. This is the whitelist behaviour we want.
- Streaming: yes, by appending commands. The Box processes only new commands.

Security findings (observed in source, important for the trust boundary):

1. **Validation never blocks rendering.** `validateComponentAgainstCatalog` collects errors,
   but `Card.js` only logs them in development. Missing required props and extra props still
   render if the component is registered. We must validate every command against our own
   `src/katalog` props schema before it reaches `commands`.
2. **`loadCatalog` fetches any URL.** A `createSurface.catalogId` that is not cached and not
   `local://` triggers `fetch(catalogId)`. An agent message could make the browser request an
   arbitrary URL. Always `registerCatalog` our catalogs at start, use fixed ids, and reject
   commands whose `catalogId` is not in our allow-list before passing them to Box.
3. Component names must start with an uppercase letter (type `ComponentName`).
4. `onAction` is only a message. Mutations (approve payment, close month) must go through our
   API with server-side permission checks and an explicit confirmation step in our UI.

Weight: about 132 KB on disk (es), small runtime. Fit: the declarative answer surface. Our
`kartlar/katalog.ts` maps A2UI names to catalog parts (`TutarCumlesi`, `KararKarti`,
`IzAdimlari`, `VeriTablosu`, ...).

## 6. `@ant-design/x-sdk` 2.10.0 (not installed)

- `useXChat({ provider, conversationKey, defaultMessages, parser, requestPlaceholder,
  requestFallback })` returns `messages`, `parsedMessages`, `onRequest(params, { extraInfo })`,
  `onReload(id, params)`, `abort()`, `isRequesting`, `isDefaultMessagesRequesting`,
  `setMessages`, `setMessage`, `removeMessage`, `queueRequest(conversationKey, params)`. Message
  status: `local | loading | updating | success | error | abort` (same as Bubble).
- `useXConversations({ defaultConversations, defaultActiveConversationKey })` returns
  `conversations`, `activeConversationKey`, `setActiveConversationKey`, `addConversation`,
  `removeConversation`, `setConversation`, `getConversation`, `setConversations`,
  `getMessages(key)`.
- Chat providers: `AbstractChatProvider` (implement `transformParams`, `transformLocalMessage`,
  `transformMessage({ originMessage, chunk, chunks, status, responseHeaders })`),
  `DefaultChatProvider`, `OpenAIChatProvider`, `DeepSeekChatProvider`.
- `XRequest(baseURL, { params, headers, timeout, streamTimeout, fetch, middlewares,
  transformStream, streamSeparator, partSeparator, kvSeparator, manual, retryInterval,
  retryTimes, callbacks: { onUpdate, onSuccess, onError } })` returns an object with `run`,
  `abort`, `isRequesting`, `isTimeout`, `isStreamTimeout`. `setXRequestGlobalOptions` sets
  shared headers or middlewares. 2.10.0 fixed `isRequesting` sticking after `success: false`.
- `XStream({ readableStream, transformStream, streamSeparator, partSeparator, kvSeparator })`
  returns an async-iterable `ReadableStream` of SSE records `{ data, event, id, retry }`. 2.9.0
  fixed reader lock release on early exit.
- Advice: our assistant port `src/baglanti/asistan/` already owns transport (ADR 0008). x-sdk is
  useful for SSE parsing and message state, but it must sit inside the adapter, never in a
  screen. Never use `OpenAIChatProvider` or `DeepSeekChatProvider` from the browser: model keys
  and tenant scope belong to the server. Adopt only if the adapter needs SSE; otherwise
  TanStack Query plus a small `fetch` stream reader is enough. Decision needs an ADR.

## 7. `@ant-design/x-markdown` 2.10.0 (not installed)

- `XMarkdown` props: `content` (or `children`), `streaming` (boolean preset, or `{ hasNextChunk,
  incremental, enableAnimation, animationConfig, tail, incompleteMarkdown: 'placeholder' |
  'complete', incompleteMarkdownComponentMap, typewriter }`), `components` (map HTML tags to React
  components, which receive `domNode` and `streamStatus`), `componentsProps`, `config` (a marked
  extension), `openLinksInNewTab`, `dompurifyConfig`, `escapeRawHtml`,
  `disableCustomTagBlockMarkdown`, `protectCustomTagNewlines`, `paragraphTag`,
  `disableDefaultStyles`, `className`, `rootClassName`, `style`, `prefixCls`, `debug`. Also
  exports `AnimationText` and `useStreaming`.
- Plugin: `@ant-design/x-markdown/plugins/latex` (katex). Not needed.
- Security: sanitises HTML with DOMPurify. Prefer `escapeRawHtml: true` for model text.
- Advice: our rule is "AI renders catalog parts, not free markup". Plain answer sentences fit
  catalog `CevapBolumu`. Add x-markdown only if the server returns Markdown prose, and then map
  `table`, `a`, `code` to catalog parts through `components`, keep `escapeRawHtml`, disable the
  fade animation and typewriter under reduced motion. The package pulls marked, dompurify,
  html-react-parser and katex. Lazy-load it with the assistant chunk only.

## 8. Component to panel fit (summary table)

| Component | Purpose | Key props (2.10) | Where it fits in the partner-commission panel | Verdict |
| --- | --- | --- | --- | --- |
| Bubble.List | Message log | `items`, `role`, `autoScroll`, ref `scrollTo` | Assistant pane conversation for partner and owner | Use (wrap in our live region) |
| Bubble | One message | `content`, `contentRender`, `streaming`, `typing`, `variant`, `footer`, `loading` | Answer text plus catalog card via `contentRender` | Use, `variant="borderless"`, `typing` off under reduced motion |
| Bubble.System / Divider | Notice and separator | `content`, `dividerProps` | "Örnek veri" label, day separators | Optional |
| Sender | Prompt input | `onSubmit`, `loading`, `onCancel`, `slotConfig`, `skill`, `header`, `footer`, `submitType` | Intent Surface: "Sorunuzu yazın", scoped slots (month, partner) | Use (fix focus style) |
| Sender.Header | Panel above input | `open`, `title`, `closable` | Context Manifest (selected month, partner, scope) | Use |
| Sender.Switch | Toggle chip | `value`, `onChange`, `checkedChildren` | Mode: Sor or Taslak hazırla | Optional |
| Suggestion | Slash menu | `items`, `onSelect`, `children` render | "/" shortcuts for screens and reports | Optional |
| Prompts | Starter and next-step prompts | `items`, `onItemClick`, `wrap`, `vertical` | "Bu ay neden az kazandım?", next actions under an answer | Use, `fadeIn` off |
| Welcome | Empty state | `title`, `description`, `icon`, `extra` | First view of assistant | Use, `borderless` |
| Conversations | Thread history | `items`, `activeKey`, `groupable`, `menu`, `creation` | Past questions, Resume Card | Use only with keyboard fix, or use catalog list |
| ThoughtChain | Step list | `items[].status`, `title`, `description`, `expandedKeys` | Run Timeline of real tool calls (fetch month, compute trace) | Use (real events only) |
| Think | Thinking block | `title`, `loading`, `expanded` | Server-provided status summary only | Avoid |
| Actions (+Copy, Feedback) | Message actions | `items`, `onClick`, `actionRender` | Copy answer, ask again, open source | Use via `actionRender` with real buttons |
| Sources | Citations | `items`, `inline`, `onClick` | Evidence: rule set version, period record, payment record | Use |
| FileCard(.List) | File display | `name`, `byte`, `icon`, `type`, `onClick` | Artifact Shelf: statement PDF, payment export | Later |
| Attachments | Upload | `UploadProps`, `items`, `placeholder` | Partner uploads invoice or contract | Later |
| Folder | File tree + preview | `treeData`, `fileContentService` | Document archive | Not now |
| notification | Browser notification | `open`, `requestPermission` | Long run finished in background tab | Not now |
| CodeHighlighter | Code block | `children`, `lang` | None for business users | Do not use |
| Mermaid | Diagrams | `children`, `config`, `actions` | None (charts via catalog `Grafik`) | Do not use |
| XProvider | Theme, locale, defaults | `theme.components`, `locale`, per-component config | Already used in `XSaglayici.tsx`. Nest dark algorithm for the dark answer section | Use |
| XCard.Box / XCard.Card | A2UI renderer | `commands`, `components`, `onAction`, `id` | Declarative answer cards from server: amount sentence, decision card, trace steps, table | Use, with our own validation and catalog-id allow-list |
| x-sdk `useXChat`, `XRequest`, `XStream` | Chat state and SSE | see section 6 | Inside `src/baglanti/asistan/` adapter only | Optional, ADR needed |
| x-markdown `XMarkdown` | Streaming Markdown | `content`, `streaming`, `components`, `escapeRawHtml` | Only if server sends Markdown prose | Optional, ADR needed |

## 9. Cross-cutting advice

1. **Weight and lazy loading.** Keep every `@ant-design/x` and `@ant-design/x-card` import inside
   `src/ozellik/asistan/` behind the existing `React.lazy` boundary. Importing from the barrel is
   fine for production (package has `sideEffects: false`; the current build shows no mermaid in
   the assistant chunk). Never import `Mermaid` or `CodeHighlighter` in shared code: they pull
   mermaid and react-syntax-highlighter. Add a lint rule (`no-restricted-imports`) for these two
   names outside an explicit lazy wrapper. In Vite dev, dependency pre-bundling may still include
   them, which only affects dev start time.
2. **Theming.** Feed X through the same tokens as antd (`src/tasarim/tokenlar.ts`). Set
   per-component defaults once in `XProvider` (`bubble.classNames`, `sender.classNames`) instead
   of per call site. Check that every X text style computes to at least 14 CSS px (Bubble footer,
   ThoughtChain description, Prompts description, Sources popover) and that Outfit is used.
3. **Focus.** Sender ships its own `:focus-visible` and `outline: none` styles. Our focus-ring
   check must cover Sender, Prompts buttons, Sources links and Actions, and expect the straight
   bar indicator, not a ring.
4. **Keyboard gaps to fix or avoid.** Conversations items, ThoughtChain collapsible headers, Think
   header and Actions items are click-only `div`, `span` or `li` elements in 2.10.0. Prompts (2.10)
   and Sources links are keyboard-accessible.
5. **Live announcements.** X has no live region. The assistant pane needs one region that
   announces final answers and errors, not each chunk.
6. **Motion.** `typing`, `fadeIn`, `fadeInLeft`, `blink` and x-markdown `enableAnimation` are fade
   or blink effects. Disable them, or gate them behind `prefers-reduced-motion: no-preference` and
   the project motion tokens.
7. **Locale.** X has only `en_US` and `zh_CN`. A few strings are hard-coded English
   (`aria-label="Close skill"`, `aria-label="think"`). Keep the Turkish locale in
   `XSaglayici.tsx` and avoid parts with hard-coded English labels or override them.
8. **Honesty.** While MSW serves the API, every assistant answer must carry the "Örnek veri"
   label (e.g. `Bubble.System` or the card header). ThoughtChain must show only events that the
   mock or server actually emitted.
9. **Versions.** Pin `@ant-design/x`, `@ant-design/x-card` and, if adopted, `x-sdk` and
   `x-markdown` to the same exact version (2.10.0 today). `antd` 6.7.1 is available; upgrading
   is optional and separate. `@ant-design/pro-components` still has no stable antd 6 release
   (3.x is beta), so the ADR 0001 decision stands.

## 10. Not verified

- Browser rendering, focus behaviour and screen reader output of each component: `not_run`.
- x-sdk and x-markdown APIs were read from unpkg type files and docs, not from a local install.
- Built chunk sizes come from an existing `dist/` folder. A fresh `npm run build` was not run.
- `zeroRuntime` on XProvider was taken from the changelog and not checked in local types.
