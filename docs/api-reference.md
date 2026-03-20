# API Reference

Complete reference for all exports from `pydantic-ts`. Import the default `p` namespace for the most common operations:

```typescript
import p, { ValidationError } from 'pydantic-ts';
```

---

## Default Export: `p` Namespace

The `p` object mirrors Pydantic's top-level API and is the primary entry point.

### Primitive Factories

| Factory | Returns | TypeScript output type |
|---|---|---|
| `p.string()` | `PStringSchema` | `string` |
| `p.int()` | `PIntSchema` | `number` (integers only) |
| `p.float()` | `PFloatSchema` | `number` |
| `p.bool()` | `PBoolSchema` | `boolean` |
| `p.datetime()` | `PDatetimeSchema` | `Date` |
| `p.any()` | `PAnySchema` | `unknown` |
| `p.literal(value)` | `PLiteralSchema<T>` | `T` (exact literal type) |

### Composite Factories

| Factory | Returns | TypeScript output type |
|---|---|---|
| `p.array(itemSchema)` | `PArraySchema<T>` | `T[]` |
| `p.dict(keySchema, valueSchema)` | `PDictSchema<K, V>` | `Record<K, V>` |
| `p.union(options)` | `PUnionSchema<T>` | union of all option types |
| `p.discriminated_union(discriminator, options)` | `PDiscriminatedUnionSchema<T>` | union of all model types |

### Model and Utility Factories

| Factory | Returns | Description |
|---|---|---|
| `p.model(shape)` | `PModelSchema<T>` | Create a model schema from a shape object |
| `p.adapter(schema)` | `TypeAdapter<T>` | Wrap any schema for standalone validation |
| `p.settings(shape)` | `PSettingsSchema<T>` | Environment-aware settings schema |

### Type Helper

```typescript
type p.infer<T extends { _output: unknown }> = T["_output"]
```

Extracts the output TypeScript type from any schema builder or model schema.

```typescript
type User = p.infer<typeof UserSchema>;
```

---

## `BaseSchema<T>` — Shared Field Methods

All schema builders extend `BaseSchema<T>`. These methods are available on every field type.

### Validation & Transformation

| Method | Signature | Description |
|---|---|---|
| `.validate(fn)` | `(value: T, ctx: ValidationContext) => T` | Add a field-level validator/transformer |
| `.nullable()` | `() => PNullableSchema<T>` | Accept `null` (and `undefined`) — output becomes `T \| null` |
| `.optional()` | `() => PNullableSchema<T>` | Alias for `.nullable()` |

### Defaults

| Method | Signature | Description |
|---|---|---|
| `.default(value)` | `(value: T) => this` | Static default — field becomes optional in model |
| `.default_factory(fn)` | `(fn: () => T) => this` | Dynamic default — called fresh per parse |

### Serialization

| Method | Signature | Description |
|---|---|---|
| `.serialize(fn)` | `(fn: (value: T) => unknown) => this` | Add a field-level serializer |

### Metadata (appears in JSON Schema)

| Method | Signature | Description |
|---|---|---|
| `.describe(text)` | `(text: string) => this` | Adds `description` to JSON Schema |
| `.examples(...values)` | `(...values: T[]) => this` | Adds `examples` array to JSON Schema |
| `.alias(name)` | `(name: string) => this` | Read field from a different input key |

### Settings-specific

| Method | Signature | Description |
|---|---|---|
| `.env(varName)` | `(varName: string) => this` | Bind to a named environment variable |
| `.coerce()` | `() => this` | Auto-coerce string env values to the field type |

---

## `PStringSchema`

Extends `BaseSchema<string>`.

| Method | Description |
|---|---|
| `.min_length(n: number)` | Minimum string length (inclusive) |
| `.max_length(n: number)` | Maximum string length (inclusive) |
| `.pattern(r: RegExp)` | Must match the regular expression |
| `.email()` | Shorthand: `.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)` |
| `.url()` | Shorthand: `.pattern(/^https?:\/\/.+/)` |
| `.nonempty()` | Shorthand: `.min_length(1)` |

---

## `PIntSchema`

Extends `BaseSchema<number>`. Requires `Number.isInteger(input)` — floats are rejected.

| Method | Description |
|---|---|
| `.gt(n: number)` | Must be strictly greater than `n` |
| `.ge(n: number)` | Must be greater than or equal to `n` |
| `.lt(n: number)` | Must be strictly less than `n` |
| `.le(n: number)` | Must be less than or equal to `n` |
| `.multiple_of(n: number)` | Must be divisible by `n` with no remainder |
| `.positive()` | Shorthand: `.gt(0)` |
| `.nonnegative()` | Shorthand: `.ge(0)` |

---

## `PFloatSchema`

Extends `BaseSchema<number>`. Accepts any JavaScript number (including integers).

