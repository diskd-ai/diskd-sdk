import assert from 'node:assert/strict';
import test from 'node:test';
import { diskd } from '../sdk/diskd.js';

const runId = 'run-1';
const operationId = 'a'.repeat(64);
const sha256 = 'b'.repeat(64);
const stagedPath =
  '/Projects/demo/.sessions/example_artifacts/office-run-1-' + operationId + '.xlsx';
const destinationPath = '/Projects/demo/trial.xlsx';
const request = { runId, operationId, stagedPath, destinationPath, sha256 };

function owner(reply: unknown) {
  const calls: { method: string; params: unknown }[] = [];
  const mock = test.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('X-Workspace-Id'), 'synthetic');
    const payload = JSON.parse(String(init.body));
    calls.push({ method: payload.method, params: payload.params });
    return Response.json({ jsonrpc: '2.0', id: payload.id, result: reply });
  });
  const drive = diskd.os.drive({
    version: 'v1',
    url: 'http://localhost/api/v1',
    auth: {
      signIn: async () => {},
      signOut: () => {},
      handleRedirectCallback: async () => {},
      getAccessToken: async () => 'test',
      getWorkspaceId: async () => 'synthetic',
      getToken: () => ({ accessToken: 'test' }),
      getRequestHeaders: async () => ({ 'X-Workspace-Id': 'synthetic' }),
    },
  });
  return { drive, calls, restore: () => mock.mock.restore() };
}

/* REQ-3997: publish and cancel address the authenticated owner and decode a correlated receipt. */
test('publishes the staged artifact and reads a receipt for this exact operation', async () => {
  const o = owner({
    status: 'published',
    run_id: runId,
    operation_id: operationId,
    path: destinationPath,
    sha256,
  });
  try {
    assert.deepEqual(await o.drive.routineArtifacts.publish(request), {
      status: 'published',
      runId,
      operationId,
      path: destinationPath,
      sha256,
    });
    assert.deepEqual(o.calls, [
      {
        method: 'drive/routine-artifacts/publish',
        params: {
          run_id: runId,
          operation_id: operationId,
          staged_path: stagedPath,
          destination_path: destinationPath,
          sha256,
        },
      },
    ]);
  } finally {
    o.restore();
  }
});

/* REQ-3997: cancelled or conflicted publications cannot become successful file deliveries. */
test('returns the two defined non-publication outcomes', async () => {
  for (const status of ['cancelled', 'conflict']) {
    const o = owner({ status, run_id: runId, operation_id: operationId });
    try {
      assert.deepEqual(await o.drive.routineArtifacts.publish(request), {
        status,
        runId,
        operationId,
      });
    } finally {
      o.restore();
    }
  }
});

/* REQ-3997: the client rejects receipts for another operation or an unrecognized outcome. */
test('rejects a mismatched receipt and incomplete replies', async () => {
  for (const reply of [
    null,
    { status: 'unknown' },
    { status: 'cancelled', run_id: 'other', operation_id: operationId },
    {
      status: 'published',
      run_id: runId,
      operation_id: operationId,
      path: destinationPath,
      sha256: 'other',
    },
  ]) {
    const o = owner(reply);
    try {
      await assert.rejects(o.drive.routineArtifacts.publish(request), /receipt/i);
    } finally {
      o.restore();
    }
  }
});

/* REQ-3997: a stop obtains the matching owner fence for the run. */
test('cancels only the named run through the same authenticated client', async () => {
  const o = owner({ status: 'cancelled', run_id: runId });
  try {
    assert.deepEqual(await o.drive.routineArtifacts.cancel({ runId }), {
      status: 'cancelled',
      runId,
    });
    assert.deepEqual(o.calls, [
      { method: 'drive/routine-artifacts/cancel', params: { run_id: runId } },
    ]);
  } finally {
    o.restore();
  }
});
