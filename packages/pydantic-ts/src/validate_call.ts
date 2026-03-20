// ---------------------------------------------------------------------------
// validate_call — wraps a function so its arguments are validated at call time.
// Mirrors Pydantic's @validate_call decorator.
// ---------------------------------------------------------------------------

import { type BaseSchema } from "./core/types.js";
import { ValidationContext } from "./core/schema.js";
import { ValidationError, validateNode, type ParseOptions } from "./core/engine.js";

type SchemaMap = Record<string, BaseSchema<unknown>>;
type InferArgs<S extends SchemaMap> = { [K in keyof S]: S[K]["_output"] };

/**
 * Wrap a function so its named arguments are validated before the function runs.
 *
 * @example
 * const createUser = validate_call(
 *   { email: p.string().email(), age: p.int().ge(0) },
 *   ({ email, age }) => ({ id: crypto.randomUUID(), email, age })
 * );
 * createUser({ email: "a@b.com", age: 25 });  // validated ✓
 * createUser({ email: "bad" });               // throws ValidationError
 */
export function validate_call<S extends SchemaMap, R>(
  schema: S,
  fn: (args: InferArgs<S>) => R,
  opts: ParseOptions = {},
): (args: Record<string, unknown>) => R {
  return (rawArgs: Record<string, unknown>): R => {
    const ctx = new ValidationContext();
    const validated: Record<string, unknown> = {};

    for (const [argName, argSchema] of Object.entries(schema)) {
      const fieldCtx = ctx.child(argName);
      const value = validateNode(argSchema._node, rawArgs[argName], fieldCtx, opts);
      ctx.absorb(fieldCtx);
      validated[argName] = value;
    }

    if (ctx.errors.length > 0) throw new ValidationError(ctx.errors);
    return fn(validated as InferArgs<S>);
  };
}

/**
 * Async version of validate_call — wraps the returned function in a Promise.
 * Useful for interface compatibility when the function is async.
 */
export function validate_call_async<S extends SchemaMap, R>(
  schema: S,
  fn: (args: InferArgs<S>) => R | Promise<R>,
  opts: ParseOptions = {},
): (args: Record<string, unknown>) => Promise<R> {
  const syncFn = validate_call(schema, fn as (args: InferArgs<S>) => R, opts);
  return async (rawArgs: Record<string, unknown>): Promise<R> => {
    return Promise.resolve(syncFn(rawArgs));
  };
}