Same numeric constraint methods as `PIntSchema`: `.gt()`, `.ge()`, `.lt()`, `.le()`, `.multiple_of()`, `.positive()`.

---

## `PBoolSchema`

Extends `BaseSchema<boolean>`. Accepts only `true` or `false`.

No additional methods beyond the `BaseSchema` set.

---

## `PDatetimeSchema`

Extends `BaseSchema<Date>`. Accepts `Date`, ISO 8601 string, or Unix timestamp number. Always normalizes to `Date`.

No additional methods beyond the `BaseSchema` set.

---

## `PAnySchema`

Extends `BaseSchema<unknown>`. Passes any input through without validation.

---

## `PLiteralSchema<T>`

Extends `BaseSchema<T>`. Accepts only the exact value provided at construction (`===` comparison). `T` is `string | number | boolean | null`.

---

## `PNullableSchema<T>`

Extends `BaseSchema<T | null>`. Wraps another schema to accept `null` and `undefined` (coerced to `null`). Created by calling `.nullable()` or `.optional()` on any schema.

---

## `PArraySchema<T>`

Extends `BaseSchema<T[]>`. Validates arrays where every element matches the item schema.

| Method | Description |
|---|---|
| `.nonempty()` | Adds a validator that rejects empty arrays |

---

## `PDictSchema<K, V>`

Extends `BaseSchema<Record<K, V>>`. Validates plain objects where every key matches `keySchema` and every value matches `valueSchema`.

---

## `PUnionSchema<T>`

Extends `BaseSchema<T>`. Tries each option in order; returns the first that succeeds.

---

## `PDiscriminatedUnionSchema<T>`

Extends `BaseSchema<T>`. Reads the discriminator field from the input object to select the matching model variant.

---

## `PModelSchema<T>`

Created by `p.model(shape)`.

### Parsing

| Method | Signature | Description |
|---|---|---|
| `.parse(input, opts?)` | `(input: unknown, opts?: ParseOptions) => ParsedModel<T>` | Parse and validate. Throws `ValidationError` on failure |
| `.safe_parse(input, opts?)` | `(input: unknown, opts?: ParseOptions) => SafeParseResult<T>` | Non-throwing variant |

**`ParseOptions`:**

```typescript
type ParseOptions = {
  partial?: boolean;  // skip required-field checks (for PATCH)
  strict?:  boolean;  // reserved
};
```

**`SafeParseResult<T>`:**

```typescript
type SafeParseResult<T> =
  | { success: true;  data:  ParsedModel<T>  }
  | { success: false; error: ValidationError };
```

### Validators and Serializers

| Method | Signature | Description |
|---|---|---|
| `.validate(fn)` | `(fn: (value: T, ctx: ValidationContext) => T) => this` | Add model-level validator (runs after all fields pass) |
| `.serialize_model(fn)` | `(fn: (value: T) => Record<string, unknown>) => this` | Replace entire dump output |
| `.serialize(field, fn)` | `(field: keyof T, fn: (value: unknown) => unknown) => this` | Add field-level serializer by field name |

### JSON Schema

| Method | Signature | Description |
|---|---|---|
| `.json_schema(mode?)` | `(mode?: 'validation' \| 'serialization') => Record<string, unknown>` | Generate Draft 2020-12 JSON Schema |

### Composition

| Method | Signature | Description |
|---|---|---|
| `.extend(extra)` | `(extra: Record<string, BaseSchema<unknown>>) => PModelSchema<T & U>` | New model adding/overriding fields |
| `.pick(...keys)` | `(...keys: (keyof T)[]) => PModelSchema<Pick<T, K>>` | New model with only the specified fields |
| `.omit(...keys)` | `(...keys: (keyof T)[]) => PModelSchema<Omit<T, K>>` | New model excluding the specified fields |
| `.partial()` | `() => PModelSchema<Partial<T>>` | New model where all fields are optional |

### Introspection

| Property | Type | Description |
|---|---|---|
| `.fields` | `Record<string, FieldNode>` | Raw field metadata |
| `._modelNode` | `ModelSchemaNode` | Internal schema node |

---

## `ParsedModel<T>`

Returned by `PModelSchema.parse()`. Field values are accessible directly (via Proxy).

| Member | Type / Signature | Description |
|---|---|---|
| `.dump(opts?)` | `(opts?: { exclude_unset?: boolean }) => Record<string, unknown>` | Serialize to plain object |
| `.dump_json(opts?)` | `(opts?: { exclude_unset?: boolean }) => string` | Serialize to JSON string |
| `.copy(updates?)` | `(updates?: Partial<T>) => ParsedModel<T>` | Immutable copy with optional field updates (re-validates) |
| `.fields_set` | `Set<string>` | Field names that were explicitly provided (not defaults) |
| `._data` | `T` | Raw validated data object |

---

## `ValidationError`

