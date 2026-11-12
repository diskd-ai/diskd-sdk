# Granted operations for isolated code

`diskd.os.codeMode` creates a per-run operation facade. The host supplies the
granted `McpGatewayTool` catalog and the owning operations' pure `validateCall`
function. Both live calls and dry runs validate the same arguments before use.
The SDK exposes `list`, literal case-insensitive `search`, and asynchronous
`call`, returning `{ tag: 'Ok', value }` or `{ tag: 'Err', error }`.

The SDK is the code-level client adapter. Pi owns the container-level isolation
and compilation boundary; App, Drive and MCP Hub retain their existing domain,
authorization and persistence boundaries. `CodeModeExecutor` and
`CodeModeDispatch` are the explicit injected contracts between these components.

The live host binds `dispatch(call, signal)` to an already authenticated
`McpToolsClient.call` or an approved typed platform-client method. That adapter
returns a JSON `CodeModeResult`. The generated code receives only the granted
callable facade, without credentials, client factories or transport URLs.

In `mode: 'dry_run'`, supply `fixtures: [{ call: { name, args }, result }]`.
Every call must match the next fixture exactly; object-key order is irrelevant,
and array order and values remain significant. A fixture can explicitly expect
an operation error. Unexpected or invalid calls permanently fail completion.
Dry-run configuration accepts fixtures instead of live dispatch and has no
network fallback.

`execute(source, input, signal)` delegates only to the injected `executor`.
Supply independently checked emitted JavaScript; the SDK is not a TypeScript
compiler or evaluator. Without an executor, execution returns
`EXECUTOR_UNAVAILABLE`. The injected executor receives `{ source, input }` and
only `list`, `search`, and `call`. Pi's checked-execution wrapper owns compilation
and source validation before entering its isolate.

`transcript()` returns detached invocation-ordered receipts, including observed
owner outcomes when later execution fails or is aborted. Each receipt carries
`mode: 'live' | 'dry_run'`, so fixture evidence stays identifiable. A late abort
returns `ABORTED` while retaining an already observed owner response.
`assertComplete()` checks pending work, persistent failures and unconsumed
fixtures; `execute` applies that assertion before returning success. Dry-run
completion proves the supplied scenario, while live owner acceptance remains a
separate observation.

Implementation: `src/codeMode/codeMode.ts`; contracts:
`src/codeMode/codeModeTypes.ts`; focused controls:
`src/__tests__/codeModeClient.test.ts`.
