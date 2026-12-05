## 2026-11-23 - Applied mailbox intent snapshot on the sync status (#3737)

REQ-3737-011 (owner decision 2026-11-23): `EmailSyncStatus` carries the worker's one durable snapshot of the account's applied mailbox intent: `state` (`'ENABLED' | 'STOPPED' | 'UNDECLARED'`), `appliedGeneration`, `operationId` and `pendingPublication`, with the exact wire names. All four are `null` when the worker does not report the snapshot (workers before it). `UNDECLARED` carries no applied pair and is never a confirmed Stop. A malformed snapshot is refused with `InvalidEmailResponse`. Together with the ordered `sync`/`stopSync` pair (entry below), App confirms a recovered mailbox action only on the exact applied pair with `pendingPublication: false`.

Release order: the workers must report the snapshot and accept the ordered Stop body before App sends ordered requests; publish this SDK version, then install the exact version in app-service. Consumers that build `EmailSyncStatus` by hand (test fakes) must add the four fields.

## 2026-11-22 - Preserve App mailbox intent order through SDK retries (#3737)

Ordered sync and Stop requests carry the App's original generation and operation ID.
Enable ordered calls only after every receiving worker accepts the paired fields.
Existing callers can still use the account-only request.

## 2026-11-23 - Reply-header state on stored messages (#3894)

REQ-3894-022 (owner decision): `StoredMessage`, `StoredEmail` and `InboxEmailEnvelope` carry `replyHeaders: 'LOADED' | 'UNAVAILABLE'` from Drive's `reply_headers`. `'UNAVAILABLE'` means Drive could not rebuild the reply headers of a listed row, so `inReplyTo: null` and `references: []` then mean unknown, not absent. A missing or malformed value (an older Drive) decodes as `'UNAVAILABLE'`. Release order: Drive with `reply_headers` first, then this SDK version, then Pi.

## 2026-11-22 - Reply headers and the answered flag on Inbox messages (#3894)

REQ-3894-017: `StoredEmail` and `InboxEmailEnvelope` carry `inReplyTo` (string or null), `references` (string list) and `answered` (true when the stored IMAP flags contain `\Answered`). The mail workers already store these values in the Drive payload; the SDK now maps them in one named pure function, `replyStateOf`, which maps a missing or malformed value explicitly to null, [] or false. Pi uses them to tell answered from unanswered Inbox messages.

Release order: no provider change is needed (the workers and Drive already store the values); publish this SDK version, then install the exact version in pi-agent-service. Consumers that build these types by hand (test fakes) must add the three fields.

## 2026-11-12 - Read and set Excel cells through the SDK (#3680)

REQ-3680-008: `drive.tools.excelSetCells` and `drive.tools.excelReadCells` call Drive's `paths/tools/excel-set-cells` and `paths/tools/excel-read-cells`. Cells are Excel addresses (reads also take ranges such as `A2:R21`), at most 20 rows per call; `bgcolor` is RRGGBB or null for no fill; `expected` is an optional key check that refuses the whole call on a mismatch. Results carry the workbook `etag`; decoding refuses values or fills outside the contract. Drive holds a per-file database lock across each write, so a busy workbook surfaces as the Drive error `FILE_BUSY`.

Release order: Drive 9415628 is on main (its Dev rollout waits for the Dev Vault to be unsealed); this SDK minor release adds the two methods; pi-agent-service then installs this exact version. Validation: typecheck, build, Biome and 38 affected tests on the release tree.

## 2026-11-03 - Preserve Boolean mail search through the SDK (#3623)

REQ-3623-001..006: Inbox search composes its existing flat criteria into typed AND/OR expressions with AND precedence, parentheses and scoped field alternatives. Quoted Boolean words remain literal; malformed expressions fail before transport. Folder and recursive selectors remain one unconditional routing scope and are stripped from the message predicate. The existing query:string contract, identity, ordering, pagination and selection stay unchanged. The original flat parser remains available to existing callers. New expression parsing, formatting and evaluation exports serve consumers that need the full grammar.

