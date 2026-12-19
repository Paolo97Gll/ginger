import { useRef } from 'preact/hooks';

/**
 * Value derived from inputs that stays valid until an instant: it is recomputed only when `key` changes or `now`
 * reaches the expiry or goes back before the computation (exploring the past), never on every tick. This keeps the per-second re-renders free of astronomy.
 */
export function useDerived<T>(key: string, now: number, compute: () => T, expiry: (value: T) => number): T {
  const ref = useRef<{ key: string; value: T; from: number; until: number } | undefined>(undefined);
  if (!ref.current || ref.current.key !== key || now < ref.current.from || now >= ref.current.until) {
    const value = compute();
    ref.current = { key, value, from: now, until: expiry(value) };
  }
  return ref.current.value;
}
