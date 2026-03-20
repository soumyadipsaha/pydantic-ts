import { describe, it, expectTypeOf } from "vitest";
import p from "../src/index.js";
import type { ParsedModel } from "../src/index.js";

// ---------------------------------------------------------------------------
// 1. Primitive inference
// ---------------------------------------------------------------------------

describe("type inference — primitives", () => {
  it("p.string() infers string", () => {
    const schema = p.string();
    expectTypeOf(schema._output).toEqualTypeOf<string>();
  });

  it("p.int() infers number", () => {
    const schema = p.int();
    expectTypeOf(schema._output).toEqualTypeOf<number>();
  });

  it("p.float() infers number", () => {
    const schema = p.float();
    expectTypeOf(schema._output).toEqualTypeOf<number>();
  });

  it("p.bool() infers boolean", () => {
    const schema = p.bool();
    expectTypeOf(schema._output).toEqualTypeOf<boolean>();
  });

  it("p.datetime() infers Date", () => {
    const schema = p.datetime();
    expectTypeOf(schema._output).toEqualTypeOf<Date>();
  });

  it("p.any() infers unknown", () => {
    const schema = p.any();
    expectTypeOf(schema._output).toEqualTypeOf<unknown>();
  });
});

// ---------------------------------------------------------------------------
// 2. Nullable
// ---------------------------------------------------------------------------

describe("type inference — nullable", () => {
  it("nullable string infers string | null", () => {
    const schema = p.string().nullable();
    expectTypeOf(schema._output).toEqualTypeOf<string | null>();
  });

  it("nullable with default infers string | null", () => {
    const schema = p.string().nullable().default(null);
    expectTypeOf(schema._output).toEqualTypeOf<string | null>();
  });

  it("nullable int infers number | null", () => {
    const schema = p.int().nullable();
    expectTypeOf(schema._output).toEqualTypeOf<number | null>();
  });

  it("nullable bool infers boolean | null", () => {
    const schema = p.bool().nullable();
    expectTypeOf(schema._output).toEqualTypeOf<boolean | null>();
  });
});

// ---------------------------------------------------------------------------
// 3. Model inference
// Note: PModelSchema<T>._output is ParsedModel<T>, not T.
// ---------------------------------------------------------------------------

describe("type inference — model", () => {
  const User = p.model({
    name: p.string(),
    age: p.int(),
    email: p.string().email(),
    bio: p.string().nullable().default(null),
  });

  it("model _output is ParsedModel", () => {
    expectTypeOf(User._output).toMatchTypeOf<ParsedModel<{
      name: string;
      age: number;
      email: string;
      bio: string | null;
    }>>();
  });

  it("parse() returns ParsedModel", () => {
    const u = User.parse({ name: "Alice", age: 30, email: "alice@example.com" });
    expectTypeOf(u).toMatchTypeOf<ParsedModel<{
      name: string;
      age: number;
      email: string;
      bio: string | null;
    }>>();
  });

  it("dump() returns Record<string, unknown>", () => {
    const u = User.parse({ name: "Alice", age: 30, email: "alice@example.com" });
    expectTypeOf(u.dump()).toEqualTypeOf<Record<string, unknown>>();
  });
});

// ---------------------------------------------------------------------------
// 4. Array
// ---------------------------------------------------------------------------

describe("type inference — array", () => {
  it("array of string infers string[]", () => {
    const schema = p.array(p.string());
    expectTypeOf(schema._output).toEqualTypeOf<string[]>();
  });

  it("array of int infers number[]", () => {
    const schema = p.array(p.int());
    expectTypeOf(schema._output).toEqualTypeOf<number[]>();
  });

  it("array of bool infers boolean[]", () => {
    const schema = p.array(p.bool());
    expectTypeOf(schema._output).toEqualTypeOf<boolean[]>();
  });

  it("array of model — _output is ParsedModel[]", () => {
    const Item = p.model({ id: p.int() });
    const schema = p.array(Item);
    expectTypeOf(schema._output).toMatchTypeOf<Array<ParsedModel<{ id: number }>>>();
  });
});

// ---------------------------------------------------------------------------
// 5. Dict
// ---------------------------------------------------------------------------

