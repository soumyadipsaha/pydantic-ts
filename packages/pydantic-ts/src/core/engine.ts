// ---------------------------------------------------------------------------
// Validation engine — walks a SchemaNode against raw input and returns a
// validated (and coerced) value, or accumulates PydanticErrors.
// ---------------------------------------------------------------------------

import {
  type FieldNode,
  type ModelSchemaNode,
  type SchemaNode,
  ValidationContext,
} from "./schema.js";

export class ValidationError extends Error {
  readonly _errors: import("./schema.js").PydanticError[];

  constructor(errors: import("./schema.js").PydanticError[]) {
    const summary = errors
      .map((e) => `  ${e.loc.join(".") || "(root)"}: ${e.msg}`)
      .join("\n");
    super(`Validation failed:\n${summary}`);
    this.name = "ValidationError";
    this._errors = errors;
  }

  errors() {
    return this._errors;
  }

  error_count() {
    return this._errors.length;
  }
}

export type DumpOptions = {
  exclude_unset?: boolean;
  exclude_none?: boolean;
  exclude_defaults?: boolean;
  by_alias?: boolean;
  include?: Set<string>;
  exclude?: Set<string>;
  mode?: "python" | "json";
  indent?: number;
};

export type ParseOptions = {
  partial?: boolean;
  strict?: boolean;
};

// ---------------------------------------------------------------------------
// Top-level entry point
// ---------------------------------------------------------------------------

