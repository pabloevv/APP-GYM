import { describe, expect, it, vi } from 'vitest';
import { LatestSaveQueue } from './workout-save';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
describe('latest workout save queue', () => {
  it('serializes writes, coalesces queued snapshots and ignores older acknowledgments', async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    const write = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const ack = vi.fn();
    const state = vi.fn();
    const queue = new LatestSaveQueue<number>(write, state, ack, vi.fn());
    queue.submit(1); queue.submit(2); queue.submit(3);
    expect(write.mock.calls).toEqual([[1]]);
    const settled = queue.settled();
    first.resolve(1);
    await vi.waitFor(() => expect(write.mock.calls).toEqual([[1], [3]]));
    expect(ack).not.toHaveBeenCalled();
    second.resolve(3);
    expect(await settled).toBe(true);
    expect(ack).toHaveBeenCalledExactlyOnceWith(3);
    expect(queue.dirty).toBe(false);
    expect(state).toHaveBeenLastCalledWith('saved');
  });
  it('holds failed edits, retries latest snapshot, and resolves failure without a false success', async () => {
    const first = deferred<number>();
    const write = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(3);
    const ack = vi.fn(), error = vi.fn();
    const queue = new LatestSaveQueue<number>(write, vi.fn(), ack, error);
    queue.submit(1); queue.submit(2);
    const settled = queue.settled();
    first.reject(new Error('offline'));
    expect(await settled).toBe(false);
    queue.submit(3);
    expect(write).toHaveBeenCalledTimes(1);
    expect(queue.dirty).toBe(true);
    queue.retry();
    expect(await queue.settled()).toBe(true);
    expect(write.mock.calls).toEqual([[1], [3]]);
    expect(ack).toHaveBeenCalledExactlyOnceWith(3);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