describe("type inference — dict", () => {
  it("dict of string→int infers Record<string, number>", () => {
    const schema = p.dict(p.string(), p.int());
    expectTypeOf(schema._output).toEqualTypeOf<Record<string, number>>();
  });

  it("dict of string→string infers Record<string, string>", () => {
    const schema = p.dict(p.string(), p.string());
    expectTypeOf(schema._output).toEqualTypeOf<Record<string, string>>();
  });
});

// ---------------------------------------------------------------------------
// 6. Union
// ---------------------------------------------------------------------------

describe("type inference — union", () => {
  it("union of string|int infers string | number", () => {
    const schema = p.union([p.string(), p.int()]);
    expectTypeOf(schema._output).toEqualTypeOf<string | number>();
  });

  it("union of string|bool infers string | boolean", () => {
    const schema = p.union([p.string(), p.bool()]);
    expectTypeOf(schema._output).toEqualTypeOf<string | boolean>();
  });

  it("union of string|int|bool infers string | number | boolean", () => {
    const schema = p.union([p.string(), p.int(), p.bool()]);
    expectTypeOf(schema._output).toEqualTypeOf<string | number | boolean>();
  });
});

// ---------------------------------------------------------------------------
// 7. Literal
// ---------------------------------------------------------------------------

describe("type inference — literal", () => {
  it("literal string infers exact value type", () => {
    const schema = p.literal("hello");
    expectTypeOf(schema._output).toEqualTypeOf<"hello">();
  });

  it("literal number infers exact number type", () => {
    const schema = p.literal(42);
    expectTypeOf(schema._output).toEqualTypeOf<42>();
  });

  it("literal boolean infers exact boolean type", () => {
    const schema = p.literal(true);
    expectTypeOf(schema._output).toEqualTypeOf<true>();
  });
});

// ---------------------------------------------------------------------------
// 8. Enum
// ---------------------------------------------------------------------------

describe("type inference — enum", () => {
  it("enum infers union of string values", () => {
    const schema = p.enum(["a", "b", "c"] as const);
    expectTypeOf(schema._output).toEqualTypeOf<"a" | "b" | "c">();
  });

  it("enum of numbers infers union of numbers", () => {
    const schema = p.enum([1, 2, 3] as const);
    expectTypeOf(schema._output).toEqualTypeOf<1 | 2 | 3>();
  });
});

// ---------------------------------------------------------------------------
// 9. Set
// ---------------------------------------------------------------------------

describe("type inference — set", () => {
  it("set of string infers Set<string>", () => {
    const schema = p.set(p.string());
    expectTypeOf(schema._output).toEqualTypeOf<Set<string>>();
  });

  it("set of int infers Set<number>", () => {
    const schema = p.set(p.int());
    expectTypeOf(schema._output).toEqualTypeOf<Set<number>>();
  });
});

// ---------------------------------------------------------------------------
// 10. Nested model
// ---------------------------------------------------------------------------

describe("type inference — nested model", () => {
  const Address = p.model({ city: p.string(), zip: p.string() });
  const Person = p.model({ name: p.string(), address: Address });

  it("nested model parse returns ParsedModel", () => {
    const person = Person.parse({
      name: "Alice",
      address: { city: "New York", zip: "10001" },
    });
    expectTypeOf(person.dump()).toEqualTypeOf<Record<string, unknown>>();
  });

  it("Address _output is ParsedModel of correct shape", () => {
    expectTypeOf(Address._output).toMatchTypeOf<ParsedModel<{ city: string; zip: string }>>();
  });
});

// ---------------------------------------------------------------------------
// 11. ParsedModel methods typing
// ---------------------------------------------------------------------------

