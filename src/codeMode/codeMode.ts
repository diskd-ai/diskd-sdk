import type {
  CodeModeCall,
  CodeModeClient,
  CodeModeError,
  CodeModeFixture,
  CodeModeObject,
  CodeModeParams,
  CodeModeReceipt,
  CodeModeResult,
  CodeModeTools,
  CodeModeValue,
} from './codeModeTypes.js';

const ok = <T>(value: T): CodeModeResult<T> => ({ tag: 'Ok', value });
const err = (code: CodeModeError['code'], message: string): CodeModeResult<never> => ({
  tag: 'Err',
  error: { code, message },
});
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const object = (value: unknown): value is { readonly [key: string]: unknown } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const errorCodes: readonly CodeModeError['code'][] = [
  'INVALID_INPUT',
  'TOOL_NOT_GRANTED',
  'DISPATCH_FAILED',
  'ABORTED',
  'FIXTURE_MISMATCH',
  'FIXTURES_REMAINING',
  'CALLS_PENDING',
  'EXECUTOR_UNAVAILABLE',
  'EXECUTION_FAILED',
];

/** JSON values are finite, plain and acyclic before crossing the host/isolate boundary. */
function isJson(value: unknown, ancestors: readonly unknown[] = []): value is CodeModeValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.includes(value)) return false;
  const next = [...ancestors, value];
  if (Array.isArray(value)) return Array.from(value).every((item) => isJson(item, next));
  const prototype = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every((item) => isJson(item, next))
  );
}

function sameJson(left: CodeModeValue, right: CodeModeValue): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right))
    return (
      left.length === right.length && left.every((value, index) => sameJson(value, right[index]))
    );
  const jsonObject = (value: CodeModeValue): value is CodeModeObject => object(value);
  if (!jsonObject(left) || !jsonObject(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]))
  );
}

function isError(value: unknown): value is CodeModeError {
  return (
    object(value) &&
    errorCodes.some((code) => value.code === code) &&
    typeof value.message === 'string'
  );
}

function isResult(value: unknown): value is CodeModeResult<CodeModeValue> {
  return (
    object(value) &&
    ((value.tag === 'Ok' && isJson(value.value)) || (value.tag === 'Err' && isError(value.error)))
  );
}

function readResult(
  value: unknown,
  code: 'DISPATCH_FAILED' | 'EXECUTION_FAILED'
): CodeModeResult<CodeModeValue> {
  if (object(value) && value.tag === 'Ok' && isJson(value.value))
    return ok(structuredClone(value.value));
  if (object(value) && value.tag === 'Err' && isError(value.error))
    return { tag: 'Err', error: structuredClone(value.error) };
  return err(code, 'Adapter returned an invalid Code Mode result');
}

