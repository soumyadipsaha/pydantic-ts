// ---------------------------------------------------------------------------
// Composite schema factories: array, dict, union, literal, discriminated_union
// ---------------------------------------------------------------------------

import { BaseSchema, PArraySchema, PDictSchema, PLiteralSchema, PUnionSchema } from "./core/types.js";
import type { ModelSchemaNode } from "./core/schema.js";
import { PModelSchema } from "./model.js";

// ---------------------------------------------------------------------------
// array
// ---------------------------------------------------------------------------

export function array<T>(items: BaseSchema<T>): PArraySchema<T> {
  return new PArraySchema<T>(items);
}

// ---------------------------------------------------------------------------
// dict / record
// ---------------------------------------------------------------------------

export function dict<K extends string, V>(
  keys: BaseSchema<K>,
  values: BaseSchema<V>,
): PDictSchema<K, V> {
  return new PDictSchema<K, V>(keys, values);
}

// ---------------------------------------------------------------------------
// literal
// ---------------------------------------------------------------------------

export function literal<T extends string | number | boolean | null>(
  value: T,
): PLiteralSchema<T> {
  return new PLiteralSchema<T>(value);
}

// ---------------------------------------------------------------------------
// union
// ---------------------------------------------------------------------------

type UnionInput = [BaseSchema<unknown>, ...BaseSchema<unknown>[]];
type UnionOutput<T extends UnionInput> = T[number]["_output"];

export function union<T extends UnionInput>(options: T): PUnionSchema<UnionOutput<T>> {
  return new PUnionSchema<UnionOutput<T>>(options);
}

// ---------------------------------------------------------------------------
// discriminated_union
// ---------------------------------------------------------------------------

type DiscriminatedModel = PModelSchema<Record<string, unknown>>;

export class PDiscriminatedUnionSchema<T> extends BaseSchema<T> {
  readonly _node: import("./core/schema.js").SchemaNode;

  constructor(discriminator: string, options: DiscriminatedModel[]) {
    super();
    this._node = {
      kind: "discriminated_union",
      discriminator,
      options: options.map((o) => o._modelNode as ModelSchemaNode),
    };
  }
}

export function discriminated_union<T extends Record<string, unknown>>(
  discriminator: string,
  options: PModelSchema<T>[],
): PDiscriminatedUnionSchema<T> {
  return new PDiscriminatedUnionSchema<T>(
    discriminator,
    options as DiscriminatedModel[],
  );
}
