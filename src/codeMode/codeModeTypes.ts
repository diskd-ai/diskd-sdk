import type { JsonObject, JsonValue } from '../drive/sessionTypes.js';
import type { McpGatewayTool } from '../mcpTools/mcpToolsTypes.js';

/** JSON crossing the isolated code/host boundary; credentials and runtime objects stay with the host. */
export type CodeModeValue = JsonValue;
export type CodeModeObject = JsonObject;
export type CodeModeError = {
  readonly code:
    | 'INVALID_INPUT'
    | 'TOOL_NOT_GRANTED'
    | 'DISPATCH_FAILED'
    | 'ABORTED'
    | 'FIXTURE_MISMATCH'
    | 'FIXTURES_REMAINING'
    | 'CALLS_PENDING'
    | 'EXECUTOR_UNAVAILABLE'
    | 'EXECUTION_FAILED';
  readonly message: string;
};
export type CodeModeResult<T> =
  | { readonly tag: 'Ok'; readonly value: T }
  | { readonly tag: 'Err'; readonly error: CodeModeError };
export type CodeModeTool = McpGatewayTool;
export type CodeModeCall = { readonly name: string; readonly args: CodeModeObject };
export type CodeModeFixture = {
  readonly call: CodeModeCall;
  readonly result: CodeModeResult<CodeModeValue>;
};
export type CodeModeReceipt = CodeModeFixture & { readonly mode: 'live' | 'dry_run' };
export type CodeModeDispatch = (
  call: CodeModeCall,
  signal?: AbortSignal
) => Promise<CodeModeResult<CodeModeValue>>;
/** Owning operation's pure schema validator, applied equally before live dispatch and fixture matching. */
export type CodeModeValidateCall = (call: CodeModeCall) => CodeModeResult<void>;
export type CodeModeTools = {
  readonly list: () => CodeModeResult<readonly CodeModeTool[]>;
  readonly search: (query: string) => CodeModeResult<readonly CodeModeTool[]>;
  readonly call: (
    name: string,
    args: CodeModeObject,
    signal?: AbortSignal
  ) => Promise<CodeModeResult<CodeModeValue>>;
};
/** Host accepts only independently checked emitted JavaScript; SDK never evaluates source itself. */
export type CodeModeExecutor = (
  request: { readonly source: string; readonly input: CodeModeValue },
  tools: CodeModeTools,
  signal?: AbortSignal
) => Promise<CodeModeResult<CodeModeValue>>;
export type CodeModeClient = CodeModeTools & {
  readonly execute: (
    source: string,
    input: CodeModeValue,
    signal?: AbortSignal
  ) => Promise<CodeModeResult<CodeModeValue>>;
  /** Retains observed calls even when isolated execution fails or is aborted. */
  readonly transcript: () => readonly CodeModeReceipt[];
  readonly assertComplete: () => CodeModeResult<void>;
};
type CodeModeCommon = {
  readonly catalog: readonly CodeModeTool[];
  readonly validateCall: CodeModeValidateCall;
  readonly executor?: CodeModeExecutor;
};
export type CodeModeParams = CodeModeCommon &
  (
    | { readonly mode: 'live'; readonly dispatch: CodeModeDispatch }
    | { readonly mode: 'dry_run'; readonly fixtures: readonly CodeModeFixture[] }
  );
