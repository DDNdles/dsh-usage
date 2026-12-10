import { describe, expect, test } from 'vitest';
import {
  createSharedAbortableOperation,
  joinSharedAbortableOperation,
} from '../src/core/shared-abortable.js';

describe('shared abortable operations', () => {
  test('aborts underlying work after its last caller cancels', async () => {
    let operationSignal: AbortSignal | undefined;
    let markStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const operation = createSharedAbortableOperation(
      (signal) =>
        new Promise<string>((_resolve, reject) => {
          operationSignal = signal;
          markStarted();
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const caller = new AbortController();
    const pending = joinSharedAbortableOperation(operation, caller.signal);

    await started;
    caller.abort();

    await expect(pending).rejects.toBeDefined();
    await expect(operation.promise).rejects.toBeDefined();
    expect(operationSignal?.aborted).toBe(true);
  });

  test('keeps shared work running while another caller still waits', async () => {
    let finish!: (value: string) => void;
    const operation = createSharedAbortableOperation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const canceledCaller = new AbortController();
    const first = joinSharedAbortableOperation(operation, canceledCaller.signal);
    const second = joinSharedAbortableOperation(operation);

    canceledCaller.abort();

    await expect(first).rejects.toBeDefined();
    expect(operation.controller.signal.aborted).toBe(false);
    finish('complete');
    await expect(second).resolves.toBe('complete');
  });
});
