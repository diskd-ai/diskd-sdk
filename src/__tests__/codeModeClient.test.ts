import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CodeModeCall,
  CodeModeFixture,
  CodeModeObject,
  CodeModeParams,
  CodeModeResult,
  CodeModeTool,
  CodeModeValue,
} from '../codeMode/codeModeTypes.js';
import { diskd } from '../sdk/diskd.js';

const catalog: readonly CodeModeTool[] = [
  {
    name: 'drive__read',
    description: 'Read saved text',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
  {
    name: 'calendar__create',
    description: 'Create a calendar event',
    inputSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
  },
];
const ok = <T>(value: T): CodeModeResult<T> => ({ tag: 'Ok', value });
const invalid = {
  tag: 'Err',
  error: { code: 'INVALID_INPUT', message: 'path must be a string' },
} as const;
const validateCall = (call: CodeModeCall): CodeModeResult<void> =>
  call.name === 'drive__read' && typeof call.args.path !== 'string' ? invalid : ok(undefined);
const fixture: CodeModeFixture = {
  call: { name: 'drive__read', args: { path: '/record' } },
  result: ok({ text: 'saved evidence' }),
};
const dry = (fixtures: readonly CodeModeFixture[] = [fixture]) =>
  diskd.os.codeMode({ mode: 'dry_run', catalog, validateCall, fixtures });

/* REQ-3619-087: Code Mode exposes only the trusted granted catalog and literal search without dispatching operations. */
test('lists and searches granted operations with detached catalog results', () => {
  const client = dry();
  assert.deepEqual(client.list(), ok(catalog));
  assert.deepEqual(client.search('CALENDAR'), ok([catalog[1]]));
  assert.deepEqual(client.search('.*'), ok([]));
  assert.equal(client.search('').tag, 'Err');
  const listed = client.list();
  if (listed.tag !== 'Ok') throw new Error('Expected catalog');
  Object.assign(listed.value[0], { name: 'foreign__write' });
  assert.deepEqual(client.list(), ok(catalog));
});

/* REQ-3619-087: Host grants and argument validation precede every live invocation; credentials remain behind dispatch. */
test('dispatches approved platform and MCP names through the same validated port', async () => {
  const calls: CodeModeCall[] = [];
  const client = diskd.os.codeMode({
    mode: 'live',
    catalog,
    validateCall,
    dispatch: async (call) => {
      calls.push(call);
      return ok({ accepted: call.name });
    },
  });
  assert.equal((await client.call('foreign__write', {})).tag, 'Err');
  assert.deepEqual(await client.call('drive__read', { path: 2 }), invalid);
  assert.equal(calls.length, 0);
  assert.deepEqual(
    await client.call('calendar__create', { title: 'Review' }),
    ok({ accepted: 'calendar__create' })
  );
  assert.deepEqual(calls, [{ name: 'calendar__create', args: { title: 'Review' } }]);
  assert.deepEqual(client.assertComplete(), ok(undefined));
});

/* REQ-3619-086: Dry runs consume exact ordered fixtures with structural JSON argument comparison and assert all expected calls occurred. */
test('matches object keys independently of order but preserves nested values and call order', async () => {
  const nested = {
    ...fixture,
    call: { ...fixture.call, args: { path: '/record', filter: { b: 2, a: [1, 2] } } },
  };
  const client = dry([nested, fixture]);
  assert.equal(client.assertComplete().tag, 'Err');
  assert.deepEqual(
    await client.call('drive__read', { filter: { a: [1, 2], b: 2 }, path: '/record' }),
    nested.result
  );
  assert.deepEqual(await client.call('drive__read', { path: '/record' }), fixture.result);
  assert.deepEqual(client.assertComplete(), ok(undefined));
  assert.equal(client.transcript().length, 2);
});

/* REQ-3619-086: A fixture mismatch remains a failed dry run even if generated code catches the returned error. */
test('fails closed for mismatched, missing and extra fixture calls', async () => {
  const argumentsToReject: readonly CodeModeObject[] = [
    { path: '/different' },
    { path: '/record', extra: true },
  ];
  for (const args of argumentsToReject) {
    const client = dry();
    const result = await client.call('drive__read', args);
    assert.equal(result.tag === 'Err' && result.error.code, 'FIXTURE_MISMATCH');
    await client.call('drive__read', { path: '/record' });
    assert.equal(client.assertComplete().tag, 'Err');
  }
  const client = dry([]);
  assert.equal((await client.call('drive__read', { path: '/record' })).tag, 'Err');
  assert.equal(client.assertComplete().tag, 'Err');
});

/* REQ-3619-086: Fixtures cannot bypass the actual operation validator, and dry-run configuration never admits a live dispatch fallback. */
test('validates before fixture matching and rejects mixed execution configuration', async () => {
  const invalidFixture = { ...fixture, call: { ...fixture.call, args: { path: 2 } } };
  assert.deepEqual(await dry([invalidFixture]).call('drive__read', { path: 2 }), invalid);
  let liveCalls = 0;
  const mixed = {
    mode: 'dry_run' as const,
    catalog,
    validateCall,
    fixtures: [],
    dispatch: async () => {
      liveCalls++;
      return ok(null);
    },
  };
  const client = diskd.os.codeMode(mixed);
  assert.equal((await client.call('drive__read', { path: '/record' })).tag, 'Err');
  assert.equal(liveCalls, 0);
});

/* REQ-3619-086: Expected operation errors are valid fixture outcomes, and callers cannot mutate fixture or transcript evidence. */
test('retains immutable observed outcomes including an expected operation error', async () => {
  const expected: CodeModeFixture = {
    ...fixture,
    result: { tag: 'Err', error: { code: 'DISPATCH_FAILED', message: 'owner rejected' } },
  };
  const client = dry([expected]);
  assert.deepEqual(await client.call('drive__read', { path: '/record' }), expected.result);
  assert.deepEqual(client.assertComplete(), ok(undefined));
  const receipt = client.transcript()[0];
  assert.ok(receipt);
  Object.assign(receipt.call.args, { path: '/changed' });
  assert.deepEqual(client.transcript()[0], { ...expected, mode: 'dry_run' });
});

/* REQ-3619-087: Runtime adapter exceptions, invalid outputs and aborted requests surface as explicit Result failures. */
test('surfaces dispatch failures and cancellation without a successful fabricated result', async () => {
  const client = diskd.os.codeMode({
    mode: 'live',
    catalog,
    validateCall,
    dispatch: async () => {
      throw new Error('owner unavailable');
    },
  });
  const result = await client.call('drive__read', { path: '/record' });
  assert.equal(result.tag === 'Err' && result.error.code, 'DISPATCH_FAILED');
  assert.match(result.tag === 'Err' ? result.error.message : '', /owner unavailable/);
  const controller = new AbortController();
  controller.abort();
  const aborted = await client.call('drive__read', { path: '/record' }, controller.signal);
  assert.equal(aborted.tag === 'Err' && aborted.error.code, 'ABORTED');
  assert.equal(client.transcript().length, 2);
});

/* REQ-3619-087: Parallel operations preserve invocation order in receipts and cannot report completion while owner calls remain pending. */
test('retains call order despite reversed completion order', async () => {
  let finishFirst: ((result: CodeModeResult<CodeModeValue>) => void) | undefined;
  const client = diskd.os.codeMode({
    mode: 'live',
    catalog,
    validateCall,
    dispatch: (call) =>
      call.args.path === '/first'
        ? new Promise((resolve) => {
            finishFirst = resolve;
          })
        : Promise.resolve(ok('second')),
  });
  const first = client.call('drive__read', { path: '/first' });
  await client.call('drive__read', { path: '/second' });
  assert.equal(client.assertComplete().tag === 'Err', true);
  assert.ok(finishFirst);
  finishFirst(ok('first'));
  await first;
  assert.deepEqual(
    client.transcript().map((receipt) => receipt.call.args.path),
    ['/first', '/second']
  );
  assert.deepEqual(client.assertComplete(), ok(undefined));
});

/* REQ-3619-087: Checked emitted JavaScript reaches only the injected isolate and receives the granted callable facade. */
test('executes through an injected isolate and enforces dry-run completion', async () => {
  const client = diskd.os.codeMode({
    mode: 'dry_run',
    catalog,
    validateCall,
    fixtures: [fixture],
    executor: async (request, tools) => {
      assert.equal(request.source, 'checked emitted JavaScript');
      assert.deepEqual(request.input, { caseId: 'case-1' });
      assert.deepEqual(Object.keys(tools).sort(), ['call', 'list', 'search']);
      return tools.call('drive__read', { path: '/record' });
    },
  });
  assert.deepEqual(
    await client.execute('checked emitted JavaScript', { caseId: 'case-1' }),
    fixture.result
  );
  assert.deepEqual(client.assertComplete(), ok(undefined));
  const unused = diskd.os.codeMode({
    mode: 'dry_run',
    catalog,
    validateCall,
    fixtures: [fixture],
    executor: async () => ok('skipped calls'),
  });
  const result = await unused.execute('checked', null);
  assert.equal(result.tag === 'Err' && result.error.code, 'FIXTURES_REMAINING');
});

/* REQ-3619-087: Failed isolated execution retains successful prior tool receipts and never falls back to local evaluation. */
test('retains observed receipts when the injected isolate throws or is absent', async () => {
  const client = diskd.os.codeMode({
    mode: 'dry_run',
    catalog,
    validateCall,
    fixtures: [fixture],
    executor: async (_request, tools) => {
      await tools.call('drive__read', { path: '/record' });
      throw new Error('guest failed');
    },
  });
  const result = await client.execute('checked', null);
  assert.equal(result.tag === 'Err' && result.error.code, 'EXECUTION_FAILED');
  assert.deepEqual(client.transcript(), [{ ...fixture, mode: 'dry_run' }]);
  assert.equal(client.assertComplete().tag, 'Err');
  const absent = await dry([]).execute('throw new Error("must never evaluate")', null);
  assert.equal(absent.tag === 'Err' && absent.error.code, 'EXECUTOR_UNAVAILABLE');
});

/* REQ-3619-087: Invalid catalog and non-JSON boundary data are rejected before invoking operation adapters. */
test('rejects duplicate grants, non-JSON arguments and thrown validators', async () => {
  let calls = 0;
  const params: CodeModeParams = {
    mode: 'live',
    catalog,
    validateCall,
    dispatch: async () => {
      calls++;
      return ok(null);
    },
  };
  const granted = catalog[0];
  assert.ok(granted);
  assert.equal(diskd.os.codeMode({ ...params, catalog: [granted, granted] }).list().tag, 'Err');
  assert.equal(
    (await diskd.os.codeMode(params).call('drive__read', { path: '/record', number: Infinity }))
      .tag,
    'Err'
  );
  const bad = diskd.os.codeMode({
    ...params,
    validateCall: () => {
      throw new Error('invalid validator');
    },
  });
  assert.equal((await bad.call('drive__read', { path: '/record' })).tag, 'Err');
  assert.equal(calls, 0);
});

/* REQ-3619-086: Malformed expected errors cannot become apparently valid fixture evidence. */
test('rejects a malformed fixture result at the configuration boundary', () => {
  const malformed = JSON.parse(
    '{"call":{"name":"drive__read","args":{"path":"/record"}},"result":{"tag":"Err","error":{"code":"invented","message":"bad fixture"}}}'
  ) as CodeModeFixture;
  assert.equal(dry([malformed]).list().tag, 'Err');
});

/* REQ-3619-086: Concurrent valid calls cannot erase an earlier fixture mismatch. */
test('keeps a concurrent mismatch sticky after another call consumes the expected fixture', async () => {
  const client = dry();
  await Promise.all([
    client.call('drive__read', { path: '/wrong' }),
    client.call('drive__read', { path: '/record' }),
  ]);
  const complete = client.assertComplete();
  assert.equal(complete.tag === 'Err' && complete.error.code, 'FIXTURE_MISMATCH');
});

/* REQ-3619-087: Cancellation after an owner response preserves the actual effect receipt while returning an aborted call. */
test('retains an observed owner success when cancellation arrives with that result', async () => {
  const controller = new AbortController();
  const client = diskd.os.codeMode({
    mode: 'live',
    catalog,
    validateCall,
    dispatch: async () => {
      controller.abort();
      return ok({ created: 'owner-id' });
    },
  });
  const result = await client.call('calendar__create', { title: 'Observed' }, controller.signal);
  assert.equal(result.tag === 'Err' && result.error.code, 'ABORTED');
  assert.deepEqual(client.transcript()[0]?.result, ok({ created: 'owner-id' }));
});

/* REQ-3619-086: Sparse arrays are not JSON fixtures and cannot match arbitrary supplied values at missing positions. */
test('rejects sparse fixture arrays before matching a different argument', async () => {
  const sparse = new Array<CodeModeValue>(1);
  const client = dry([
    { ...fixture, call: { ...fixture.call, args: { path: '/record', values: sparse } } },
  ]);
  assert.equal(
    (await client.call('drive__read', { path: '/record', values: ['different'] })).tag,
    'Err'
  );
  assert.equal(client.assertComplete().tag, 'Err');
});

/* REQ-3619-086: A caller cannot erase a persistent dry-run failure by modifying a returned result object. */
test('detaches persistent failure evidence from returned results', async () => {
  const client = dry();
  const result = await client.call('drive__read', { path: '/wrong' });
  Object.assign(result, { tag: 'Ok', value: null });
  await client.call('drive__read', { path: '/record' });
  assert.equal(client.assertComplete().tag, 'Err');
});
