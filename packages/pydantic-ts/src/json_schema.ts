// ---------------------------------------------------------------------------
// JSON Schema generator — Draft 2020-12
// Mirrors pydantic/json_schema.py in structure: walks a SchemaNode tree and
// builds the JSON Schema object. Shared/recursive models are emitted as $defs.
// ---------------------------------------------------------------------------

import type { FieldNode, ModelSchemaNode, SchemaNode } from "./core/schema.js";

type JSONSchemaObject = Record<string, unknown>;

type GeneratorContext = {
  mode: "validation" | "serialization";
  defs: Map<ModelSchemaNode, string>;   // model node → $defs key
  defsOutput: Record<string, JSONSchemaObject>;
  by_alias: boolean;
  visited: Set<SchemaNode>;  // for lazy cycle detection
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function generateJsonSchema(
  node: ModelSchemaNode,
  mode: "validation" | "serialization" = "validation",
  opts: { by_alias?: boolean; title?: string } = {},
): JSONSchemaObject {
  const ctx: GeneratorContext = {
    mode,
    defs: new Map(),
    defsOutput: {},
    by_alias: opts.by_alias ?? false,
    visited: new Set(),
  };

  if (opts.title && !node.title) {
    (node as { title?: string }).title = opts.title;
  }

  const schema = nodeToSchema(node, ctx);

  const result: JSONSchemaObject = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    ...schema,
  };

  if (Object.keys(ctx.defsOutput).length > 0) {
    result["$defs"] = ctx.defsOutput;
  }

  return result;
}

// ---------------------------------------------------------------------------
// Main dispatcher
// ---------------------------------------------------------------------------

function nodeToSchema(node: SchemaNode, ctx: GeneratorContext): JSONSchemaObject {
  switch (node.kind) {
    case "str":
      return strSchema(node);
    case "int":
      return { type: "integer", ...numConstraints(node.constraints) };
    case "float":
      return { type: "number", ...numConstraints(node.constraints) };
    case "bool":
      return { type: "boolean" };
    case "datetime":
      return { type: "string", format: "date-time" };
    case "date":
      return { type: "string", format: "date" };
    case "uuid":
      return { type: "string", format: "uuid" };
    case "any":
      return {};
    case "literal":
      return { const: node.value };
    case "enum":
      return { enum: node.values };
    case "nullable":
      return { anyOf: [nodeToSchema(node.inner, ctx), { type: "null" }] };
    case "list": {
      const s: JSONSchemaObject = { type: "array", items: nodeToSchema(node.items, ctx) };
      if (node.min_items !== undefined) s["minItems"] = node.min_items;
      if (node.max_items !== undefined) s["maxItems"] = node.max_items;
      return s;
    }
    case "set": {
      const s: JSONSchemaObject = { type: "array", items: nodeToSchema(node.items, ctx), uniqueItems: true };
      if (node.min_items !== undefined) s["minItems"] = node.min_items;
      if (node.max_items !== undefined) s["maxItems"] = node.max_items;
      return s;
    }
    case "dict": {
      const s: JSONSchemaObject = {
        type: "object",
        additionalProperties: nodeToSchema(node.values, ctx),
      };
      if (node.min_items !== undefined) s["minProperties"] = node.min_items;
      if (node.max_items !== undefined) s["maxProperties"] = node.max_items;
      return s;
    }
    case "union":
      return { anyOf: node.options.map((o) => nodeToSchema(o, ctx)) };
    case "discriminated_union":
      return discriminatedUnionSchema(node, ctx);
    case "model":
      return modelSchema(node, ctx);
    case "url":
      return { type: "string", format: "uri" };
    case "email":
      return { type: "string", format: "email" };
    case "ip_address":
      return { oneOf: [{ type: "string", format: "ipv4" }, { type: "string", format: "ipv6" }] };
    case "time":
      return { type: "string", format: "time" };
    case "bytes":
      return { type: "string", contentEncoding: "base64" };
    case "json":
      return node.inner ? nodeToSchema(node.inner, ctx) : {};
    case "lazy": {
      // Cycle detection for lazy schemas
      if (ctx.visited.has(node)) {
        return {};
      }
      ctx.visited.add(node);
      const inner = node.get();
      const result = nodeToSchema(inner, ctx);
      ctx.visited.delete(node);
      return result;
    }
  }
}

// ---------------------------------------------------------------------------
// String
// ---------------------------------------------------------------------------

