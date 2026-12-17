export interface Boundaries<T> {
  belowMin: T;
  min: T;
  max: T;
  aboveMax: T;
}

// The four values a boundary test needs for a numeric range, e.g. quantity 1..1000.
// step is the smallest change the field allows: 1 for whole numbers, 0.01 for money in units.
export function boundaries(min: number, max: number, step = 1): Boundaries<number> {
  if (min > max) throw new Error(`boundaries: min ${min} is greater than max ${max}`);
  const round = (n: number) => Number(n.toFixed(10)); // 0.1 + 0.2 style float noise
  return { belowMin: round(min - step), min, max, aboveMax: round(max + step) };
}

// The same for text length, e.g. a password of 8..72 characters (belowMin is "" when min is 0 or 1)
export function lengthBoundaries(min: number, max: number, char = "a"): Boundaries<string> {
  if (min < 0 || min > max) throw new Error(`lengthBoundaries: expected 0 <= min <= max, got ${min}..${max}`);
  const text = (n: number) => char.repeat(Math.max(n, 0));
  return { belowMin: text(min - 1), min: text(min), max: text(max), aboveMax: text(max + 1) };
}