/** REQ-3619-086/087: Scoped IO adapter. Only host-granted dispatch or exact fixture results can answer an operation. */
export const createCodeModeClient = (params: CodeModeParams): CodeModeClient => {
  const { mode, validateCall, executor } = params;
  let catalog: CodeModeParams['catalog'] = [];
  let fixtures: readonly CodeModeFixture[] = [];
  let configuration: CodeModeResult<void> = ok(undefined);
  try {
    const uniqueNames = new Set(params.catalog.map((tool) => tool.name));
    if (
      !isJson(params.catalog) ||
      uniqueNames.size !== params.catalog.length ||
      params.catalog.some(
        (tool) =>
          !tool.name?.trim() ||
          typeof tool.description !== 'string' ||
          tool.inputSchema?.type !== 'object'
      ) ||
      typeof validateCall !== 'function'
    ) {
      configuration = err(
        'INVALID_INPUT',
        'Code Mode requires a unique granted catalog and an owning operation validator'
      );
    } else if (mode === 'dry_run' && ('dispatch' in params || !Array.isArray(params.fixtures))) {
      configuration = err('INVALID_INPUT', 'Dry-run configuration accepts fixtures only');
    } else if (mode === 'live' && (typeof params.dispatch !== 'function' || 'fixtures' in params)) {
      configuration = err(
        'INVALID_INPUT',
        'Live configuration requires only the approved dispatch port'
      );
    } else if (mode !== 'live' && mode !== 'dry_run') {
      configuration = err('INVALID_INPUT', 'Unknown Code Mode execution mode');
    } else {
      catalog = structuredClone(params.catalog);
      if (mode === 'dry_run') {
        fixtures = structuredClone(params.fixtures);
        if (
          !isJson(fixtures) ||
          fixtures.some(
            (fixture) =>
              !fixture.call ||
              typeof fixture.call.name !== 'string' ||
              !object(fixture.call.args) ||
              !isJson(fixture.call.args) ||
              !isResult(fixture.result)
          )
        ) {
          configuration = err(
            'INVALID_INPUT',
            'Dry-run fixtures must contain JSON calls and explicit results'
          );
        }
      }
    }
  } catch (error) {
    configuration = err('INVALID_INPUT', `Invalid Code Mode configuration: ${messageOf(error)}`);
  }
  const dispatch = mode === 'live' ? params.dispatch : undefined;
  let nextFixture = 0;
  let nextCall = 0;
  let pending = 0;
  let executing = 0;
  let failure: CodeModeResult<never> | undefined;
  const receipts = new Map<number, CodeModeReceipt>();
  const rememberFailure = (result: CodeModeResult<CodeModeValue>): void => {
    if (result.tag === 'Err' && failure === undefined) failure = structuredClone(result);
  };
  const reject = (result: CodeModeResult<never>): CodeModeResult<never> => {
    if (mode === 'dry_run') rememberFailure(result);
    return result;
  };
  const list: CodeModeTools['list'] = () =>
    configuration.tag === 'Err' ? structuredClone(configuration) : ok(structuredClone(catalog));
  const search: CodeModeTools['search'] = (query) => {
    if (configuration.tag === 'Err') return structuredClone(configuration);
    if (typeof query !== 'string' || !query.trim())
      return err('INVALID_INPUT', 'Search requires non-empty literal text');
    const needle = query.toLowerCase();
    return ok(
      structuredClone(
        catalog.filter(
          (tool) =>
            tool.name.toLowerCase().includes(needle) ||
            tool.description.toLowerCase().includes(needle)
        )
      )
    );
  };
  const assertComplete: CodeModeClient['assertComplete'] = () => {
    if (configuration.tag === 'Err') return structuredClone(configuration);
    if (failure) return structuredClone(failure);
    if (pending > 0 || executing > 0)
      return err('CALLS_PENDING', 'Code Mode execution still has pending work');
    if (mode === 'dry_run' && nextFixture !== fixtures.length)
      return err(
        'FIXTURES_REMAINING',
        `${fixtures.length - nextFixture} expected fixture calls remain`
      );
    return ok(undefined);
  };

  const perform = async (
    call: CodeModeCall,
    signal?: AbortSignal
  ): Promise<CodeModeResult<CodeModeValue>> => {
    if (configuration.tag === 'Err') return reject(structuredClone(configuration));
    if (signal?.aborted) return reject(err('ABORTED', 'Code Mode call was aborted'));
    if (!catalog.some((tool) => tool.name === call.name))
      return reject(err('TOOL_NOT_GRANTED', `Operation is not granted: ${call.name}`));
    const validated = validateCall(structuredClone(call));
    if (validated.tag === 'Err' && isError(validated.error))
      return reject(structuredClone(validated));
    if (validated.tag !== 'Ok')
      return reject(err('INVALID_INPUT', 'Operation validator returned an invalid result'));
    if (mode === 'dry_run') {
      const expected = fixtures[nextFixture];
      if (!expected || expected.call.name !== call.name || !sameJson(expected.call.args, call.args))
        return reject(
          err(
            'FIXTURE_MISMATCH',
            `Call ${nextFixture + 1} does not match the next expected operation and arguments`
          )
        );
      nextFixture++;
      return structuredClone(expected.result);
    }
    if (!dispatch) return err('DISPATCH_FAILED', 'Approved dispatch port is unavailable');
    return readResult(await dispatch(structuredClone(call), signal), 'DISPATCH_FAILED');
  };
  const call: CodeModeTools['call'] = async (name, args, signal) => {
    const index = nextCall++;
    pending++;
    let observed: CodeModeCall | undefined;
    let result: CodeModeResult<CodeModeValue>;
    try {
      if (typeof name !== 'string' || !name.trim() || !object(args) || !isJson(args)) {
        result = reject(
          err('INVALID_INPUT', 'Operation requires a non-empty name and JSON object arguments')
        );
      } else {
        observed = structuredClone({ name, args });
        result = await perform(observed, signal);
      }
    } catch (error) {
      result = reject(err(signal?.aborted ? 'ABORTED' : 'DISPATCH_FAILED', messageOf(error)));
    } finally {
      pending--;
    }
    if (observed) receipts.set(index, { mode, call: observed, result: structuredClone(result) });
    return signal?.aborted ? reject(err('ABORTED', 'Code Mode call was aborted')) : result;
  };
  const tools: CodeModeTools = { list, search, call };
  const execute: CodeModeClient['execute'] = async (source, input, signal) => {
    executing++;
    let result: CodeModeResult<CodeModeValue>;
    try {
      if (configuration.tag === 'Err') result = structuredClone(configuration);
      else if (typeof source !== 'string' || !source.trim() || !isJson(input))
        result = err('INVALID_INPUT', 'Execution requires checked JavaScript and JSON input');
      else if (signal?.aborted) result = err('ABORTED', 'Code Mode execution was aborted');
      else if (!executor) result = err('EXECUTOR_UNAVAILABLE', 'No isolated executor was supplied');
      else {
        result = readResult(
          await executor({ source, input: structuredClone(input) }, tools, signal),
          'EXECUTION_FAILED'
        );
        if (signal?.aborted) result = err('ABORTED', 'Code Mode execution was aborted');
      }
    } catch (error) {
      result = err(signal?.aborted ? 'ABORTED' : 'EXECUTION_FAILED', messageOf(error));
    } finally {
      executing--;
    }
    rememberFailure(result);
    const complete = assertComplete();
    return result.tag === 'Err' ? result : complete.tag === 'Err' ? complete : result;
  };
  return {
    ...tools,
    execute,
    assertComplete,
    transcript: () =>
      structuredClone(
        [...receipts].sort(([left], [right]) => left - right).map(([, receipt]) => receipt)
      ),
  };
};
