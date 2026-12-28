/** Session-only cache for recomputable data. Reads refresh recency, never the expiry time. */
export class RecentCache<T> {
  private readonly items = new Map<string, { value: T; expires: number }>();
  constructor(private readonly limit: number, private readonly ttl = Infinity) {}

  get(key: string): T | undefined {
    const item = this.items.get(key);
    if (!item) return undefined;
    this.items.delete(key);
    if (item.expires <= Date.now()) return undefined;
    this.items.set(key, item);
    return item.value;
  }

  set(key: string, value: T) {
    const now = Date.now();
    this.items.delete(key);
    if (this.ttl !== Infinity) {
      for (const [id, item] of this.items) if (item.expires <= now) this.items.delete(id);
    }
    this.items.set(key, { value, expires: now + this.ttl });
    if (this.items.size > this.limit) this.items.delete(this.items.keys().next().value!);
  }

  clear() { this.items.clear(); }
}

/** Share simultaneous image decode requests. Neither errors nor completed promises are retained. */
export function sharePending<T>(load: (url: string) => Promise<T>) {
  const pending = new Map<string, Promise<T>>();
  return (url: string) => {
    const active = pending.get(url);
    if (active) return active;
    const request = load(url).finally(() => pending.delete(url));
    pending.set(url, request);
    return request;
  };
}
