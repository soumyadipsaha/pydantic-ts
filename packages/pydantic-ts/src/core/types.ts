// ---------------------------------------------------------------------------
// Primitive schema builders — every builder holds an internal SchemaNode and
// exposes a chainable API. `.field()` wraps into a FieldNode for use inside
// p.model(). Builders also track field-level validators and serializers.
// ---------------------------------------------------------------------------

import type {
  FieldNode,
  FieldSerializerFn,
  FieldValidatorFn,
  NumConstraints,
  SchemaNode,
  StrConstraints,
  ValidationContext,
} from "./schema.js";

// ---------------------------------------------------------------------------
// Shared base — carries validators, serializers, default, description, alias
// ---------------------------------------------------------------------------

export abstract class BaseSchema<TOutput> {
  // Phantom type — never exists at runtime but TypeScript uses it for inference
  declare readonly _output: TOutput;

  abstract readonly _node: SchemaNode;

  // Underscore-prefixed to signal internal use, public so subclasses and
  // factory helpers (PNullableSchema) can copy them across instances.
  _validators: FieldValidatorFn[] = [];
  _validators_before: FieldValidatorFn[] = [];
  _serializers: FieldSerializerFn[] = [];
  _default?: { value: unknown } | { factory: () => unknown };
  _description?: string;
  _examples?: unknown[];
  _alias?: string;
  _env?: string;
  _coerce?: boolean;
  _exclude?: boolean;
  _json_schema_extra?: Record<string, unknown>;

  /** Add an after-validator (runs after type coercion). Default mode. */
  validate(fn: (value: TOutput, ctx: ValidationContext) => TOutput): this {
    this._validators = [...this._validators, fn as FieldValidatorFn];
    return this;
  }

  /** Add a before-validator (runs on raw input before type coercion). */
  validate_before(fn: (value: unknown, ctx: ValidationContext) => unknown): this {
    this._validators_before = [...this._validators_before, fn as FieldValidatorFn];
    return this;
  }

  /** Exclude this field from dump() output */
  exclude(): this {
    this._exclude = true;
    return this;
  }

  serialize(fn: (value: TOutput) => unknown): this {
    this._serializers = [...this._serializers, fn as FieldSerializerFn];
    return this;
  }

  default(value: TOutput): this {
    this._default = { value };
    return this;
  }

  default_factory(factory: () => TOutput): this {
    this._default = { factory };
    return this;
  }

  describe(description: string): this {
    this._description = description;
    return this;
  }

  examples(...examples: TOutput[]): this {
    this._examples = examples;
    return this;
  }

  alias(name: string): this {
    this._alias = name;
    return this;
  }

  env(varName: string): this {
    this._env = varName;
    return this;
  }

  coerce(): this {
    this._coerce = true;
    return this;
  }

  /** Attach extra JSON Schema properties to this field */
  json_schema_extra(obj: Record<string, unknown>): this {
    this._json_schema_extra = obj;
    return this;
  }

  nullable(): PNullableSchema<TOutput> {
    return new PNullableSchema<TOutput>(this);
  }

  optional(): PNullableSchema<TOutput> {
    return this.nullable();
  }

  /** Compile this builder into a FieldNode for use in p.model() */
  _toFieldNode(): FieldNode {
    const node: FieldNode = {
      schema: this._node,
      required: this._default === undefined,
      field_validators_before: this._validators_before,
      field_validators: this._validators,
      field_serializers: this._serializers,
    };
    if (this._default !== undefined) {
      if ("value" in this._default) node.default = this._default.value;
      else node.default_factory = this._default.factory;
    }
    if (this._description !== undefined) node.description = this._description;
    if (this._examples !== undefined) node.examples = this._examples;
    if (this._alias !== undefined) node.alias = this._alias;
    if (this._env !== undefined) node.env = this._env;
    if (this._coerce !== undefined) node.coerce = this._coerce;
    if (this._exclude !== undefined) node.exclude = this._exclude;
    if (this._json_schema_extra !== undefined) node.json_schema_extra = this._json_schema_extra;
    return node;
  }
}

// ---------------------------------------------------------------------------
// String
// ---------------------------------------------------------------------------

export class PStringSchema extends BaseSchema<string> {
  readonly _node: SchemaNode;

  constructor(constraints: StrConstraints = {}) {
    super();
    this._node = { kind: "str", constraints };
  }

  private get _constraints(): StrConstraints {
    return (this._node as { kind: "str"; constraints: StrConstraints }).constraints;
  }

  min_length(n: number): this {
    this._constraints.min_length = n;
    return this;
  }

  max_length(n: number): this {
    this._constraints.max_length = n;
    return this;
  }

  pattern(r: RegExp): this {
    this._constraints.pattern = r;
    return this;
  }

  /** Alias for .pattern() */
  regex(r: RegExp): this {
    return this.pattern(r);
  }

  /** Trim whitespace during validation */
  strip_whitespace(): this {
    this._constraints.strip_whitespace = true;
    return this;
  }