Thrown by `.parse()` when input fails validation.

| Member | Signature | Description |
|---|---|---|
| `.errors()` | `() => PydanticError[]` | List of all validation errors |
| `.error_count()` | `() => number` | Number of errors |
| `.message` | `string` | Human-readable summary |

**`PydanticError`:**

```typescript
type PydanticError = {
  type:   string;                   // machine-readable error code
  loc:    (string | number)[];      // path to failing field (e.g. ['user', 'email'])
  msg:    string;                   // human-readable message
  input:  unknown;                  // the value that failed
  ctx?:   Record<string, unknown>;  // extra context (bounds, patterns, etc.)
};
```

**Common `type` codes:**

| Code | Meaning |
|---|---|
| `missing` | Required field not present |
| `string_type` | Expected string |
| `string_too_short` | Below `min_length` |
| `string_too_long` | Above `max_length` |
| `string_pattern_mismatch` | Failed `.pattern()` / `.email()` / `.url()` |
| `int_type` | Expected integer |
| `float_type` | Expected number |
| `greater_than` | Failed `.gt()` |
| `greater_than_equal` | Failed `.ge()` |
| `less_than` | Failed `.lt()` |
| `less_than_equal` | Failed `.le()` |
| `multiple_of` | Failed `.multiple_of()` |
| `bool_type` | Expected boolean |
| `datetime_type` | Expected Date/string/number |
| `datetime_parsing` | Could not parse as Date |
| `literal_error` | Did not match literal value |
| `list_type` | Expected array |
| `dict_type` | Expected object |
| `union_error` | Did not match any union variant |
| `union_tag_invalid` | Discriminator value matched no variant |
| `model_type` | Expected object for model |
| `value_error` | Custom validator failure |
| `too_short` | Array `.nonempty()` failed |

---

## `ValidationContext`

Passed to validator functions. Use it to add structured errors from within a validator.

| Member | Signature | Description |
|---|---|---|
| `.add_error(msg, opts?)` | `(msg: string, opts?: ErrorOpts) => void` | Record a validation error |
| `.errors` | `PydanticError[]` | Accumulated errors |
| `.loc` | `(string \| number)[]` | Current path location |
| `.child(key)` | `(key: string \| number) => ValidationContext` | Create a child context for a sub-path |
| `.absorb(other)` | `(other: ValidationContext) => void` | Merge errors from a child context |

---

## `TypeAdapter<T>`

Wraps any schema (not just models) for standalone validation.

Created with `p.adapter(schema)`.

| Method | Signature | Description |
|---|---|---|
| `.parse(input, opts?)` | `(input: unknown, opts?: ParseOptions) => T` | Validate. Throws `ValidationError` on failure |
| `.safe_parse(input, opts?)` | `(input: unknown) => { success: true; data: T } \| { success: false; error: ValidationError }` | Non-throwing variant |
| `.json_schema()` | `() => Record<string, unknown>` | Generate JSON Schema |

---

## `PSettingsSchema<T>`

Created with `p.settings(shape)`. Environment-aware model schema.

| Method | Signature | Description |
|---|---|---|
| `.from_env(extra?)` | `(extra?: Record<string, string>) => ParsedModel<T>` | Load from `process.env` |
| `.from_dotenv(filePath?)` | `(filePath?: string) => ParsedModel<T>` | Load from a `.env` file (defaults to `".env"`) |
| `.parse(input)` | `(input: unknown) => ParsedModel<T>` | Parse a plain object (useful in tests) |
| `.schema` | `PModelSchema<T>` | Access the underlying model schema |

---

## Named Exports

```typescript
import {
  // Error class
  ValidationError,

  // Type helpers
  type ParseOptions,
  type SafeParseResult,
  type SafeParseSuccess,
  type SafeParseError,
  type PydanticError,

  // Schema node types (for advanced introspection)
  type SchemaNode,
  type FieldNode,
  type ModelSchemaNode,

  // Validation context (for use in validators)
  ValidationContext,

  // Schema builder classes (for instanceof checks or advanced composition)
  BaseSchema,
  PStringSchema,
  PIntSchema,
  PFloatSchema,
  PBoolSchema,
  PDatetimeSchema,
  PAnySchema,
  PLiteralSchema,
  PNullableSchema,
  PArraySchema,
  PDictSchema,
  PUnionSchema,
  PDiscriminatedUnionSchema,

  // Model
  PModelSchema,
  ParsedModel,
  model,

  // Composite factories (also on `p` namespace)
  array,
  dict,
  literal,
  union,
  discriminated_union,

  // Adapter
  TypeAdapter,
  adapter,

  // Settings
  PSettingsSchema,
  settings,

  // JSON Schema (low-level, usually accessed via .json_schema())
  generateJsonSchema,
  nodeToSchemaStandalone,
} from 'pydantic-ts';
```
