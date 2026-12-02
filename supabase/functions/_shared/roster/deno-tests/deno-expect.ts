/**
 * Tiny Jest-style helpers on top of Deno.test and node:assert, so the PDF fixture tests
 * read like the rest of the suite without extra dependencies.
 */
import assert from 'node:assert/strict';

declare const Deno: { test(name: string, fn: () => Promise<void> | void): void };

let prefix = '';
export function describe(name: string, body: () => void): void {
  const previous = prefix;
  prefix = `${previous}${name} › `;
  body();
  prefix = previous;
}
export function it(name: string, fn: () => Promise<void> | void): void {
  Deno.test(`${prefix}${name}`, fn);
}

function matches(actual: unknown, expected: unknown): boolean {
  if (expected && typeof expected === 'object' && 'asymmetric' in (expected as object)) {
    return (expected as { test: (v: unknown) => boolean }).test(actual);
  }
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((e, i) => matches(actual[i], e))
    );
  }
  if (expected && typeof expected === 'object') {
    return (
      !!actual &&
      typeof actual === 'object' &&
      Object.entries(expected as object).every(([k, v]) =>
        matches((actual as Record<string, unknown>)[k], v),
      )
    );
  }
  return Object.is(actual, expected);
}

export function expect(actual: unknown) {
  return {
    toBe: (e: unknown) => assert.strictEqual(actual, e),
    toEqual: (e: unknown) => {
      if (e && typeof e === 'object' && !Array.isArray(e) && 'asymmetric' in (e as object)) {
        assert.ok(matches(actual, e), `expected ${JSON.stringify(actual)} to match`);
      } else {
        assert.deepStrictEqual(actual, e);
      }
    },
    toMatchObject: (e: unknown) =>
      assert.ok(
        matches(actual, e),
        `expected ${JSON.stringify(actual)} to match ${JSON.stringify(e)}`,
      ),
    toContain: (e: unknown) =>
      assert.ok(
        (actual as unknown[]).includes(e),
        `expected ${JSON.stringify(actual)} to contain ${JSON.stringify(e)}`,
      ),
    not: {
      toContain: (e: unknown) =>
        assert.ok(
          !(actual as unknown[]).includes(e),
          `expected ${JSON.stringify(actual)} not to contain ${JSON.stringify(e)}`,
        ),
    },
    toHaveLength: (n: number) => assert.strictEqual((actual as unknown[]).length, n),
    toBeLessThan: (n: number) => assert.ok((actual as number) < n, `${actual} < ${n}`),
    toBeLessThanOrEqual: (n: number) => assert.ok((actual as number) <= n, `${actual} <= ${n}`),
    toThrow: (cls?: new (...a: never[]) => Error) =>
      cls ? assert.throws(actual as () => void, cls) : assert.throws(actual as () => void),
    rejects: {
      toBeInstanceOf: (cls: new (...a: never[]) => Error) =>
        assert.rejects(actual as Promise<unknown>, cls),
      toMatchObject: (e: object) =>
        assert.rejects(actual as Promise<unknown>, (err: unknown) => matches(err, e)),
    },
  };
}
expect.arrayContaining = (items: unknown[]) => ({
  asymmetric: true,
  test: (v: unknown) => Array.isArray(v) && items.every((i) => v.includes(i)),
});
