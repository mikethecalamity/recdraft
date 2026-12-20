/**
 * A small in-memory cache for one server: a value is reused for `ttlMs` after it was asked for, and callers
 * asking at the same moment share one load. A load whose result `keep` turns down (e.g. a database error) is
 * forgotten at once, so the next caller tries again. The oldest entries go first past `max`.
 */
export function ttlCache<T>(ttlMs: number, max = 500, now: () => number = Date.now) {
  const entries = new Map<string, { at: number; value: Promise<T> }>();
  return (key: string, load: () => Promise<T>, keep: (value: T) => boolean = () => true): Promise<T> => {
    const hit = entries.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = load();
    entries.delete(key);
    entries.set(key, { at: now(), value });
    if (entries.size > max) entries.delete(entries.keys().next().value!);
    value.then(
      (v) => {
        if (!keep(v) && entries.get(key)?.value === value) entries.delete(key);
      },
      () => {
        if (entries.get(key)?.value === value) entries.delete(key);
      },
    );
    return value;
  };
}
