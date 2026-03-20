// ---------------------------------------------------------------------------
// p.model() — creates a PModelSchema from a shape of schema builders.
// ---------------------------------------------------------------------------

import { type BaseSchema } from "./core/types.js";
import type {
  FieldNode,
  ModelSerializerFn,
  ModelValidatorFn,
  ModelSchemaNode,
} from "./core/schema.js";
import { ValidationContext } from "./core/schema.js";
import {
  ValidationError,
  validateModel,
  validateNode,
  serializeModel,
  type ParseOptions,
  type DumpOptions,
} from "./core/engine.js";
import { generateJsonSchema } from "./json_schema.js";

// ---------------------------------------------------------------------------
// Shape inference helpers — turn { email: PStringSchema, age: PIntSchema }
// into { email: string, age: number } at the type level.
// ---------------------------------------------------------------------------

type InferShape<S extends Record<string, BaseSchema<unknown>>> = {
  [K in keyof S]: S[K]["_output"];
};

// ---------------------------------------------------------------------------
// ParsedModel — the object returned by .parse(). Wraps the validated data and
// exposes dump(), dump_json(), copy(), fields_set.
// ---------------------------------------------------------------------------

export class ParsedModel<T extends Record<string, unknown>> {
  // Regular (non-private-class-field) properties so they remain accessible
  // when `this` is a Proxy wrapping the real instance.
  readonly __pydantic_data__: T;
  readonly __pydantic_schema__: PModelSchema<T>;

  constructor(data: T, schema: PModelSchema<T>) {
    this.__pydantic_data__ = data;
    this.__pydantic_schema__ = schema;
    const config = schema._modelNode.config ?? {};
    // Proxy field access so `model.email` works directly
    return new Proxy(this, {
      get(target, prop, receiver) {
        if (typeof prop === "string" && prop in data && !(prop in target)) {
          return data[prop as keyof T];
        }
        return Reflect.get(target, prop, receiver);
      },
      has(target, prop) {
        return prop in data || prop in target;
      },
      set(target, prop, value, receiver) {
        if (config.frozen) {
          throw new TypeError(`Cannot assign to field "${String(prop)}" on a frozen model`);
        }
        if (config.validate_assignment && typeof prop === "string" && prop in schema._modelNode.fields) {
          const fieldNode = schema._modelNode.fields[prop]!;
          const ctx = new ValidationContext([prop]);
          const validated = validateNode(fieldNode.schema, value, ctx, {});
          if (ctx.errors.length > 0) throw new ValidationError(ctx.errors);
          // Update the underlying data
          (target.__pydantic_data__ as Record<string, unknown>)[prop] = validated;
          return true;
        }
        return Reflect.set(target, prop, value, receiver);
      },
    });
  }

  /** Return the validated data as a plain object */
  dump(opts: DumpOptions = {}): Record<string, unknown> {
    const node = this.__pydantic_schema__._modelNode;
    const validated = this.__pydantic_data__ as Record<string, unknown>;

    if (opts.exclude_unset) {
      const fs = this.fields_set;
      const subset: Record<string, unknown> = {};
      for (const k of fs) subset[k] = validated[k];
      Object.defineProperty(subset, "__fields_set__", { value: fs, enumerable: false, writable: false });
      return serializeModel(node, subset, {}, opts);
    }

    return serializeModel(node, validated, {}, opts);
  }

  /** Return the validated data as a JSON string. Dates become ISO strings. */
  dump_json(opts: Omit<DumpOptions, "mode"> & { indent?: number } = {}): string {
    const { indent, ...rest } = opts;
    return JSON.stringify(this.dump({ ...rest, mode: "json" }), null, indent);
  }

  /** Immutable copy with optional field updates and optional deep cloning */
  copy(update: Partial<T> = {}, options: { deep?: boolean } = {}): ParsedModel<T> {
    if (options.deep) {
      const cloned = structuredClone(this.__pydantic_data__) as T;
      const merged = { ...cloned, ...update };
      return this.__pydantic_schema__.parse(merged);
    }
    const merged = { ...this.__pydantic_data__, ...update };
    return this.__pydantic_schema__.parse(merged);
  }

  /** Set of field names that were explicitly provided (not defaults) */
  get fields_set(): Set<string> {
    return (
      (this.__pydantic_data__ as unknown as { __fields_set__?: Set<string> }).__fields_set__ ?? new Set()
    );
  }

  /** Access to raw validated data */
  get _data(): T {
    return this.__pydantic_data__;
  }