export function validateNode(
  node: SchemaNode,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions = {},
): unknown {
  switch (node.kind) {
    case "str":
      return validateStr(node, input, ctx);
    case "int":
      return validateInt(node, input, ctx, opts);
    case "float":
      return validateFloat(node, input, ctx, opts);
    case "bool":
      return validateBool(input, ctx, opts);
    case "datetime":
      return validateDatetime(input, ctx);
    case "date":
      return validateDate(input, ctx);
    case "uuid":
      return validateUuid(input, ctx);
    case "any":
      return input;
    case "literal":
      return validateLiteral(node, input, ctx);
    case "enum":
      return validateEnum(node, input, ctx);
    case "nullable":
      return validateNullable(node, input, ctx, opts);
    case "list":
      return validateList(node, input, ctx, opts);
    case "set":
      return validateSet(node, input, ctx, opts);
    case "dict":
      return validateDict(node, input, ctx, opts);
    case "union":
      return validateUnion(node, input, ctx, opts);
    case "discriminated_union":
      return validateDiscriminatedUnion(node, input, ctx, opts);
    case "model":
      return validateModel(node, input, ctx, opts);
    case "url":
      return validateUrl(input, ctx);
    case "email":
      return validateEmail(input, ctx);
    case "ip_address":
      return validateIpAddress(input, ctx);
    case "time":
      return validateTime(input, ctx);
    case "bytes":
      return validateBytes(input, ctx);
    case "json":
      return validateJson(node, input, ctx, opts);
    case "lazy":
      return validateNode(node.get(), input, ctx, opts);
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

function validateStr(
  node: Extract<SchemaNode, { kind: "str" }>,
  input: unknown,
  ctx: ValidationContext,
): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected string, got ${typeof input}`, { type: "string_type", input });
    return undefined;
  }
  const { constraints } = node;

  // String transformations
  let value = input;
  if (constraints.strip_whitespace) value = value.trim();
  if (constraints.to_lower) value = value.toLowerCase();
  if (constraints.to_upper) value = value.toUpperCase();

  if (constraints.min_length !== undefined && value.length < constraints.min_length) {
    ctx.add_error(
      `String too short (min ${constraints.min_length}, got ${value.length})`,
      { type: "string_too_short", input, ctx: { min_length: constraints.min_length } },
    );
  }
  if (constraints.max_length !== undefined && value.length > constraints.max_length) {
    ctx.add_error(
      `String too long (max ${constraints.max_length}, got ${value.length})`,
      { type: "string_too_long", input, ctx: { max_length: constraints.max_length } },
    );
  }
  if (constraints.pattern !== undefined && !constraints.pattern.test(value)) {
    ctx.add_error(
      `String does not match pattern ${constraints.pattern}`,
      { type: "string_pattern_mismatch", input, ctx: { pattern: String(constraints.pattern) } },
    );
  }
  return value;
}

function validateInt(
  node: Extract<SchemaNode, { kind: "int" }>,
  input: unknown,
  ctx: ValidationContext,
  _opts: ParseOptions,
): number | undefined {
  if (typeof input !== "number" || !Number.isInteger(input)) {
    ctx.add_error(`Expected integer, got ${typeof input}${typeof input === "number" ? " (float)" : ""}`, {
      type: "int_type", input,
    });
    return undefined;
  }
  return validateNumConstraints(node.constraints, input, ctx);
}

function validateFloat(
  node: Extract<SchemaNode, { kind: "float" }>,
  input: unknown,
  ctx: ValidationContext,
  _opts: ParseOptions,
): number | undefined {
  if (typeof input !== "number") {
    ctx.add_error(`Expected number, got ${typeof input}`, { type: "float_type", input });
    return undefined;
  }
  return validateNumConstraints(node.constraints, input, ctx);
}

function validateBool(input: unknown, ctx: ValidationContext, _opts: ParseOptions): boolean | undefined {
  if (typeof input !== "boolean") {
    ctx.add_error(`Expected boolean, got ${typeof input}`, { type: "bool_type", input });
    return undefined;
  }
  return input;
}

function validateNumConstraints(
  c: import("./schema.js").NumConstraints,
  value: number,
  ctx: ValidationContext,
): number {
  if (c.gt !== undefined && !(value > c.gt))
    ctx.add_error(`Value must be > ${c.gt}`, { type: "greater_than", input: value, ctx: { gt: c.gt } });
  if (c.ge !== undefined && !(value >= c.ge))
    ctx.add_error(`Value must be >= ${c.ge}`, { type: "greater_than_equal", input: value, ctx: { ge: c.ge } });
  if (c.lt !== undefined && !(value < c.lt))
    ctx.add_error(`Value must be < ${c.lt}`, { type: "less_than", input: value, ctx: { lt: c.lt } });
  if (c.le !== undefined && !(value <= c.le))
    ctx.add_error(`Value must be <= ${c.le}`, { type: "less_than_equal", input: value, ctx: { le: c.le } });
  if (c.multiple_of !== undefined && value % c.multiple_of !== 0)
    ctx.add_error(`Value must be a multiple of ${c.multiple_of}`, {
      type: "multiple_of", input: value, ctx: { multiple_of: c.multiple_of },
    });
  return value;
}

function validateDatetime(input: unknown, ctx: ValidationContext): Date | undefined {
  if (input instanceof Date) {
    if (isNaN(input.getTime())) {
      ctx.add_error("Invalid date", { type: "datetime_type", input });
      return undefined;
    }
    return input;
  }
  if (typeof input === "string" || typeof input === "number") {
    const d = new Date(input);
    if (isNaN(d.getTime())) {
      ctx.add_error(`Cannot parse "${input}" as datetime`, { type: "datetime_parsing", input });
      return undefined;
    }
    return d;
  }
  ctx.add_error(`Expected datetime, got ${typeof input}`, { type: "datetime_type", input });
  return undefined;
}

function validateDate(input: unknown, ctx: ValidationContext): Date | undefined {
  if (input instanceof Date) {
    if (isNaN(input.getTime())) {
      ctx.add_error("Invalid date", { type: "date_type", input });
      return undefined;
    }
    return input;
  }
  if (typeof input === "string") {
    const d = new Date(`${input}T00:00:00.000Z`);
    if (isNaN(d.getTime())) {
      ctx.add_error(`Cannot parse "${input}" as date (expected YYYY-MM-DD)`, { type: "date_parsing", input });
      return undefined;
    }
    return d;
  }
  ctx.add_error(`Expected date string, got ${typeof input}`, { type: "date_type", input });
  return undefined;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateUuid(input: unknown, ctx: ValidationContext): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected UUID string, got ${typeof input}`, { type: "uuid_type", input });
    return undefined;
  }
  if (!UUID_REGEX.test(input)) {
    ctx.add_error(`Invalid UUID format`, { type: "uuid_parsing", input });
    return undefined;
  }
  return input.toLowerCase();
}

function validateLiteral(
  node: Extract<SchemaNode, { kind: "literal" }>,
  input: unknown,
  ctx: ValidationContext,
): unknown {
  if (input !== node.value) {
    ctx.add_error(`Expected literal ${JSON.stringify(node.value)}, got ${JSON.stringify(input)}`, {
      type: "literal_error", input, ctx: { expected: node.value },
    });
    return undefined;
  }
  return input;
}