Release order: deploy the Drive expression parser first, then publish the approved SDK version, then install that exact published version in Pi. No database migration is required. Validation: production typecheck/build and 78 scoped tests passed; independent source and cross-owner conformance review passed.

# LOG

## 2026-11-02

- `enabling:dev/platform-api/codeMode` (#3619, REQ-3619-086/087): add
  `diskd.os.codeMode` with a granted operation catalog, literal search, validated
  dispatch, fixture-only dry runs, ordered receipts and completion assertions.
  Live and simulated calls share the host's operation validator. Checked source
  execution delegates to an injected isolate; the SDK adds no evaluator,
  credentials, transport fallback or dependencies. Receipts explicitly retain
  their live/dry-run mode and observed owner results after late cancellation.
  Motivation: let generated routine orchestration exercise approved MCP and
  platform operations through one callable boundary while keeping deterministic
  compile-time scenario evidence distinct from actual owner effects.
  Verification: 11 initial controls failed before implementation; five further
  controls reproduced malformed-fixture, concurrent-mismatch, late-abort,
  sparse-array and mutable-failure receipt defects before their fixes. All 27
  affected tests and SDK build/typecheck pass; adapter coverage is 96.89% lines,
  85.81% branches and 100% functions. Scoped Biome and whitespace checks pass. Package
  version and release state remain unchanged; no provider calls or live writes.

## 2026-10-27

- `TASK enabling:dev/platform-api/inbox` (#3603): Inbox envelopes and stored
  emails carry `providerMessageId`, the provider RFC Message-ID from the stored
  payload (trimmed; `null` when absent or blank). `messageId` stays the store
  locator. The internal all-folders identity uses the same reader.
  Motivation: Pi merged folder copies by sender, subject and date, which can
  merge two different messages; it needs the RFC Message-ID, which the envelope
  dropped.
  Verification: three regression assertions failed to compile before the field
  existed; typecheck, lint and all 274 Node tests pass. Released as 7.8.2
  (patch: a new field on existing types), approved by the owner on 2026-10-27.

- `BUG enabling:dev/platform-api/inbox`: preserve the exact Drive mailbox ID in
  discovery, reads, folder access, search, flags, body hydration and attachments.
  Discover email mailboxes from their explicit metadata; quoted local parts,
  address literals, case and punctuation survive unchanged. Missing or invalid
  email metadata remains unavailable. Returned message account IDs stay usable
  for follow-up Inbox operations; provider mutations still use their stored
  connector selector.
  Motivation: mailbox slug derivation and exchange-prefix filtering would hide
  and misaddress mailboxes after the email-identity migration.
  Verification: regression tests failed before implementation; focused Inbox
  tests and TypeScript typecheck pass. The owner approved release 7.8.1, including
  the existing session/crontab routing correction. Publication and adoption by
  Inbox consumers precede the coordinated mailbox migration; deployed acceptance
  remains a separate gate.

## 2026-10-22

- `BUG enabling:dev/platform-api/drive` (#3526 review): route the existing
  `diskd.os.drive(...).crontab` and `.session` subclients through
  `/v1/platform/crontab/api/v1` and `/v1/platform/sessions/api/v1` by default.
  Motivation: the gateway's per-module RPC allowlists reject these methods
  on the shared Drive route. Explicit `url` overrides remain authoritative
  for internal/custom endpoints; public SDK signatures, auth headers, RPC
  payloads, request IDs and Drive database routing stay unchanged.
  Verification: four default-route regressions first failed with HTTP 403;
  all 58 affected Node tests, eight Bun routing tests, TypeScript build and
  changed-file Biome checks pass. The gateway transition for installed SDK
  versions is tracked in apis-service; package 7.8.0 remains unchanged and
  already published. No package release or deployed SDK acceptance claimed.

## 2026-10-11

- `enabling:dev/platform-api/drive` (ADR-036): `drive.tools.appendLines` sends
  `paths/tools/append-lines` and returns each line's `appended` / `duplicate`
  status (Drive's storage sequence stays inside Drive); `drive.tools.readLines`
  sends `paths/tools/read-lines` and returns `lines` plus `nextCursor` (null at
  end of file). Owner errors keep the existing JSON-RPC transport, so
  `FILE_NOT_FOUND`, `LINE_CONFLICT` and `LINE_FILE_APPEND_ONLY` reach callers.
  Why: pi-agent loads and appends project memory through Drive's write-ahead
  log (owner decision 2026-10-11). Released as 7.7.0 with consent.

- `enabling:dev/platform-api/calendar` (#3000): `CreateEventParams` gains an
  optional `originEventId` naming the event a display copy shows in another
  local calendar, and `CalendarEvent` returns `originEventId` (null for an
  ordinary event). `UpdateEventParams` excludes it: the relation is set only at
  creation. Why: App makes the original the only owner of a meeting's routine
  triggers, and Pi needs the field to create the Lanteaume Agenda/CA copy.
  Released as 7.6.0 with the owner's consent of 2026-10-11.

## 2026-10-09

- `enabling:dev/platform-api/inbox` (#3132): release the reviewed mailbox-label
  search correction as 7.4.1 after the user's prerequisite deployment request.
  The existing GitHub workflow owns publication. Package metadata advances
  without changing the endpoint, query fields, identity scope or pagination.
  Build and all 59 affected inbox tests pass under Node and Bun; consumers
  adopt the exact registry version only after publication is verified.

## 2026-10-08

- `BUG enabling:dev/platform-api/inbox` (Redmine #3132) -- accept `label:` in
  the existing search query, match complete visible provider/platform label
  names case-insensitively, and preserve quoted names when forwarding every
  scoped Drive search page. Existing operators, folder selection and result
  pagination retain their contracts. The parsed criterion is additive and
  optional on the exported caller shape; the parser always supplies Some/None.
  Motivation: mailbox-label searches previously failed SDK query validation
  before reaching Drive. Verification: five new regression groups failed
  before implementation; all 59 focused inbox tests pass in Bun and compiled
  Node, with typecheck and changed-file Biome checks passing. No version bump
  or package release; deployed verification remains pending.

## 2026-10-07

- `BUG enabling:dev/platform-api/drive` (782c4a6, Redmine #3186) -- `drive.tools.inodesQuery` sends `fileOffset` and `fileLimit` and returns `total`, `nextOffset` and typed `warnings`; an older Drive decodes to null, null and no warnings. Released in SDK 7.4.0 (consent 2026-10-08).
- `TASK enabling:dev/platform-api/inbox` -- Exchange flag colours (SDK 7.3.0).
  `PLATFORM_FLAG_COLORS` (red, orange, yellow, green, blue, purple, gray),
  `PlatformFlagColor` and `platformColorFlag(color)` (`color:<name>`) are
  exported. `inbox.setFlagged({..., flagged: true, color})` writes the colour
  flag (Drive adds `flagged` and keeps one colour); a colour with
  `flagged: false` is rejected. `StoredEmail` and `InboxEmailEnvelope` gain
  `flagColor`: the stored colour, red for a flag without one, null when not
  flagged. Why: operatives flag mail in colour through `messages__flag`, like
  the Exchange app.

## 2026-10-05

- `TASK enabling:dev/platform-api/messagesStore` + `inbox` -- platform-owned
  flags and labels on Exchange mailbox messages (Redmine #3143 G1/G2).
  `StoredMessage` gains `platformFlags`, `platformLabels` and
  `platformRevision` (absent on older Drive builds, decoded as empty / 0).
  `folder.setAttributes({externalId, flagsAdd, flagsRemove, labelsAdd,
  labelsRemove})` calls Drive `messages_store/set-attributes`;
  `PLATFORM_FLAGGED` is the v1 flag. The inbox client adds
  `setFlagged` and `setLabels`, which write Drive only (the IMAP worker
  mirrors the star from Drive's `exchange.message.flagged/unflagged`
  event), and `StoredEmail` now reports `isFlagged` as provider
  `\Flagged` or the platform star, `labels` as provider plus platform
  labels, and `platformLabels` as the removable ones. Motivation: the IMAP
  worker rewrites provider flags/labels on every sync, so operatives and the
  Exchange UI need their own state on the Drive entity.
  Verification: messagePlatformAttributes, inboxClient and
  messagesStoreClient node tests (61) pass; typecheck and biome clean.
- `TASK enabling:dev/platform-api/agentHub` -- marked the Agent Hub client
  `@deprecated` in TSDoc (`createAgentHubClient`, `diskd.os.agents`,
  `AgentHubClient` and its package-exported types) and flagged it as
  deprecated and unrouted in README and AGENTS.md. Removed
  `scripts/validate-agents-external.ts`, its tracked compiled copy in
  `dist-scripts/`, and the `scripts:agents-external` package script.
  Motivation: apis-service declares no `/v1/os/agents` route and agent-hub is
  deprecated; agent turns run on pi-agent-service through the app-service
  sessions API, so the external validation could never pass through the
  gateway. Exports kept, no version bump (no breaking change).
- `TASK enabling:dev/platform-api/sdk` -- examples and README now request the
  gateway route scopes each client calls (`drive:*`, `sessions:*`,
  `crontab:*`, `calendar:*`, `contacts:*`) instead of only `openid`, and the
  README maps every `diskd.*` client to its route scopes. Motivation: prepare
  callers for apis-service scope enforcement; the gateway currently only logs
  `token_scopes`/`scopes_satisfied`. No SDK code or version change.
- `TASK enabling:dev/platform-api/sdk` -- the OAuth2 validation scripts and the
  keyfile Drive smoke test now request their route scopes too:
  `validate-drive-external` and `drive.keyfile.smoke.test` ask for
  `drive:read drive:write`, `validate-llm-external` for
  `llm:invoke llm:models:read`. `validate-agents-external` stays `openid`-only
  because apis-service has no `/v1/os/agents` route. Motivation: keep the
  validation paths passing once apis-service enforces route scopes. No SDK code
  or version change.

## 2026-10-04

- `BUG enabling:dev/platform-api/drive` -- expose stateless preview/range reads with canonical message selectors so callers can page parent conversations and selected child journals without retaining full session objects. Omitted selectors preserve existing reads. Session client/object tests and the SDK build pass.

## 2026-09-15

- `enabling:dev/platform-api/inbox`: route mark-read through the existing email
  attribute adapter and require both provider flags and fresh persisted Drive
  state. The browser previously saw unread while the tool claimed success
  because the SDK only wrote a legacy boolean. Keep provider flags authoritative
  in projections and reject mutation on stored-only clients. Seven regressions
  fail before correction; all 54 affected Inbox client/query tests pass. Release
  and deployed browser acceptance remain pending.

## 2026-08-30

- `enabling:dev/platform-api/sdk/messages-store`: exposed revision-guarded
  deletion of terminal Sent and Failed Exchange items through the canonical
  typed SDK. Motivation: app-service must remove completed Review history
  through Drive's owner contract without duplicating JSON-RPC wire shapes or
  weakening lifecycle protection.

## 2026-08-29

- `enabling:dev/platform-api/sdk/messages-store`: added a non-empty outbound
  email attachment variant using canonical Drive paths, filenames, and content
  types. Motivation: provider adapters must hydrate attachment artifacts through
  the Drive SDK without embedding bytes, provider DTOs, or storage identifiers
  in Exchange events.

- `enabling:dev/platform-api/sdk/drive`: routed determinate-length stream uploads
  through the installed Undici transport and added a large multi-chunk Bun
  regression to the release gate. Motivation: Bun's Node HTTP compatibility
  transport replaced `Content-Length` with chunked transfer encoding under
  proxy backpressure, causing Drive to reject valid uploads with HTTP 411.

- `enabling:dev/platform-api/sdk/drive`: preserved the declared byte length on
  streaming `upload.file` requests with a Node-compatible transport, including
  under Bun, and removed the redundant transfer-only operation. Motivation:
  the SDK must own the complete Drive upload lifecycle while allowing Drive to
  validate and stream a determinate-length body.

- `enabling:dev/platform-api/sdk/messages-store`: exposed atomic Review
  approval plus Outbox get, pending listing, claim, lease renewal, and explicit
  Sent/Failed terminal writes through one canonical `ExchangeItem` contract.
  Motivation: platform callers and provider adapters should use the released
  typed Drive storage boundary without duplicating JSON-RPC wire shapes or
  provider-delivery policy.

## 2026-08-28

- `enabling:dev/platform-api/sdk/messages-store`: exposed one canonical outbound
  Exchange item through account-required Review and Outbox creation plus a
  generic revision-guarded lifecycle update. Motivation: producers and provider
  adapters need a typed Drive storage contract without embedding delivery or
  retry policy in the SDK.

## 2026-08-13

- `enabling:dev/platform-api/sdk/inbox`: preserve a double-quoted free-text
  phrase as one literal criterion and retain its quotes when forwarding the
  query to Drive. Motivation: Redmine 3088 copied `"Your rank: #1"` from the
  selected email, but SDK validation split the phrase and rejected `rank:` as
  an unsupported operator before the quote-safe Drive provider was called.

- `enabling:dev/platform-api/sdk/inbox`: forward oldest/newest search order to
  Drive and stop each folder after it yields enough ordered distinct
  candidates, then merge and limit globally before any message body is read.
  Motivation: Redmine 3088 needs three oldest distinct senders, but the SDK
  previously scanned every matching page in every folder before selecting
  three envelopes for the single-message evidence phase.

## 2026-08-10

- `enabling:dev/platform-api/sdk/inbox`: added typed `folder:` and `recursive:` query criteria, with recursive search enabled by default, exact path before unique display-name resolution, provider-delimiter descendant boundaries, and explicit missing or ambiguous folder errors. Folder routing is removed before Drive message search, while folder-only queries use the existing ordered Messages Store listing. Motivation: Redmine 2910 must search one mail folder tree without adding a parallel selector parameter or matching prefix siblings such as `Aix2`.

## 2026-08-09

- `enabling:dev/platform-api/sdk/drive`: decode indexed document parts with the reusable document-level origin when Drive provides one, instead of exposing converter-temporary part paths. Motivation: Redmine 3074 search results must remain readable through an operative chroot after indexing.
- `enabling:dev/platform-api/sdk/inbox`: modelled connected mailbox identity as an explicit searchable or unavailable variant and exposed the caller-owned email metadata separately from the executable account selector and human display name. Motivation: Redmine 3066 mail coverage must never infer an email from a label or omit a connector whose legacy metadata is unavailable.
- `enabling:dev/platform-api/sdk/inbox`: exported the existing typed inbox query parser and stable error formatter from the SDK package root. Motivation: mail orchestrators must validate the exact Gmail-style query contract before creating deterministic or LLM-backed subprocesses without duplicating query grammar.

## 2026-08-05

- `enabling:dev/platform-api/sdk/inbox`: made mailbox-wide Inbox search collapse repeated folder projections by normalized RFC message ID and order the unique envelopes globally by received time before applying the caller limit. Motivation: one stored email can appear through Inbox, All Mail, Important, or Spam projections, which made parallel mail digests duplicate messages and lose newest-first order (Redmine 3056).
- `enabling:dev/platform-api/sdk/inbox`: limited connected Inbox account discovery to Exchange-ingested mailboxes, leaving Drive-owned system mailboxes such as Review accessible only through their dedicated typed APIs. Motivation: prevent parallel mail search workers from treating the Review queue as a connected email account and deterministically retrying a nonexistent remapped mailbox.

## 2026-08-04

- `enabling:dev/platform-api/sdk/inbox`: added a typed `stored-only` Inbox content mode that reads exclusively from Drive messageboxes, rejects content not yet persisted by ingestion, and cannot be configured with Email MCP. Motivation: parallel Messages workers must remain independent from the Email MCP ingestion process.

## 2026-08-02

- `enabling:dev/platform-api/sdk/messages-store`: exposed Drive's cursor-paginated sender aggregation as `mailbox.listSenders`, including mailbox-wide totals and opaque continuation cursors. Motivation: app-service must import every sender from large mailboxes without reading message bodies or relying on a private JSON-RPC fallback (Redmine 3021).
- `enabling:dev/platform-api/sdk/inbox`: moved inbox search execution to the bounded Drive `messages_store/search` contract and followed Drive cursors automatically until the caller's result limit or folder end, with a caller-selectable scan `pageSize` from 1 to 100 and a default of 20. Motivation: Redmine 2912 search must scale to thousands of stored messages without one SDK read per candidate.

## 2026-10-03

- `enabling:dev/platform-api/email`: add `diskd.os.email` for durable shared-worker
  commands. Move Inbox hydration and read/unread operations to this client,
  preserving canonical Drive content and provider confirmation. Remove MCP tool
  discovery and replace the Inbox custom `mcpUrl` option with `emailUrl`.
  Build and 58 focused SDK regressions pass on Bun and Node.

## 2026-11-11

### Changes

- Preserve structured JSON-RPC and LLM Router error codes, transport status and
  safe provider facts across invoke, stream startup and NDJSON failures
  (REQ-3642-075), so consumers can recover without matching display text.
- Keep ContextTooLargeError source compatibility and expose the error classes
  from both Node and browser entrypoints.

## 2026-11-13 - Preserve completion-stream cancellation (#3721)

- Move completion streaming into a small transport module. Caller cancellation reaches fetch and unread bodies are cancelled when iteration stops; malformed NDJSON surfaces typed/parse failures rather than silently dropping content. Existing endpoint, request and error contracts remain intact.
- Current release source: baseline cancellation tests 1 pass/6 fail, candidate 40 affected tests pass. Full required unit run: 314 pass plus Bun upload regression; build passes. Cached lint import-order findings were fixed and the format/import check passes.
- A separate local Pi prototype using the same cancellation implementation on the 7.11 snapshot reached the real Router/Together abort boundary and preserved Drive evidence. Full consumer acceptance and publication remain pending.

## 2026-11-13 - Preserve unknown completion usage (#3721)

- Isolated prototype: replace zero-default decoding with a small pure completion-usage module. Incomplete or invalid counters remain null under the existing contract. Valid explicit zeros and provider totals containing extra thought/tool categories remain unchanged; response content is preserved.
- Actual local HTTP baseline: 10 pass / 20 fail. Independent review found an invalid sum-equality assumption; its three failing compatibility regressions now pass. Final affected SDK run: 74 pass, build pass. Four Node 22 HTTP composition tests prove shrinking max_tokens, unknown-usage retry refusal and active-request deadline closure. Nineteen saved Together receipts replay unchanged, without new inference calls.
- This is not full retry-cost accounting: upstream defaults/omissions, failed-attempt usage, provider-specific token categories, late completion admission and all-layer budget wiring remain open. Previous 314-test release run predates this addition. Publication, consumer adoption and Dev acceptance remain pending; version unchanged.

## 2026-11-13 - Retain failed-completion receipts for bounded recovery (#3721)

- Completion abort signals reach the HTTP owner; iterator cancellation closes
  unread bodies and malformed frames surface errors. Missing usage remains
  unknown instead of zero. Optional failed-attempt usage and completeness are
  decoded into camelCase without changing request fields or typed error reasons.
- Real-Pi isolated proof preserves both failed and recovered receipts, deducts
  failed output before retry, reads the owner file once and persists exact usage.
- Release authorization: owner approval after reviewing the local candidate and
  deterministic proof. Source matches the reviewed error-usage snapshot except formatting.
  Required release tests: 362 passed plus Bun upload regression; build and
  typecheck passed. Four cached lint formatting/import findings were corrected;
  the targeted format/import check and 38 affected tests passed.
  Consumer rollout and whole-turn cost bounds remain separate acceptance gates.

## 2026-12-05 - Publish or cancel a Routine artifact (#3997)

Drive clients expose typed routineArtifacts.publish and cancel. Both validate the returned run identity. Publication also verifies the operation, destination and digest before reporting delivery. The SDK release suite passed 401 tests and the Bun upload regression.
