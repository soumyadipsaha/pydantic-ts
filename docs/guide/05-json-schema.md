# JSON Schema

`pydantic-ts` can generate [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12) from any model or adapter. Schemas are generated at runtime from the same schema nodes used for validation — there is no separate schema definition step.

---

## Basic Usage

Call `.json_schema()` on any `PModelSchema`:

```typescript
import p from 'pydantic-ts';

const UserSchema = p.model({
  id:    p.int().positive(),
  name:  p.string().min_length(1).max_length(100),
  email: p.string().email().describe('Primary contact email'),
  age:   p.int().ge(0).le(150).default(0),
  bio:   p.string().nullable().default(null),
});

console.log(JSON.stringify(UserSchema.json_schema(), null, 2));
```

Output:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "id": {
      "type": "integer",
      "exclusiveMinimum": 0
    },
    "name": {
      "type": "string",
      "minLength": 1,
      "maxLength": 100
    },
    "email": {
      "type": "string",
      "pattern": "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
      "description": "Primary contact email"
    },
    "age": {
      "type": "integer",
      "minimum": 0,
      "maximum": 150,
      "default": 0
    },
    "bio": {
      "anyOf": [
        { "type": "string" },
        { "type": "null" }
      ],
      "default": null
    }
  },
  "required": ["id", "name", "email"]
}
```

Fields with a `.default()` or `.default_factory()` are **not** listed in `required`. Fields without defaults are listed in `required`.

---

## What Gets Generated

| Schema Kind | JSON Schema Output |
|---|---|
| `p.string()` | `{ "type": "string" }` |
| `p.string().min_length(n)` | `{ "type": "string", "minLength": n }` |
| `p.string().max_length(n)` | `{ "type": "string", "maxLength": n }` |
| `p.string().pattern(r)` | `{ "type": "string", "pattern": "<source>" }` |
| `p.int()` | `{ "type": "integer" }` |
| `p.int().gt(n)` | `{ "type": "integer", "exclusiveMinimum": n }` |
| `p.int().ge(n)` | `{ "type": "integer", "minimum": n }` |
| `p.int().lt(n)` | `{ "type": "integer", "exclusiveMaximum": n }` |
| `p.int().le(n)` | `{ "type": "integer", "maximum": n }` |
| `p.int().multiple_of(n)` | `{ "type": "integer", "multipleOf": n }` |
| `p.float()` | `{ "type": "number" }` |
| `p.bool()` | `{ "type": "boolean" }` |
| `p.datetime()` | `{ "type": "string", "format": "date-time" }` |
| `p.any()` | `{}` (no constraints) |
| `p.literal(v)` | `{ "const": v }` |
| `.nullable()` | `{ "anyOf": [<inner>, { "type": "null" }] }` |
| `p.array(items)` | `{ "type": "array", "items": <items> }` |
| `p.dict(k, v)` | `{ "type": "object", "additionalProperties": <v> }` |
| `p.union([...])` | `{ "anyOf": [...] }` |
| `p.discriminated_union(disc, [...])` | `{ "discriminator": { "propertyName": disc }, "oneOf": [...] }` |
| `.describe(text)` | adds `"description"` to the field |
| `.examples(...)` | adds `"examples"` array to the field |
| `.default(v)` | adds `"default"` to the field |

---

## Nested Models with `$defs` and `$ref`

When a model is nested inside another model (or used more than once), it is extracted into `$defs` and referenced with `$ref` to avoid duplication and support recursive schemas.

```typescript
const AddressSchema = p.model({
  street: p.string(),
  city:   p.string(),
  zip:    p.string(),
});

const PersonSchema = p.model({
  name:           p.string(),
  homeAddress:    AddressSchema,
  billingAddress: AddressSchema,
});

console.log(JSON.stringify(PersonSchema.json_schema(), null, 2));
```

Output:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "name": { "type": "string" },
    "homeAddress":    { "$ref": "#/$defs/Model1" },
    "billingAddress": { "$ref": "#/$defs/Model1" }
  },
  "required": ["name", "homeAddress", "billingAddress"],
  "$defs": {
    "Model1": {
      "type": "object",
      "properties": {
        "street": { "type": "string" },
        "city":   { "type": "string" },
        "zip":    { "type": "string" }
      },
      "required": ["street", "city", "zip"]
    }
  }
}
```

The `$defs` key name is auto-generated (`Model0`, `Model1`, …) unless a `title` is set on the model node. Currently `title` is supported on the internal `ModelSchemaNode.title` field.

---

## Discriminated Unions in Schema

Discriminated unions emit a `discriminator` object alongside `oneOf`, compatible with OpenAPI 3.1+:

```typescript
const CatSchema = p.model({ type: p.literal('cat'), indoor: p.bool() });
const DogSchema = p.model({ type: p.literal('dog'), breed: p.string() });

const PetSchema = p.model({
  pet: p.discriminated_union('type', [CatSchema, DogSchema]),
});

console.log(JSON.stringify(PetSchema.json_schema(), null, 2));
```

Output:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "properties": {
    "pet": {
      "discriminator": { "propertyName": "type" },
      "oneOf": [
        {
          "type": "object",
          "properties": {
            "type":   { "const": "cat" },
            "indoor": { "type": "boolean" }
          },
          "required": ["type", "indoor"]
        },
        {
          "type": "object",
          "properties": {
            "type":  { "const": "dog" },
            "breed": { "type": "string" }
          },
          "required": ["type", "breed"]
        }
      ]
    }
  },
  "required": ["pet"]
}
```

---

## Validation vs Serialization Mode

`.json_schema()` accepts an optional `mode` argument:

```typescript
UserSchema.json_schema('validation');    // default
UserSchema.json_schema('serialization');
```

The mode is passed through the generator context. In the current implementation the two modes produce identical output — the distinction is reserved for future use when serializers may transform types (e.g., a `Date` field serialized as a string should describe `string` in serialization mode but `string | Date | number` in validation mode).

---

## TypeAdapter JSON Schema

`p.adapter()` wraps non-model schemas and also exposes `.json_schema()`:

```typescript
const TagsAdapter = p.adapter(p.array(p.string().nonempty()).nonempty());

TagsAdapter.json_schema();
// {
//   "$schema": "https://json-schema.org/draft/2020-12/schema",
//   "type": "array",
//   "items": { "type": "string", "minLength": 1 }
// }
```

Note that `.nonempty()` on an array adds a runtime validator, not a JSON Schema `minItems` constraint. The JSON Schema will correctly describe the item type but will not emit `"minItems": 1` unless a future version maps the nonempty validator to a schema property.

---

## Integration with OpenAPI

The generated JSON Schema is compatible with OpenAPI 3.1 (which uses JSON Schema 2020-12 as its schema dialect). You can embed `.json_schema()` output directly as component schemas:

```typescript
const openApiSpec = {
  openapi: '3.1.0',
  info: { title: 'My API', version: '1.0.0' },
  components: {
    schemas: {
      User:        UserSchema.json_schema(),
      CreateUser:  CreateUserSchema.json_schema(),
      UpdateUser:  UpdateUserSchema.json_schema(),
    },
  },
  paths: { ... },
};
```