describe("ParsedModel methods typing", () => {
  const User = p.model({ name: p.string(), age: p.int() });

  it("dump returns Record<string, unknown>", () => {
    const u = User.parse({ name: "Alice", age: 30 });
    expectTypeOf(u.dump()).toEqualTypeOf<Record<string, unknown>>();
  });

  it("dump_json returns string", () => {
    const u = User.parse({ name: "Alice", age: 30 });
    expectTypeOf(u.dump_json()).toEqualTypeOf<string>();
  });

  it("fields_set is Set<string>", () => {
    const u = User.parse({ name: "Alice", age: 30 });
    expectTypeOf(u.fields_set).toEqualTypeOf<Set<string>>();
  });

  it("copy returns ParsedModel", () => {
    const u = User.parse({ name: "Alice", age: 30 });
    expectTypeOf(u.copy({})).toMatchTypeOf<ParsedModel<{ name: string; age: number }>>();
  });
});

// ---------------------------------------------------------------------------
// 12. safe_parse result
// ---------------------------------------------------------------------------

describe("safe_parse result typing", () => {
  const User = p.model({ name: p.string() });

  it("safe_parse success: data is ParsedModel", () => {
    const result = User.safe_parse({ name: "Alice" });
    if (result.success) {
      expectTypeOf(result.data.dump()).toEqualTypeOf<Record<string, unknown>>();
    }
  });

  it("safe_parse failure: success is false", () => {
    const result = User.safe_parse({ name: 123 });
    if (!result.success) {
      expectTypeOf(result.success).toEqualTypeOf<false>();
    }
  });
});

// ---------------------------------------------------------------------------
// 13. Discriminated union
// ---------------------------------------------------------------------------

describe("type inference — discriminated union", () => {
  const Cat = p.model({ kind: p.literal("cat"), meows: p.bool() });
  const Dog = p.model({ kind: p.literal("dog"), barks: p.bool() });
  const Pet = p.discriminated_union("kind", [Cat, Dog]);

  it("discriminated union _output is a union of model ParsedModels", () => {
    expectTypeOf(Pet._output).toMatchTypeOf<
      | ParsedModel<{ kind: "cat"; meows: boolean }>
      | ParsedModel<{ kind: "dog"; barks: boolean }>
    >();
  });
});

// ---------------------------------------------------------------------------
// 14. New types
// ---------------------------------------------------------------------------

describe("type inference — new types", () => {
  it("p.url() infers string", () => {
    const s = p.url();
    expectTypeOf(s._output).toEqualTypeOf<string>();
  });

  it("p.email() infers string", () => {
    const s = p.email();
    expectTypeOf(s._output).toEqualTypeOf<string>();
  });

  it("p.bytes() infers Uint8Array", () => {
    const s = p.bytes();
    expectTypeOf(s._output).toEqualTypeOf<Uint8Array>();
  });

  it("p.lazy() preserves the inner schema type", () => {
    const schema = p.lazy(() => p.string());
    expectTypeOf(schema._output).toEqualTypeOf<string>();
  });

  it("p.date() infers Date", () => {
    const s = p.date();
    expectTypeOf(s._output).toEqualTypeOf<Date>();
  });

  it("p.uuid() infers string", () => {
    const s = p.uuid();
    expectTypeOf(s._output).toEqualTypeOf<string>();
  });

  it("p.ip_address() infers string", () => {
    const s = p.ip_address();
    expectTypeOf(s._output).toEqualTypeOf<string>();
  });

  it("p.time() infers string", () => {
    const s = p.time();
    expectTypeOf(s._output).toEqualTypeOf<string>();
  });
});

// ---------------------------------------------------------------------------
// 15. Constrained numeric helpers
// ---------------------------------------------------------------------------

describe("type inference — constrained numeric helpers", () => {
  it("p.positive_int() infers number", () => {
    const s = p.positive_int();
    expectTypeOf(s._output).toEqualTypeOf<number>();
  });

  it("p.non_negative_int() infers number", () => {
    const s = p.non_negative_int();
    expectTypeOf(s._output).toEqualTypeOf<number>();
  });

  it("p.negative_int() infers number", () => {
    const s = p.negative_int();
    expectTypeOf(s._output).toEqualTypeOf<number>();
  });

  it("p.positive_float() infers number", () => {
    const s = p.positive_float();
    expectTypeOf(s._output).toEqualTypeOf<number>();
  });

  it("p.non_negative_float() infers number", () => {
    const s = p.non_negative_float();
    expectTypeOf(s._output).toEqualTypeOf<number>();
  });
});
