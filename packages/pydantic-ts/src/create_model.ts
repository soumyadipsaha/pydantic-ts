// ---------------------------------------------------------------------------
// create_model — dynamic factory for creating named model schemas.
// ---------------------------------------------------------------------------

import { type BaseSchema } from "./core/types.js";
import { model, PModelSchema } from "./model.js";

type InferShape<S extends Record<string, BaseSchema<unknown>>> = {
  [K in keyof S]: S[K]["_output"];
};

/**
 * Dynamically create a named model schema.
 * Equivalent to Pydantic's `create_model()`.
 *
 * @example
 * const User = create_model("User", { name: p.string(), age: p.int() });
 * User.parse({ name: "Alice", age: 30 });
 */
export function create_model<S extends Record<string, BaseSchema<unknown>>>(
  name: string,
  fields: S,
): PModelSchema<InferShape<S>> {
  const schema = model(fields);
  schema._modelNode.title = name;
  return schema;
}