  /** Extra fields when config.extra === 'allow' */
  get model_extra(): Record<string, unknown> {
    const knownKeys = new Set(Object.keys(this.__pydantic_schema__._modelNode.fields));
    const computedKeys = new Set(Object.keys(this.__pydantic_schema__._modelNode.computed_fields));
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(this.__pydantic_data__ as Record<string, unknown>)) {
      if (!knownKeys.has(k) && !computedKeys.has(k)) {
        extra[k] = v;
      }
    }
    return extra;
  }
}

// ---------------------------------------------------------------------------
// Safe parse result
// ---------------------------------------------------------------------------

export type SafeParseSuccess<T extends Record<string, unknown>> = { success: true; data: ParsedModel<T> };
export type SafeParseError = { success: false; error: ValidationError };
export type SafeParseResult<T extends Record<string, unknown>> = SafeParseSuccess<T> | SafeParseError;

// ---------------------------------------------------------------------------
// PModelSchema
// ---------------------------------------------------------------------------

export class PModelSchema<T extends Record<string, unknown>> {
  declare readonly _output: ParsedModel<T>;

  readonly _modelNode: ModelSchemaNode;

  // Expose _node so PModelSchema can be used as a nested field inside p.model()
  get _node(): ModelSchemaNode {
    return this._modelNode;
  }

  constructor(node: ModelSchemaNode) {
    this._modelNode = node;
  }

  /** Allow PModelSchema to be used as a field value inside another p.model() */
  _toFieldNode(): FieldNode {
    return {
      schema: this._modelNode,
      required: true,
      field_validators_before: [],
      field_validators: [],
      field_serializers: [],
    };
  }

  /** Add a before-validator — runs on raw input BEFORE field validation */
  validate_before(
    fn: (value: Record<string, unknown>, ctx: ValidationContext) => Record<string, unknown>,
  ): this {
    this._modelNode.model_validators_before.push(fn as ModelValidatorFn);
    return this;
  }

  /** Add a model-level validator (runs after all fields pass) */
  validate(
    fn: (value: T, ctx: ValidationContext) => T,
  ): this {
    this._modelNode.model_validators.push(fn as ModelValidatorFn);
    return this;
  }

  /** Add a model-level serializer */
  serialize_model(
    fn: (value: T) => Record<string, unknown>,
  ): this {
    this._modelNode.model_serializers.push(fn as ModelSerializerFn);
    return this;
  }

  /**
   * Add a field-level serializer by field name.
   * Convenience shorthand — equivalent to adding it on the field's schema builder.
   */
  serialize(field: keyof T & string, fn: (value: unknown) => unknown): this {
    const fieldNode = this._modelNode.fields[field];
    if (!fieldNode) throw new Error(`Unknown field "${field}"`);
    fieldNode.field_serializers.push(fn);
    return this;
  }

  /** Set json_schema_extra on the model */
  json_schema_extra(obj: Record<string, unknown>): this {
    this._modelNode.json_schema_extra = obj;
    return this;
  }

  /** Register a hook called after successful parse */
  model_post_init(fn: (data: T) => void): this {
    this._modelNode.model_post_init = fn as (data: Record<string, unknown>) => void;
    return this;
  }

  /** Parse and validate raw input. Throws ValidationError on failure. */
  parse(input: unknown, opts: ParseOptions = {}): ParsedModel<T> {
    const ctx = new ValidationContext();
    const result = validateModel(this._modelNode, input, ctx, opts);
    if (ctx.errors.length > 0) throw new ValidationError(ctx.errors);
    return new ParsedModel(result as T, this);
  }

  /** Parse without throwing — returns { success, data } or { success, error } */
  safe_parse(input: unknown, opts: ParseOptions = {}): SafeParseResult<T> {
    try {
      return { success: true, data: this.parse(input, opts) };
    } catch (err) {
      if (err instanceof ValidationError) return { success: false, error: err };
      throw err;
    }
  }

  /** Async parse — wraps parse() for interface compatibility */
  async parse_async(input: unknown, opts: ParseOptions = {}): Promise<ParsedModel<T>> {
    return Promise.resolve(this.parse(input, opts));
  }

  /** Async safe_parse — wraps safe_parse() for interface compatibility */
  async safe_parse_async(input: unknown, opts: ParseOptions = {}): Promise<SafeParseResult<T>> {
    return Promise.resolve(this.safe_parse(input, opts));
  }

  /** Expose field metadata for introspection */
  get fields(): Record<string, FieldNode> {
    return this._modelNode.fields;
  }

  /** Alias for parse() — mirrors Pydantic's model_validate() */
  model_validate(input: unknown, opts: ParseOptions = {}): ParsedModel<T> {
    return this.parse(input, opts);
  }

  /** Parse from a JSON string */
  model_validate_json(json: string, opts: ParseOptions = {}): ParsedModel<T> {
    return this.parse(JSON.parse(json), opts);
  }