  /** Lowercase during validation */
  to_lower(): this {
    this._constraints.to_lower = true;
    return this;
  }

  /** Uppercase during validation */
  to_upper(): this {
    this._constraints.to_upper = true;
    return this;
  }

  email(): this {
    return this.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  }

  url(): this {
    return this.pattern(/^https?:\/\/.+/);
  }

  nonempty(): this {
    return this.min_length(1);
  }
}

// ---------------------------------------------------------------------------
// Int
// ---------------------------------------------------------------------------

export class PIntSchema extends BaseSchema<number> {
  readonly _node: SchemaNode;

  constructor(constraints: NumConstraints = {}) {
    super();
    this._node = { kind: "int", constraints };
  }

  private get _constraints(): NumConstraints {
    return (this._node as { kind: "int"; constraints: NumConstraints }).constraints;
  }

  gt(n: number): this { this._constraints.gt = n; return this; }
  ge(n: number): this { this._constraints.ge = n; return this; }
  lt(n: number): this { this._constraints.lt = n; return this; }
  le(n: number): this { this._constraints.le = n; return this; }
  multiple_of(n: number): this { this._constraints.multiple_of = n; return this; }
  positive(): this { return this.gt(0); }
  nonnegative(): this { return this.ge(0); }
}

// ---------------------------------------------------------------------------
// Float
// ---------------------------------------------------------------------------

export class PFloatSchema extends BaseSchema<number> {
  readonly _node: SchemaNode;

  constructor(constraints: NumConstraints = {}) {
    super();
    this._node = { kind: "float", constraints };
  }

  private get _constraints(): NumConstraints {
    return (this._node as { kind: "float"; constraints: NumConstraints }).constraints;
  }

  gt(n: number): this { this._constraints.gt = n; return this; }
  ge(n: number): this { this._constraints.ge = n; return this; }
  lt(n: number): this { this._constraints.lt = n; return this; }
  le(n: number): this { this._constraints.le = n; return this; }
  multiple_of(n: number): this { this._constraints.multiple_of = n; return this; }
  positive(): this { return this.gt(0); }
  finite(): this { return this; } // enforced during validation
}

// ---------------------------------------------------------------------------
// Bool
// ---------------------------------------------------------------------------

export class PBoolSchema extends BaseSchema<boolean> {
  readonly _node: SchemaNode = { kind: "bool" };
}

// ---------------------------------------------------------------------------
// Datetime
// ---------------------------------------------------------------------------

export class PDatetimeSchema extends BaseSchema<Date> {
  readonly _node: SchemaNode = { kind: "datetime" };
}

// ---------------------------------------------------------------------------
// Any
// ---------------------------------------------------------------------------

export class PAnySchema extends BaseSchema<unknown> {
  readonly _node: SchemaNode = { kind: "any" };
}

// ---------------------------------------------------------------------------
// Literal
// ---------------------------------------------------------------------------

export class PLiteralSchema<T extends string | number | boolean | null> extends BaseSchema<T> {
  readonly _node: SchemaNode;

  constructor(value: T) {
    super();
    this._node = { kind: "literal", value };
  }
}

// ---------------------------------------------------------------------------
// Nullable wrapper
// ---------------------------------------------------------------------------

export class PNullableSchema<T> extends BaseSchema<T | null> {
  readonly _node: SchemaNode;

  constructor(inner: BaseSchema<T>) {
    super();
    this._node = { kind: "nullable", inner: inner._node };
    this._validators = [...inner._validators] as FieldValidatorFn[];
    this._validators_before = [...inner._validators_before] as FieldValidatorFn[];
    this._serializers = [...inner._serializers] as FieldSerializerFn[];
    if (inner._default !== undefined) this._default = inner._default;
    if (inner._description !== undefined) this._description = inner._description;
    if (inner._examples !== undefined) this._examples = inner._examples;
    if (inner._alias !== undefined) this._alias = inner._alias;
    if (inner._env !== undefined) this._env = inner._env;
    if (inner._coerce !== undefined) this._coerce = inner._coerce;
    if (inner._exclude !== undefined) this._exclude = inner._exclude;
    if (inner._json_schema_extra !== undefined) this._json_schema_extra = inner._json_schema_extra;
  }
}

// ---------------------------------------------------------------------------
// Array
// ---------------------------------------------------------------------------

export class PArraySchema<T> extends BaseSchema<T[]> {
  readonly _node: SchemaNode;

  constructor(items: BaseSchema<T>) {
    super();
    this._node = { kind: "list", items: items._node };
  }

  private get _listNode() {
    return this._node as Extract<SchemaNode, { kind: "list" }>;
  }

  min_items(n: number): this {
    this._listNode.min_items = n;
    return this;
  }

  max_items(n: number): this {
    this._listNode.max_items = n;
    return this;
  }

  nonempty(): this {
    return this.validate((v, ctx) => {
      if (v.length === 0) ctx.add_error("Array must not be empty", { type: "too_short", input: v });
      return v;
    });
  }
}

