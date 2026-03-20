// ---------------------------------------------------------------------------
// Internal schema representation — mirrors pydantic-core's schema node format.
// All schema builders compile down to these nodes; the validation engine and
// JSON Schema generator both consume them.
// ---------------------------------------------------------------------------

export type StrConstraints = {
  min_length?: number;
  max_length?: number;
  pattern?: RegExp;
  strip_whitespace?: boolean;
  to_lower?: boolean;
  to_upper?: boolean;
};

export type NumConstraints = {
  gt?: number;
  ge?: number;
  lt?: number;
  le?: number;
  multiple_of?: number;
};

// mode='before' → runs before type coercion/validation
// mode='after'  → runs after (default)
export type ValidatorMode = "before" | "after";

export type FieldValidatorFn = (value: unknown, ctx: ValidationContext) => unknown;
export type ModelValidatorFn = (value: Record<string, unknown>, ctx: ValidationContext) => Record<string, unknown>;
export type FieldSerializerFn = (value: unknown) => unknown;
export type ModelSerializerFn = (value: Record<string, unknown>) => Record<string, unknown>;

// ---------------------------------------------------------------------------
// Model configuration (mirrors Pydantic's model_config / ConfigDict)
// ---------------------------------------------------------------------------

export type ModelConfig = {
  /** Forbid, ignore, or allow extra fields not declared in the schema */
  extra?: "forbid" | "ignore" | "allow";
  /** Reject input that requires coercion (string → number, etc.) */
  strict?: boolean;
  /** Prevent mutation of parsed instances */
  frozen?: boolean;
  /** Accept field by name even when alias is set */
  populate_by_name?: boolean;
  /** Alias generator function (e.g., camelCase → snake_case) */
  alias_generator?: (fieldName: string) => string;
  /** Re-validate values when assigned to fields on a parsed model */
  validate_assignment?: boolean;
  /** Read field values via property access (supports class instances) */
  from_attributes?: boolean;
};

export type SchemaNode =
  | { kind: "str"; constraints: StrConstraints }
  | { kind: "int"; constraints: NumConstraints }
  | { kind: "float"; constraints: NumConstraints }
  | { kind: "bool" }
  | { kind: "datetime" }
  | { kind: "date" }
  | { kind: "uuid" }
  | { kind: "any" }
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "enum"; values: (string | number)[]; enumType?: "string" | "number" }
  | { kind: "nullable"; inner: SchemaNode }
  | { kind: "list"; items: SchemaNode; min_items?: number; max_items?: number }
  | { kind: "set"; items: SchemaNode; min_items?: number; max_items?: number }
  | { kind: "dict"; keys: SchemaNode; values: SchemaNode; min_items?: number; max_items?: number }
  | { kind: "union"; options: SchemaNode[] }
  | {
      kind: "discriminated_union";
      discriminator: string;
      options: ModelSchemaNode[];
    }
  | { kind: "url" }
  | { kind: "email" }
  | { kind: "ip_address" }
  | { kind: "time" }
  | { kind: "bytes" }
  | { kind: "json"; inner: SchemaNode | null }
  | { kind: "lazy"; get: () => SchemaNode }
  | ModelSchemaNode;

export type ModelSchemaNode = {
  kind: "model";
  fields: Record<string, FieldNode>;
  computed_fields: Record<string, ComputedFieldNode>;
  model_validators_before: ModelValidatorFn[];
  model_validators: ModelValidatorFn[];
  model_serializers: ModelSerializerFn[];
  title?: string;
  config?: ModelConfig;
  model_post_init?: (data: Record<string, unknown>) => void;
  json_schema_extra?: Record<string, unknown>;
};

export type FieldNode = {
  schema: SchemaNode;
  required: boolean;
  default?: unknown;
  default_factory?: () => unknown;
  description?: string;
  examples?: unknown[];
  alias?: string;
  // env var name — used by settings only
  env?: string;
  coerce?: boolean;
  // before validators run before type validation; after validators run after
  field_validators_before: FieldValidatorFn[];
  field_validators: FieldValidatorFn[];
  field_serializers: FieldSerializerFn[];
  // if true, this field is excluded from serialization output
  exclude?: boolean;
  json_schema_extra?: Record<string, unknown>;
};

export type ComputedFieldNode = {
  fn: (data: Record<string, unknown>) => unknown;
  description?: string;
  return_type?: SchemaNode;
};

// ---------------------------------------------------------------------------
// Validation context — passed to validators so they can add structured errors
// ---------------------------------------------------------------------------

export type PydanticError = {
  type: string;
  loc: (string | number)[];
  msg: string;
  input: unknown;
  ctx?: Record<string, unknown>;
};

export class ValidationContext {
  readonly errors: PydanticError[] = [];
  readonly loc: (string | number)[];

  constructor(loc: (string | number)[] = []) {
    this.loc = loc;
  }

  add_error(msg: string, opts: { type?: string; ctx?: Record<string, unknown>; input?: unknown; loc?: (string | number)[] } = {}) {
    const err: PydanticError = {
      type: opts.type ?? "value_error",
      loc: opts.loc ?? this.loc,
      msg,
      input: opts.input,
    };
    if (opts.ctx !== undefined) err.ctx = opts.ctx;
    this.errors.push(err);
  }

  child(key: string | number): ValidationContext {
    return new ValidationContext([...this.loc, key]);
  }

  absorb(other: ValidationContext) {
    this.errors.push(...other.errors);
  }
}