  /**
   * Construct a model instance bypassing validation.
   * Useful for trusted data (e.g., reading from DB) where performance matters.
   */
  model_construct(data: Partial<T>): ParsedModel<T> {
    const result: Record<string, unknown> = {};
    for (const [fieldName, fieldNode] of Object.entries(this._modelNode.fields)) {
      if (fieldName in data) {
        result[fieldName] = (data as Record<string, unknown>)[fieldName];
      } else if (!fieldNode.required) {
        result[fieldName] = fieldNode.default_factory ? fieldNode.default_factory() : fieldNode.default;
      }
    }
    return new ParsedModel(result as T, this);
  }

  /** Apply model configuration options */
  with_config(config: import("./core/schema.js").ModelConfig): this {
    this._modelNode.config = { ...this._modelNode.config, ...config };
    return this;
  }

  /** Add a computed field — a derived value included in dump() output */
  computed_field(
    name: string,
    fn: (data: T) => unknown,
    opts: { description?: string } = {},
  ): this {
    this._modelNode.computed_fields[name] = {
      fn: fn as (data: Record<string, unknown>) => unknown,
    };
    if (opts.description !== undefined) {
      this._modelNode.computed_fields[name]!.description = opts.description;
    }
    return this;
  }

  /** Generate JSON Schema (Draft 2020-12) */
  json_schema(mode: "validation" | "serialization" = "validation"): Record<string, unknown> {
    return generateJsonSchema(this._modelNode, mode);
  }

  /** Extend this model with additional / overriding fields */
  extend<U extends Record<string, BaseSchema<unknown>>>(
    extra: U,
  ): PModelSchema<T & InferShape<U>> {
    const newFields: Record<string, FieldNode> = { ...this._modelNode.fields };
    for (const [k, v] of Object.entries(extra)) {
      newFields[k] = v._toFieldNode();
    }
    const extNode: ModelSchemaNode = {
      kind: "model",
      fields: newFields,
      computed_fields: { ...this._modelNode.computed_fields },
      model_validators_before: [...this._modelNode.model_validators_before],
      model_validators: [...this._modelNode.model_validators],
      model_serializers: [...this._modelNode.model_serializers],
    };
    if (this._modelNode.title !== undefined) extNode.title = this._modelNode.title;
    return new PModelSchema<T & InferShape<U>>(extNode);
  }

  /** Pick a subset of fields */
  pick<K extends keyof T & string>(...keys: K[]): PModelSchema<Pick<T, K>> {
    const newFields: Record<string, FieldNode> = {};
    for (const k of keys) {
      if (this._modelNode.fields[k]) newFields[k] = this._modelNode.fields[k]!;
    }
    return new PModelSchema<Pick<T, K>>({
      kind: "model",
      fields: newFields,
      computed_fields: {},
      model_validators_before: [],
      model_validators: [],
      model_serializers: [],
    });
  }

  /** Omit fields */
  omit<K extends keyof T & string>(...keys: K[]): PModelSchema<Omit<T, K>> {
    const omitSet = new Set(keys);
    const newFields: Record<string, FieldNode> = {};
    for (const [k, v] of Object.entries(this._modelNode.fields)) {
      if (!omitSet.has(k as K)) newFields[k] = v;
    }
    return new PModelSchema<Omit<T, K>>({
      kind: "model",
      fields: newFields,
      computed_fields: {},
      model_validators_before: [],
      model_validators: [],
      model_serializers: [],
    });
  }

  /** Make all fields optional (like TypeScript's Partial<>) */
  partial(): PModelSchema<Partial<T>> {
    const newFields: Record<string, FieldNode> = {};
    for (const [k, v] of Object.entries(this._modelNode.fields)) {
      newFields[k] = { ...v, required: false, default: v.default ?? null };
    }
    return new PModelSchema<Partial<T>>({
      kind: "model",
      fields: newFields,
      computed_fields: {},
      model_validators_before: [],
      model_validators: [],
      model_serializers: [],
    });
  }
}

// ---------------------------------------------------------------------------
// Factory — p.model(shape)
// ---------------------------------------------------------------------------

export function model<S extends Record<string, BaseSchema<unknown>>>(
  shape: S,
): PModelSchema<InferShape<S>> {
  const fields: Record<string, FieldNode> = {};
  for (const [key, builder] of Object.entries(shape)) {
    fields[key] = builder._toFieldNode();
  }
  return new PModelSchema<InferShape<S>>({
    kind: "model",
    fields,
    computed_fields: {},
    model_validators_before: [],
    model_validators: [],
    model_serializers: [],
  });
}
