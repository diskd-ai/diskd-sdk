/** The parent prepares one authorized file and publishes it under its durable action identity. */
export type RoutineArtifactPublication = {
  readonly runId: string;
  readonly operationId: string;
  readonly stagedPath: string;
  readonly destinationPath: string;
  readonly sha256: string;
};

export type RoutineArtifactReceipt =
  | {
      readonly status: 'published';
      readonly runId: string;
      readonly operationId: string;
      readonly path: string;
      readonly sha256: string;
    }
  | {
      readonly status: 'conflict' | 'cancelled';
      readonly runId: string;
      readonly operationId: string;
    };

export type RoutineArtifactFence = { readonly status: 'cancelled'; readonly runId: string };

export type DriveRoutineArtifacts = {
  /** Commit a create-only publication or read its existing receipt. A cancelled run or foreign destination yields no file. */
  readonly publish: (request: RoutineArtifactPublication) => Promise<RoutineArtifactReceipt>;
  /** Fence further publications from this run. Previously committed operations retain their receipts. */
  readonly cancel: (request: { readonly runId: string }) => Promise<RoutineArtifactFence>;
};

export const createRoutineArtifacts = (
  call: (method: string, params: unknown) => Promise<unknown>
): DriveRoutineArtifacts => ({
  async publish({ runId, operationId, stagedPath, destinationPath, sha256 }) {
    const receipt = await call('drive/routine-artifacts/publish', {
      run_id: runId,
      operation_id: operationId,
      staged_path: stagedPath,
      destination_path: destinationPath,
      sha256,
    });
    if (
      !receipt ||
      typeof receipt !== 'object' ||
      !('run_id' in receipt) ||
      receipt.run_id !== runId ||
      !('operation_id' in receipt) ||
      receipt.operation_id !== operationId ||
      !('status' in receipt)
    )
      throw new Error('Invalid Drive routine publication receipt identity');
    if (receipt.status === 'conflict' || receipt.status === 'cancelled')
      return { status: receipt.status, runId, operationId };
    if (
      receipt.status !== 'published' ||
      !('path' in receipt) ||
      receipt.path !== destinationPath ||
      !('sha256' in receipt) ||
      receipt.sha256 !== sha256
    )
      throw new Error('Invalid Drive routine publication receipt');
    return { status: 'published', runId, operationId, path: destinationPath, sha256 };
  },
  async cancel({ runId }) {
    const receipt = await call('drive/routine-artifacts/cancel', { run_id: runId });
    if (
      !receipt ||
      typeof receipt !== 'object' ||
      !('status' in receipt) ||
      receipt.status !== 'cancelled' ||
      !('run_id' in receipt) ||
      receipt.run_id !== runId
    )
      throw new Error('Invalid Drive routine cancellation receipt');
    return { status: 'cancelled', runId };
  },
});
