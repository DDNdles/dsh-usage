export interface SharedAbortableOperation<T> {
  promise: Promise<T>;
  controller: AbortController;
  waiters: number;
  settled: boolean;
}

export function createSharedAbortableOperation<T>(
  run: (signal: AbortSignal) => Promise<T>,
): SharedAbortableOperation<T> {
  const controller = new AbortController();
  const operation: SharedAbortableOperation<T> = {
    promise: Promise.resolve().then(() => run(controller.signal)),
    controller,
    waiters: 0,
    settled: false,
  };
  return operation;
}

export function joinSharedAbortableOperation<T>(
  operation: SharedAbortableOperation<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('The operation was aborted', 'AbortError'));
  }

  operation.waiters += 1;
  return new Promise((resolve, reject) => {
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      signal?.removeEventListener('abort', onAbort);
      operation.waiters -= 1;
      if (operation.waiters === 0 && !operation.settled) operation.controller.abort();
    };
    const onAbort = () => {
      release();
      reject(signal?.reason ?? new DOMException('The operation was aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    operation.promise.then(
      (value) => {
        release();
        resolve(value);
      },
      (error) => {
        release();
        reject(error);
      },
    );
  });
}