function validateEnum(
  node: Extract<SchemaNode, { kind: "enum" }>,
  input: unknown,
  ctx: ValidationContext,
): unknown {
  if (!node.values.includes(input as string | number)) {
    ctx.add_error(
      `Expected one of ${JSON.stringify(node.values)}, got ${JSON.stringify(input)}`,
      { type: "enum_error", input, ctx: { expected: node.values } },
    );
    return undefined;
  }
  return input;
}

// ---------------------------------------------------------------------------
// New primitive validators
// ---------------------------------------------------------------------------

function validateUrl(input: unknown, ctx: ValidationContext): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected URL string, got ${typeof input}`, { type: "url_type", input });
    return undefined;
  }
  try {
    new URL(input);
    return input;
  } catch {
    ctx.add_error(`Invalid URL: "${input}"`, { type: "url_parsing", input });
    return undefined;
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(input: unknown, ctx: ValidationContext): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected email string, got ${typeof input}`, { type: "email_type", input });
    return undefined;
  }
  if (!EMAIL_REGEX.test(input)) {
    ctx.add_error(`Invalid email address: "${input}"`, { type: "email_parsing", input });
    return undefined;
  }
  return input;
}

const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6_REGEX = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;

function validateIpAddress(input: unknown, ctx: ValidationContext): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected IP address string, got ${typeof input}`, { type: "ip_type", input });
    return undefined;
  }
  if (IPV4_REGEX.test(input)) {
    const parts = input.split(".");
    if (parts.every((p) => {
      const n = parseInt(p, 10);
      return n >= 0 && n <= 255;
    })) {
      return input;
    }
  }
  if (IPV6_REGEX.test(input)) {
    return input;
  }
  ctx.add_error(`Invalid IP address: "${input}"`, { type: "ip_parsing", input });
  return undefined;
}

const TIME_REGEX = /^\d{2}:\d{2}(:\d{2})?$/;

function validateTime(input: unknown, ctx: ValidationContext): string | undefined {
  if (typeof input !== "string") {
    ctx.add_error(`Expected time string, got ${typeof input}`, { type: "time_type", input });
    return undefined;
  }
  if (!TIME_REGEX.test(input)) {
    ctx.add_error(`Invalid time format "${input}" (expected HH:MM or HH:MM:SS)`, { type: "time_parsing", input });
    return undefined;
  }
  return input;
}

function validateBytes(input: unknown, ctx: ValidationContext): Uint8Array | undefined {
  if (input instanceof Uint8Array) return input;
  // Buffer is a subclass of Uint8Array in Node.js
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) return input as unknown as Uint8Array;
  ctx.add_error(`Expected Buffer or Uint8Array, got ${typeof input}`, { type: "bytes_type", input });
  return undefined;
}

function validateJson(
  node: Extract<SchemaNode, { kind: "json" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): unknown {
  if (typeof input !== "string") {
    ctx.add_error(`Expected JSON string, got ${typeof input}`, { type: "json_type", input });
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    ctx.add_error(`Invalid JSON string`, { type: "json_parsing", input });
    return undefined;
  }
  if (node.inner !== null) {
    return validateNode(node.inner, parsed, ctx, opts);
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// Nullable
// ---------------------------------------------------------------------------

function validateNullable(
  node: Extract<SchemaNode, { kind: "nullable" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): unknown {
  if (input === null || input === undefined) return null;
  return validateNode(node.inner, input, ctx, opts);
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

function validateList(
  node: Extract<SchemaNode, { kind: "list" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): unknown[] | undefined {
  if (!Array.isArray(input)) {
    ctx.add_error(`Expected array, got ${typeof input}`, { type: "list_type", input });
    return undefined;
  }
  if (node.min_items !== undefined && input.length < node.min_items) {
    ctx.add_error(`Array too short (min ${node.min_items}, got ${input.length})`, {
      type: "too_short", input, ctx: { min_items: node.min_items },
    });
  }
  if (node.max_items !== undefined && input.length > node.max_items) {
    ctx.add_error(`Array too long (max ${node.max_items}, got ${input.length})`, {
      type: "too_long", input, ctx: { max_items: node.max_items },
    });
  }
  const result: unknown[] = [];
  for (let i = 0; i < input.length; i++) {
    const child = ctx.child(i);
    const val = validateNode(node.items, input[i], child, opts);
    ctx.absorb(child);
    result.push(val);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Set
// ---------------------------------------------------------------------------

function validateSet(
  node: Extract<SchemaNode, { kind: "set" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): Set<unknown> | undefined {
  const arr = Array.isArray(input) ? input : input instanceof Set ? [...input] : null;
  if (arr === null) {
    ctx.add_error(`Expected array or Set, got ${typeof input}`, { type: "set_type", input });
    return undefined;
  }
  if (node.min_items !== undefined && arr.length < node.min_items) {
    ctx.add_error(`Set too small (min ${node.min_items}, got ${arr.length})`, {
      type: "too_short", input, ctx: { min_items: node.min_items },
    });
  }
  if (node.max_items !== undefined && arr.length > node.max_items) {
    ctx.add_error(`Set too large (max ${node.max_items}, got ${arr.length})`, {
      type: "too_long", input, ctx: { max_items: node.max_items },
    });
  }
  const result = new Set<unknown>();
  for (let i = 0; i < arr.length; i++) {
    const child = ctx.child(i);
    const val = validateNode(node.items, arr[i], child, opts);
    ctx.absorb(child);
    result.add(val);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Dict
// ---------------------------------------------------------------------------

function validateDict(
  node: Extract<SchemaNode, { kind: "dict" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): Record<string, unknown> | undefined {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    ctx.add_error(`Expected object, got ${typeof input}`, { type: "dict_type", input });
    return undefined;
  }
  const entries = Object.entries(input as Record<string, unknown>);
  if (node.min_items !== undefined && entries.length < node.min_items) {
    ctx.add_error(`Dict too small (min ${node.min_items}, got ${entries.length})`, {
      type: "too_short", input, ctx: { min_items: node.min_items },
    });
  }
  if (node.max_items !== undefined && entries.length > node.max_items) {
    ctx.add_error(`Dict too large (max ${node.max_items}, got ${entries.length})`, {
      type: "too_long", input, ctx: { max_items: node.max_items },
    });
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    const keyCtx = ctx.child(k);
    const validatedKey = validateNode(node.keys, k, keyCtx, opts);
    ctx.absorb(keyCtx);
    const valCtx = ctx.child(k);
    const validatedVal = validateNode(node.values, v, valCtx, opts);
    ctx.absorb(valCtx);
    result[String(validatedKey)] = validatedVal;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Union
// ---------------------------------------------------------------------------

function validateUnion(
  node: Extract<SchemaNode, { kind: "union" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): unknown {
  for (const option of node.options) {
    const tryCtx = new ValidationContext(ctx.loc);
    const result = validateNode(option, input, tryCtx, opts);
    if (tryCtx.errors.length === 0) return result;
  }
  ctx.add_error(`Value did not match any union variant`, { type: "union_error", input });
  return undefined;
}

// ---------------------------------------------------------------------------
// Discriminated union
// ---------------------------------------------------------------------------

function validateDiscriminatedUnion(
  node: Extract<SchemaNode, { kind: "discriminated_union" }>,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions,
): unknown {
  if (typeof input !== "object" || input === null) {
    ctx.add_error(`Expected object for discriminated union`, { type: "dict_type", input });
    return undefined;
  }
  const disc = (input as Record<string, unknown>)[node.discriminator];
  const match = node.options.find((o) => {
    const discField = o.fields[node.discriminator];
    if (!discField) return false;
    const discNode = discField.schema;
    return discNode.kind === "literal" && discNode.value === disc;
  });
  if (!match) {
    ctx.add_error(
      `No variant matched discriminator "${node.discriminator}" = ${JSON.stringify(disc)}`,
      { type: "union_tag_invalid", input, ctx: { discriminator: node.discriminator } },
    );
    return undefined;
  }
  return validateModel(match, input, ctx, opts);
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

export function validateModel(
  node: ModelSchemaNode,
  input: unknown,
  ctx: ValidationContext,
  opts: ParseOptions = {},
): Record<string, unknown> | undefined {
  const config = node.config ?? {};

  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    ctx.add_error(`Expected object, got ${typeof input}`, { type: "model_type", input });
    return undefined;
  }

  // from_attributes: read via property access (supports class instances)
  const raw: Record<string, unknown> = config.from_attributes
    ? readViaPropertyAccess(input as object)
    : (input as Record<string, unknown>);

  // --- Before model validators (run on raw input) ---
  let preprocessed: Record<string, unknown> = raw;
  for (const validator of node.model_validators_before) {
    try {
      preprocessed = validator(preprocessed, ctx);
    } catch (err) {
      ctx.add_error(err instanceof Error ? err.message : String(err), { type: "value_error", input: preprocessed });
    }
  }
  if (ctx.errors.length > 0) return undefined;

  const result: Record<string, unknown> = {};
  const fields_set = new Set<string>();

  // Build alias → fieldName mapping
  const aliasMap: Record<string, string> = {};
  for (const [fieldName, fieldNode] of Object.entries(node.fields)) {
    const inputKey = resolveInputKey(fieldName, fieldNode, config);
    aliasMap[inputKey] = fieldName;
  }

  // Extra fields handling
  if (config.extra === "forbid") {
    for (const key of Object.keys(preprocessed)) {
      if (!(key in aliasMap) && !(key in node.fields)) {
        ctx.add_error(`Extra field not permitted: "${key}"`, {
          type: "extra_forbidden", input: preprocessed[key], loc: [...ctx.loc, key],
        });
      }
    }
    if (ctx.errors.length > 0) return undefined;
  }

  for (const [fieldName, fieldNode] of Object.entries(node.fields)) {
    const inputKey = resolveInputKey(fieldName, fieldNode, config);
    const isPresent = inputKey in preprocessed || (config.populate_by_name === true && fieldName in preprocessed);
    const rawValue = isPresent
      ? (inputKey in preprocessed ? preprocessed[inputKey] : preprocessed[fieldName])
      : undefined;

    if (!isPresent) {
      if (opts.partial) continue;
      if (!fieldNode.required) {
        result[fieldName] = fieldNode.default_factory !== undefined
          ? fieldNode.default_factory()
          : fieldNode.default;
        continue;
      }
      ctx.add_error(`Field required`, { type: "missing", input: undefined, loc: [...ctx.loc, fieldName] });
      continue;
    }

    fields_set.add(fieldName);

    // Coerce env strings if requested
    let value: unknown = coerceIfNeeded(fieldNode, rawValue);

    // Before field validators
    for (const validator of fieldNode.field_validators_before) {
      try {
        const vCtx = ctx.child(fieldName);
        value = validator(value, vCtx);
        ctx.absorb(vCtx);
      } catch (err) {
        ctx.add_error(err instanceof Error ? err.message : String(err), {
          type: "value_error", input: value, loc: [...ctx.loc, fieldName],
        });
      }
    }

    // Strict mode: disallow coercion by the engine itself
    const fieldCtx = ctx.child(fieldName);
    value = validateNode(fieldNode.schema, value, fieldCtx, opts.strict ? { ...opts, strict: true } : opts);
    ctx.absorb(fieldCtx);

    // After field validators
    for (const validator of fieldNode.field_validators) {
      try {
        const vCtx = ctx.child(fieldName);
        value = validator(value, vCtx);
        ctx.absorb(vCtx);
      } catch (err) {
        ctx.add_error(err instanceof Error ? err.message : String(err), {
          type: "value_error", input: value, loc: [...ctx.loc, fieldName],
        });
      }
    }

    result[fieldName] = value;
  }

  if (ctx.errors.length > 0) return undefined;

  // After model validators
  let current = result;
  for (const validator of node.model_validators) {
    try {
      current = validator(current, ctx);
    } catch (err) {
      ctx.add_error(err instanceof Error ? err.message : String(err), { type: "value_error", input: current });
    }
  }

  if (ctx.errors.length > 0) return undefined;

  // Compute computed fields
  for (const [name, cf] of Object.entries(node.computed_fields)) {
    try {
      current[name] = cf.fn(current);
    } catch (err) {
      ctx.add_error(err instanceof Error ? err.message : String(err), {
        type: "value_error", input: undefined, loc: [...ctx.loc, name],
      });
    }
  }

  // Capture extra fields if config.extra === 'allow'
  if (config.extra === "allow") {
    for (const [k, v] of Object.entries(preprocessed)) {
      if (!(k in result)) current[k] = v;
    }
  }

  Object.defineProperty(current, "__fields_set__", {
    value: fields_set,
    enumerable: false,
    writable: false,
  });

  // Call model_post_init hook if present
  if (node.model_post_init) {
    try {
      node.model_post_init(current);
    } catch (err) {
      ctx.add_error(err instanceof Error ? err.message : String(err), { type: "value_error", input: current });
    }
  }

  return current;
}

// ---------------------------------------------------------------------------
// Resolve the input key for a field (alias or alias_generator or field name)
// ---------------------------------------------------------------------------

function resolveInputKey(
  fieldName: string,
  fieldNode: FieldNode,
  config: import("./schema.js").ModelConfig,
): string {
  if (fieldNode.alias) return fieldNode.alias;
  if (config.alias_generator) return config.alias_generator(fieldName);
  return fieldName;
}

// ---------------------------------------------------------------------------
// Read all enumerable properties from a class instance or plain object
// ---------------------------------------------------------------------------

function readViaPropertyAccess(obj: object): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  // Collect all keys including prototype chain (for class instances)
  const keys = new Set<string>();
  let proto: object | null = obj;
  while (proto && proto !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      keys.add(key);
    }
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  // Also include own enumerable keys
  for (const key of Object.keys(obj)) {
    keys.add(key);
  }
  for (const key of keys) {
    if (key === "constructor") continue;
    try {
      result[key] = (obj as Record<string, unknown>)[key];
    } catch {
      // ignore getters that throw
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Coerce env strings → typed values (used by settings)
// ---------------------------------------------------------------------------

function coerceIfNeeded(fieldNode: FieldNode, value: unknown): unknown {
  if (!fieldNode.coerce || typeof value !== "string") return value;
  const kind = getLeafKind(fieldNode.schema);
  if (kind === "int") return parseInt(value, 10);
  if (kind === "float") return parseFloat(value);
  if (kind === "bool") return value === "true" || value === "1";
  return value;
}

function getLeafKind(node: SchemaNode): string {
  if (node.kind === "nullable") return getLeafKind(node.inner);
  return node.kind;
}

// ---------------------------------------------------------------------------
// Serialize a validated model — runs field and model serializers
// ---------------------------------------------------------------------------

export function serializeModel(
  node: ModelSchemaNode,
  validated: Record<string, unknown>,
  fieldSerializerMap: Record<string, import("./schema.js").FieldSerializerFn[]>,
  opts: DumpOptions = {},
): Record<string, unknown> {
  const config = node.config ?? {};
  const result: Record<string, unknown> = {};
  const fieldsSet: Set<string> | undefined =
    (validated as { __fields_set__?: Set<string> }).__fields_set__;

  for (const [fieldName, fieldNode] of Object.entries(node.fields)) {
    if (!(fieldName in validated)) continue;

    // exclude option
    if (fieldNode.exclude) continue;
    if (opts.exclude?.has(fieldName)) continue;
    if (opts.include && !opts.include.has(fieldName)) continue;

    const value = validated[fieldName];

    // exclude_unset
    if (opts.exclude_unset && fieldsSet && !fieldsSet.has(fieldName)) continue;
    // exclude_none
    if (opts.exclude_none && (value === null || value === undefined)) continue;
    // exclude_defaults
    if (opts.exclude_defaults) {
      const hasDefault = !fieldNode.required;
      if (hasDefault) {
        const defaultVal = fieldNode.default_factory ? fieldNode.default_factory() : fieldNode.default;
        if (value === defaultVal) continue;
      }
    }

    // Resolve output key
    let outputKey = fieldName;
    if (opts.by_alias) {
      if (fieldNode.alias) outputKey = fieldNode.alias;
      else if (config.alias_generator) outputKey = config.alias_generator(fieldName);
    }

    let serialized: unknown = value;

    // Recursively serialize nested models, propagating exclude_unset
    if (fieldNode.schema.kind === "model" && typeof value === "object" && value !== null) {
      serialized = serializeModel(
        fieldNode.schema as ModelSchemaNode,
        value as Record<string, unknown>,
        {},
        opts,
      );
    } else if (
      // Serialize Sets as arrays
      fieldNode.schema.kind === "set" && value instanceof Set
    ) {
      serialized = [...value];
    }

    // Run field-level serializers
    const serializers = fieldSerializerMap[fieldName] ?? fieldNode.field_serializers;
    for (const s of serializers) {
      serialized = s(serialized);
    }

    // In JSON mode, convert Date → ISO string
    if (opts.mode === "json" && serialized instanceof Date) {
      serialized = serialized.toISOString();
    }

    result[outputKey] = serialized;
  }

  // Computed fields in output
  for (const [name] of Object.entries(node.computed_fields)) {
    if (name in validated) result[name] = validated[name];
  }

  // Extra fields (when config.extra === 'allow') — pass through unknown keys
  if (config.extra === "allow") {
    const knownKeys = new Set([
      ...Object.keys(node.fields),
      ...Object.keys(node.computed_fields),
    ]);
    for (const [k, v] of Object.entries(validated)) {
      if (!knownKeys.has(k)) result[k] = v;
    }
  }

  // Run model-level serializers
  let current = result;
  for (const s of node.model_serializers) {
    current = s(current);
  }

  return current;
}