function strSchema(node: Extract<SchemaNode, { kind: "str" }>): JSONSchemaObject {
  const schema: JSONSchemaObject = { type: "string" };
  const c = node.constraints;
  if (c.min_length !== undefined) schema["minLength"] = c.min_length;
  if (c.max_length !== undefined) schema["maxLength"] = c.max_length;
  if (c.pattern !== undefined) schema["pattern"] = c.pattern.source;
  return schema;
}

// ---------------------------------------------------------------------------
// Numeric constraints
// ---------------------------------------------------------------------------

function numConstraints(c: import("./core/schema.js").NumConstraints): JSONSchemaObject {
  const schema: JSONSchemaObject = {};
  if (c.gt !== undefined) schema["exclusiveMinimum"] = c.gt;
  if (c.ge !== undefined) schema["minimum"] = c.ge;
  if (c.lt !== undefined) schema["exclusiveMaximum"] = c.lt;
  if (c.le !== undefined) schema["maximum"] = c.le;
  if (c.multiple_of !== undefined) schema["multipleOf"] = c.multiple_of;
  return schema;
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

function modelSchema(node: ModelSchemaNode, ctx: GeneratorContext): JSONSchemaObject {
  // Detect recursion / reuse — if seen before, emit $ref
  if (ctx.defs.has(node)) {
    return { $ref: `#/$defs/${ctx.defs.get(node)!}` };
  }

  // Pick a unique name for this model
  const defKey = node.title ?? `Model${ctx.defs.size}`;

  // Reserve the name immediately to handle recursive schemas
  ctx.defs.set(node, defKey);

  const properties: Record<string, JSONSchemaObject> = {};
  const required: string[] = [];

  for (const [fieldName, fieldNode] of Object.entries(node.fields)) {
    if (fieldNode.exclude) continue;
    const outputKey = ctx.by_alias && fieldNode.alias ? fieldNode.alias : fieldName;
    properties[outputKey] = fieldNodeToSchema(fieldNode, ctx);
    if (fieldNode.required) required.push(outputKey);
  }

  // Computed fields appear in serialization schema
  for (const [name, cf] of Object.entries(node.computed_fields)) {
    const cfSchema: JSONSchemaObject = cf.return_type
      ? nodeToSchema(cf.return_type, ctx)
      : {};
    if (cf.description) cfSchema["description"] = cf.description;
    properties[name] = cfSchema;
  }

  const schema: JSONSchemaObject = { type: "object", properties };
  if (required.length > 0) schema["required"] = required;
  if (node.title) schema["title"] = node.title;

  // Merge json_schema_extra
  if (node.json_schema_extra) {
    for (const [k, v] of Object.entries(node.json_schema_extra)) {
      schema[k] = v;
    }
  }

  // If this is the root model (not yet in defsOutput), return inline.
  // Otherwise add to $defs and return a $ref.
  if (ctx.defsOutput[defKey] === undefined && ctx.defs.size === 1) {
    // Root model — inline
    return schema;
  }

  ctx.defsOutput[defKey] = schema;
  return { $ref: `#/$defs/${defKey}` };
}

// ---------------------------------------------------------------------------
// Field
// ---------------------------------------------------------------------------

function fieldNodeToSchema(fieldNode: FieldNode, ctx: GeneratorContext): JSONSchemaObject {
  const schema = nodeToSchema(fieldNode.schema, ctx);
  if (fieldNode.description) schema["description"] = fieldNode.description;
  if (fieldNode.examples && fieldNode.examples.length > 0) schema["examples"] = fieldNode.examples;
  if (!fieldNode.required && fieldNode.default !== undefined) schema["default"] = fieldNode.default;
  // Merge json_schema_extra
  if (fieldNode.json_schema_extra) {
    for (const [k, v] of Object.entries(fieldNode.json_schema_extra)) {
      schema[k] = v;
    }
  }
  return schema;
}

// ---------------------------------------------------------------------------
// Standalone export for non-model nodes (used by TypeAdapter)
// ---------------------------------------------------------------------------

export function nodeToSchemaStandalone(node: SchemaNode): JSONSchemaObject {
  const ctx: GeneratorContext = {
    mode: "validation",
    defs: new Map(),
    defsOutput: {},
    by_alias: false,
    visited: new Set(),
  };
  return nodeToSchema(node, ctx);
}

// ---------------------------------------------------------------------------
// Discriminated union
// ---------------------------------------------------------------------------

function discriminatedUnionSchema(
  node: Extract<SchemaNode, { kind: "discriminated_union" }>,
  ctx: GeneratorContext,
): JSONSchemaObject {
  return {
    discriminator: { propertyName: node.discriminator },
    oneOf: node.options.map((o) => nodeToSchema(o, ctx)),
  };
}
