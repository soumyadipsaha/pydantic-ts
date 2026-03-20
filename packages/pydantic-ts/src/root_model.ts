// ---------------------------------------------------------------------------
// RootModel — a single-value model. Use when the top-level type is not an
// object but a primitive, array, or other type. Mirrors Pydantic's RootModel.
// ---------------------------------------------------------------------------

import { type BaseSchema } from "./core/types.js";
import { ValidationContext } from "./core/schema.js";
import { ValidationError, validateNode, type ParseOptions } from "./core/engine.js";

export class RootModel<T> {
  declare readonly _output: T;
  readonly #schema: BaseSchema<T>;
  readonly root: T;

  private constructor(schema: BaseSchema<T>, value: T) {
    this.#schema = schema;
    this.root = value;
  }

  dump(): T {
    return this.root;
  }

  dump_json(): string {
    return JSON.stringify(this.root);
  }
}

export class RootModelSchema<T> {
  declare readonly _output: RootModel<T>;
  readonly #schema: BaseSchema<T>;

  constructor(schema: BaseSchema<T>) {
    this.#schema = schema;
  }

  parse(input: unknown, opts: ParseOptions = {}): RootModel<T> {
    const ctx = new ValidationContext();
    const result = validateNode(this.#schema._node, input, ctx, opts);
    if (ctx.errors.length > 0) throw new ValidationError(ctx.errors);
    return new (RootModel as unknown as new (schema: BaseSchema<T>, value: T) => RootModel<T>)(
      this.#schema,
      result as T,
    );
  }

  safe_parse(input: unknown, opts: ParseOptions = {}):
    | { success: true; data: RootModel<T> }
    | { success: false; error: ValidationError } {
    try {
      return { success: true, data: this.parse(input, opts) };
    } catch (err) {
      if (err instanceof ValidationError) return { success: false, error: err };
      throw err;
    }
  }
}

export function root_model<T>(schema: BaseSchema<T>): RootModelSchema<T> {
  return new RootModelSchema(schema);
}
