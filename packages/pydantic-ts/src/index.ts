// ---------------------------------------------------------------------------
// pydantic-ts — public API
// ---------------------------------------------------------------------------

export { ValidationError } from "./core/engine.js";
export type { ParseOptions, DumpOptions } from "./core/engine.js";
export type {
  PydanticError,
  SchemaNode,
  FieldNode,
  ModelSchemaNode,
  ModelConfig,
  ComputedFieldNode,
} from "./core/schema.js";
export { ValidationContext } from "./core/schema.js";

export {
  BaseSchema,
  PStringSchema,
  PIntSchema,
  PFloatSchema,
  PBoolSchema,
  PDatetimeSchema,
  PDateSchema,
  PUuidSchema,
  PEnumSchema,
  PSecretStrSchema,
  PAnySchema,
  PLiteralSchema,
  PNullableSchema,
  PArraySchema,
  PSetSchema,
  PDictSchema,
  PUnionSchema,
  PUrlSchema,
  PEmailSchema,
  PIpAddressSchema,
  PTimeSchema,
  PBytesSchema,
  PJsonSchema,
  PLazySchema,
} from "./core/types.js";

export { PModelSchema, ParsedModel, model } from "./model.js";
export type { SafeParseResult, SafeParseSuccess, SafeParseError } from "./model.js";

export {
  array,
  dict,
  literal,
  union,
  discriminated_union,
  PDiscriminatedUnionSchema,
} from "./composite.js";

export { set } from "./set.js";
export { TypeAdapter, adapter } from "./adapter.js";
export { PSettingsSchema, settings } from "./settings.js";
export type { SettingsConfig } from "./settings.js";
export { generateJsonSchema, nodeToSchemaStandalone } from "./json_schema.js";
export { RootModel, RootModelSchema, root_model } from "./root_model.js";
export { validate_call, validate_call_async } from "./validate_call.js";
export { create_model } from "./create_model.js";

// ---------------------------------------------------------------------------
// Default export: `p` namespace
// ---------------------------------------------------------------------------

import {
  PStringSchema,
  PIntSchema,
  PFloatSchema,
  PBoolSchema,
  PDatetimeSchema,
  PDateSchema,
  PUuidSchema,
  PEnumSchema,
  PSecretStrSchema,
  PAnySchema,
  PLiteralSchema,
  PSetSchema,
  PUrlSchema,
  PEmailSchema,
  PIpAddressSchema,
  PTimeSchema,
  PBytesSchema,
  PJsonSchema,
  PLazySchema,
} from "./core/types.js";
import { model } from "./model.js";
import { array, dict, union, discriminated_union, literal } from "./composite.js";
import { set } from "./set.js";
import { adapter } from "./adapter.js";
import { settings } from "./settings.js";
import { root_model } from "./root_model.js";
import { validate_call, validate_call_async } from "./validate_call.js";
import { create_model } from "./create_model.js";
import type { BaseSchema } from "./core/types.js";

const p = {
  // Primitives
  string: () => new PStringSchema(),
  int: () => new PIntSchema(),
  float: () => new PFloatSchema(),
  bool: () => new PBoolSchema(),
  datetime: () => new PDatetimeSchema(),
  date: () => new PDateSchema(),
  uuid: () => new PUuidSchema(),
  any: () => new PAnySchema(),
  secret_str: () => new PSecretStrSchema(),
  url: () => new PUrlSchema(),
  email: () => new PEmailSchema(),
  ip_address: () => new PIpAddressSchema(),
  time: () => new PTimeSchema(),
  bytes: () => new PBytesSchema(),
  json: <T>(inner?: BaseSchema<T>) => new PJsonSchema<T>(inner ?? null),
  lazy: <T>(get: () => BaseSchema<T>) => new PLazySchema<T>(get),
  literal,
  enum: <T extends string | number>(values: T[]) => new PEnumSchema<T>(values),

  // Constrained numeric helpers
  positive_int: () => new PIntSchema().gt(0),
  non_negative_int: () => new PIntSchema().ge(0),
  negative_int: () => new PIntSchema().lt(0),
  positive_float: () => new PFloatSchema().gt(0),
  non_negative_float: () => new PFloatSchema().ge(0),

  // Composites
  array,
  set,
  dict,
  union,
  discriminated_union,

  // Model
  model,
  root_model,
  create_model,

  // Utilities
  adapter,
  settings,
  validate_call,
  validate_call_async,
} as const;

export default p;

// Convenience type helper: p.infer<typeof MySchema>
export type infer<T extends { _output: unknown }> = T["_output"];
