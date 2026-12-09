export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** One in-flight write, one latest pending snapshot. Acknowledgments cannot replace newer edits. */
export class LatestSaveQueue<T> {
  private revision = 0;
  private pending: { value: T; revision: number } | null = null;
  private active = false;
  private failed = false;
  private listeners: ((ok: boolean) => void)[] = [];
  constructor(private write: (value: T) => Promise<T>, private changed: (state: SaveState) => void,
    private acknowledged: (value: T) => void, private error: (cause: unknown) => void) {}
  get dirty() { return this.active || this.pending !== null; }
  submit(value: T) {
    this.pending = { value, revision: ++this.revision };
    if (!this.failed) void this.run();
  }
  retry() { this.failed = false; void this.run(); }
  reset() { this.pending = null; this.failed = false; ++this.revision; this.changed('idle'); this.resolve(false); }
  settled(): Promise<boolean> {
    if (this.failed) return Promise.resolve(false);
    if (!this.dirty) return Promise.resolve(true);
    return new Promise(resolve => this.listeners.push(resolve));
  }
  private resolve(ok: boolean) { this.listeners.splice(0).forEach(resolve => resolve(ok)); }
  private async run() {
    if (this.active || this.failed || !this.pending) return;
    this.active = true;
    this.changed('saving');
    while (this.pending && !this.failed) {
      const item: { value: T; revision: number } = this.pending;
      this.pending = null;
      try {
        const saved = await this.write(item.value);
        if (item.revision === this.revision) this.acknowledged(saved);
      } catch (cause) {
        this.pending ??= item;
        this.failed = true;
        this.error(cause);
      }
    }
    this.active = false;
    this.changed(this.failed ? 'error' : 'saved');
    this.resolve(!this.failed);
  }
}
