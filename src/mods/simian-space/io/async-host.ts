/** Minimal host scheduler contract for async I/O controllers without `herdr` or `gpui-kit` imports. */

interface CancellableTask {
  cancel(): void;
}

export interface FactoryLoaderHost {
  spawn: (run: (host: FactoryLoaderHost) => Promise<void>) => CancellableTask;
  notify: () => void;
  sleep?: ((ms: number) => Promise<void>) | undefined;
}