// ---------------------------------------------------------------------------
// Dict (Record)
// ---------------------------------------------------------------------------

export class PDictSchema<K extends string, V> extends BaseSchema<Record<K, V>> {
  readonly _node: SchemaNode;

  constructor(keys: BaseSchema<K>, values: BaseSchema<V>) {
    super();
    this._node = { kind: "dict", keys: keys._node, values: values._node };
  }

  private get _dictNode() {
    return this._node as Extract<SchemaNode, { kind: "dict" }>;
  }

  min_items(n: number): this {
    this._dictNode.min_items = n;
    return this;
  }

  max_items(n: number): this {
    this._dictNode.max_items = n;
    return this;
  }
}

// ---------------------------------------------------------------------------
// Set
// ---------------------------------------------------------------------------

export class PSetSchema<T> extends BaseSchema<Set<T>> {
  readonly _node: SchemaNode;

  constructor(items: BaseSchema<T>) {
    super();
    this._node = { kind: "set", items: items._node };
  }

  private get _setNode() {
    return this._node as Extract<SchemaNode, { kind: "set" }>;
  }

  min_items(n: number): this {
    this._setNode.min_items = n;
    return this;
  }

  max_items(n: number): this {
    this._setNode.max_items = n;
    return this;
  }
}

// ---------------------------------------------------------------------------
// Union
// ---------------------------------------------------------------------------

export class PUnionSchema<T> extends BaseSchema<T> {
  readonly _node: SchemaNode;

  constructor(options: BaseSchema<unknown>[]) {
    super();
    this._node = { kind: "union", options: options.map((o) => o._node) };
  }
}

// ---------------------------------------------------------------------------
// UUID
// ---------------------------------------------------------------------------

export class PUuidSchema extends BaseSchema<string> {
  readonly _node: SchemaNode = { kind: "uuid" };
}

// ---------------------------------------------------------------------------
// Date (date-only, no time)
// ---------------------------------------------------------------------------

export class PDateSchema extends BaseSchema<Date> {
  readonly _node: SchemaNode = { kind: "date" };
}

// ---------------------------------------------------------------------------
// Enum — validates that a value is one of a fixed set of string/number values
// ---------------------------------------------------------------------------

export class PEnumSchema<T extends string | number> extends BaseSchema<T> {
  readonly _node: SchemaNode;

  constructor(values: T[]) {
    super();
    this._node = { kind: "enum", values: values as (string | number)[] };
  }
}

// ---------------------------------------------------------------------------
// SecretStr — string that is hidden in serialization output by default
// ---------------------------------------------------------------------------

export class PSecretStrSchema extends BaseSchema<string> {
  readonly _node: SchemaNode;

  constructor() {
    super();
    this._node = { kind: "str", constraints: {} };
    // Default serializer hides the value
    this._serializers = [() => "**********"];
  }

  /** Reveal the secret value in serialization (opt-in) */
  reveal(): this {
    this._serializers = [];
    return this;
  }
}

// ---------------------------------------------------------------------------
// URL — validates URLs using URL constructor
// ---------------------------------------------------------------------------

export class PUrlSchema extends BaseSchema<string> {
  readonly _node: SchemaNode = { kind: "url" };
}

// ---------------------------------------------------------------------------
// Email — validates email strings
// ---------------------------------------------------------------------------

export class PEmailSchema extends BaseSchema<string> {
  readonly _node: SchemaNode = { kind: "email" };
}

// ---------------------------------------------------------------------------
// IpAddress — validates IPv4/IPv6
// ---------------------------------------------------------------------------

export class PIpAddressSchema extends BaseSchema<string> {
  readonly _node: SchemaNode = { kind: "ip_address" };
}

// ---------------------------------------------------------------------------
// Time — validates HH:MM or HH:MM:SS strings
// ---------------------------------------------------------------------------

export class PTimeSchema extends BaseSchema<string> {
  readonly _node: SchemaNode = { kind: "time" };
}

// ---------------------------------------------------------------------------
// Bytes — accepts Buffer/Uint8Array
// ---------------------------------------------------------------------------

export class PBytesSchema extends BaseSchema<Uint8Array> {
  readonly _node: SchemaNode = { kind: "bytes" };
}

// ---------------------------------------------------------------------------
// Json — parses a JSON string, then optionally validates with inner schema
// ---------------------------------------------------------------------------

export class PJsonSchema<T> extends BaseSchema<T> {
  readonly _node: SchemaNode;

  constructor(inner: BaseSchema<T> | null = null) {
    super();
    this._node = { kind: "json", inner: inner ? inner._node : null };
  }
}

// ---------------------------------------------------------------------------
// Lazy — for recursive schemas
// ---------------------------------------------------------------------------

export class PLazySchema<T> extends BaseSchema<T> {
  readonly _node: SchemaNode;

  constructor(get: () => BaseSchema<T>) {
    super();
    this._node = { kind: "lazy", get: () => get()._node };
  }
}
