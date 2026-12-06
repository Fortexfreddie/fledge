/** Single-instance, bounded LRU cache. Its TTL schedules refreshes; it is NOT
 * an approved source-freshness policy or an extension of provider timestamps.
 */
export class BoundedCache {
  private readonly values = new Map<string, { expires: number; value: unknown }>();
  private readonly pending = new Map<string, Promise<unknown>>();
  constructor(private readonly capacity = 32, private readonly refreshMs = 10000, private readonly now: () => number = Date.now) {}
  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.values.get(key);
    if (hit && hit.expires > this.now()) {
      this.values.delete(key); this.values.set(key, hit);
      return structuredClone(hit.value) as T;
    }
    this.values.delete(key);
    const running = this.pending.get(key);
    if (running) return structuredClone(await running) as T;
    if (this.pending.size >= this.capacity) throw new Error('Market refresh capacity exceeded');
    const promise = load().then((value) => {
      this.values.set(key, { value: structuredClone(value), expires: this.now() + this.refreshMs });
      while (this.values.size > this.capacity) {
        const oldest = this.values.keys().next().value;
        if (oldest !== undefined) this.values.delete(oldest);
      }
      return value;
    });
    this.pending.set(key, promise);
    try { return structuredClone(await promise); }
    finally { this.pending.delete(key); }
  }
  get size() { return this.values.size; }
}
