// ---------------------------------------------------------------------------
// TypeAdapter — validate any schema (not just models) as a standalone object.
// Equivalent to Pydantic's TypeAdapter.
// ---------------------------------------------------------------------------

import { type BaseSchema } from "./core/types.js";
import { ValidationContext } from "./core/schema.js";
import { ValidationError, validateNode, type ParseOptions, type DumpOptions } from "./core/engine.js";
import { generateJsonSchema, nodeToSchemaStandalone } from "./json_schema.js";

export class TypeAdapter<T> {
  _schema: BaseSchema<T>;

  constructor(schema: BaseSchema<T>) {
    this._schema = schema;
  }

  /** Validate and return typed value. Throws ValidationError on failure. */
  parse(input: unknown, opts: ParseOptions = {}): T {
    const ctx = new ValidationContext();
    const result = validateNode(this._schema._node, input, ctx, opts);
    if (ctx.errors.length > 0) throw new ValidationError(ctx.errors);
    return result as T;
  }

  /** No-throw variant */
  safe_parse(
    input: unknown,
    opts: ParseOptions = {},
  ): { success: true; data: T } | { success: false; error: ValidationError } {
    try {
      return { success: true, data: this.parse(input, opts) };
    } catch (err) {
      if (err instanceof ValidationError) return { success: false, error: err };
      throw err;
    }
  }

  /** Alias for parse() — mirrors Pydantic's TypeAdapter.validate_python() */
  validate_python(data: unknown, opts: ParseOptions = {}): T {
    return this.parse(data, opts);
  }

  /** Parse JSON string and validate */
  validate_json(json: string, opts: ParseOptions = {}): T {
    return this.parse(JSON.parse(json), opts);
  }

  /** Validate and return plain object (for non-model schemas, just returns validated value) */
  dump_python(data: unknown, opts: ParseOptions = {}): unknown {
    return this.parse(data, opts);
  }

  /** Validate then JSON.stringify */
  dump_json(data: unknown, opts: { indent?: number } = {}): string {
    const { indent } = opts;
    const validated = this.parse(data);
    return JSON.stringify(validated, null, indent);
  }

  /** Generate JSON Schema for the wrapped schema type */
  json_schema(): Record<string, unknown> {
    const node = this._schema._node;
    if (node.kind === "model") {
      return generateJsonSchema(node, "validation");
    }
    return {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      ...nodeToSchemaStandalone(node),
    };
  }
}

export function adapter<T>(schema: BaseSchema<T>): TypeAdapter<T> {
  return new TypeAdapter<T>(schema);
}
