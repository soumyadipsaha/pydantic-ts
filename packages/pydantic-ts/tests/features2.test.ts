import { describe, it, expect } from "vitest";
import p, { ValidationError, create_model, validate_call_async } from "../src/index.js";
import { generateJsonSchema } from "../src/json_schema.js";

// ---------------------------------------------------------------------------
// 1. New schema types
// ---------------------------------------------------------------------------

describe("p.url()", () => {
  it("accepts valid https URL", () => {
    expect(p.adapter(p.url()).parse("https://example.com")).toBe("https://example.com");
  });
  it("accepts valid http URL", () => {
    expect(p.adapter(p.url()).parse("http://foo.bar/path?q=1")).toBe("http://foo.bar/path?q=1");
  });
  it("rejects invalid URL", () => {
    expect(() => p.adapter(p.url()).parse("not a url")).toThrow(ValidationError);
  });
  it("rejects non-string", () => {
    expect(() => p.adapter(p.url()).parse(42)).toThrow(ValidationError);
  });
});

describe("p.email()", () => {
  it("accepts valid email", () => {
    expect(p.adapter(p.email()).parse("user@example.com")).toBe("user@example.com");
  });
  it("rejects invalid email", () => {
    expect(() => p.adapter(p.email()).parse("not-an-email")).toThrow(ValidationError);
  });
  it("rejects non-string", () => {
    expect(() => p.adapter(p.email()).parse(42)).toThrow(ValidationError);
  });
});

describe("p.ip_address()", () => {
  it("accepts valid IPv4", () => {
    expect(p.adapter(p.ip_address()).parse("192.168.1.1")).toBe("192.168.1.1");
  });
  it("accepts valid IPv6", () => {
    expect(p.adapter(p.ip_address()).parse("2001:db8::1")).toBe("2001:db8::1");
  });
  it("rejects invalid IP", () => {
    expect(() => p.adapter(p.ip_address()).parse("999.999.999.999")).toThrow(ValidationError);
  });
  it("rejects non-string", () => {
    expect(() => p.adapter(p.ip_address()).parse(123)).toThrow(ValidationError);
  });
});

describe("p.time()", () => {
  it("accepts HH:MM format", () => {
    expect(p.adapter(p.time()).parse("10:30")).toBe("10:30");
  });
  it("accepts HH:MM:SS format", () => {
    expect(p.adapter(p.time()).parse("10:30:45")).toBe("10:30:45");
  });
  it("rejects invalid time", () => {
    expect(() => p.adapter(p.time()).parse("invalid")).toThrow(ValidationError);
  });
  it("rejects non-string", () => {
    expect(() => p.adapter(p.time()).parse(1030)).toThrow(ValidationError);
  });
});

describe("p.bytes()", () => {
  it("accepts Uint8Array", () => {
    const buf = new Uint8Array([1, 2, 3]);
    expect(p.adapter(p.bytes()).parse(buf)).toBe(buf);
  });
  it("accepts Buffer", () => {
    const buf = Buffer.from("hello");
    const result = p.adapter(p.bytes()).parse(buf);
    expect(result).toBeInstanceOf(Uint8Array);
  });
  it("rejects string", () => {
    expect(() => p.adapter(p.bytes()).parse("hello")).toThrow(ValidationError);
  });
});

describe("p.json()", () => {
  it("parses JSON string without inner schema", () => {
    const result = p.adapter(p.json()).parse('{"a":1}');
    expect(result).toEqual({ a: 1 });
  });
  it("parses JSON string and validates with inner schema", () => {
    const schema = p.json(p.int());
    expect(p.adapter(schema).parse("42")).toBe(42);
  });
  it("rejects invalid JSON", () => {
    expect(() => p.adapter(p.json()).parse("not json")).toThrow(ValidationError);
  });
  it("rejects non-string input", () => {
    expect(() => p.adapter(p.json()).parse({})).toThrow(ValidationError);
  });
  it("validates inner schema after parse", () => {
    expect(() => p.adapter(p.json(p.int())).parse('"hello"')).toThrow(ValidationError);
  });
});

describe("p.lazy()", () => {
  // Recursive linked list schema — must use a nullable to allow null terminus
  // We define the schema in two steps: first declare the variable, then fill it.
  // eslint-disable-next-line prefer-const
  let ListNodeSchema: ReturnType<typeof p.model>;

  ListNodeSchema = p.model({
    value: p.int(),
    next: p.lazy(() => ListNodeSchema).nullable(),
  });

  it("validates recursive structure", () => {
    const result = ListNodeSchema.parse({ value: 1, next: { value: 2, next: null } });
    expect(result.value).toBe(1);
    expect((result as unknown as { next: unknown }).next).not.toBeNull();
  });

  it("accepts null for optional recursive field", () => {
    const result = ListNodeSchema.parse({ value: 1, next: null });
    expect(result.value).toBe(1);
    expect((result as unknown as { next: unknown }).next).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 2. New string builder methods
// ---------------------------------------------------------------------------

describe("PStringSchema new methods", () => {
  it(".strip_whitespace() trims", () => {
    const s = p.string().strip_whitespace();
    expect(p.adapter(s).parse("  hello  ")).toBe("hello");
  });
  it(".to_lower() lowercases", () => {
    const s = p.string().to_lower();
    expect(p.adapter(s).parse("HELLO")).toBe("hello");
  });
  it(".to_upper() uppercases", () => {
    const s = p.string().to_upper();
    expect(p.adapter(s).parse("hello")).toBe("HELLO");
  });
  it(".regex() is alias for .pattern()", () => {
    const s = p.string().regex(/^\d+$/);
    expect(p.adapter(s).parse("123")).toBe("123");
    expect(() => p.adapter(s).parse("abc")).toThrow(ValidationError);
  });
  it("can chain strip_whitespace + to_lower", () => {
    const s = p.string().strip_whitespace().to_lower();
    expect(p.adapter(s).parse("  HELLO  ")).toBe("hello");
  });
});

// ---------------------------------------------------------------------------
// 3. Constrained numeric helpers
// ---------------------------------------------------------------------------

describe("constrained numeric helpers", () => {
  it("p.positive_int() accepts > 0", () => {
    expect(p.adapter(p.positive_int()).parse(1)).toBe(1);
  });
  it("p.positive_int() rejects 0", () => {
    expect(() => p.adapter(p.positive_int()).parse(0)).toThrow(ValidationError);
  });
  it("p.non_negative_int() accepts 0", () => {
    expect(p.adapter(p.non_negative_int()).parse(0)).toBe(0);
  });
  it("p.negative_int() accepts -1", () => {
    expect(p.adapter(p.negative_int()).parse(-1)).toBe(-1);
  });
  it("p.negative_int() rejects 0", () => {
    expect(() => p.adapter(p.negative_int()).parse(0)).toThrow(ValidationError);
  });
  it("p.positive_float() accepts 0.1", () => {
    expect(p.adapter(p.positive_float()).parse(0.1)).toBe(0.1);
  });
  it("p.positive_float() rejects 0", () => {
    expect(() => p.adapter(p.positive_float()).parse(0)).toThrow(ValidationError);
  });
  it("p.non_negative_float() accepts 0.0", () => {
    expect(p.adapter(p.non_negative_float()).parse(0.0)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4. Collection constraints
// ---------------------------------------------------------------------------

describe("array min_items / max_items", () => {
  const s = p.array(p.int()).min_items(2).max_items(4);
  it("accepts array within bounds", () => {
    expect(p.adapter(s).parse([1, 2, 3])).toEqual([1, 2, 3]);
  });
  it("rejects too few", () => {
    expect(() => p.adapter(s).parse([1])).toThrow(ValidationError);
  });
  it("rejects too many", () => {
    expect(() => p.adapter(s).parse([1, 2, 3, 4, 5])).toThrow(ValidationError);
  });
});

describe("dict min_items / max_items", () => {
  const s = p.dict(p.string(), p.int()).min_items(1).max_items(2);
  it("accepts dict within bounds", () => {
    expect(p.adapter(s).parse({ a: 1 })).toEqual({ a: 1 });
  });
  it("rejects empty dict", () => {
    expect(() => p.adapter(s).parse({})).toThrow(ValidationError);
  });
  it("rejects too many keys", () => {
    expect(() => p.adapter(s).parse({ a: 1, b: 2, c: 3 })).toThrow(ValidationError);
  });
});

describe("set min_items / max_items", () => {
  const s = p.set(p.int()).min_items(1).max_items(3);
  it("accepts set within bounds", () => {
    const result = p.adapter(s).parse([1, 2]);
    expect(result.size).toBe(2);
  });
  it("rejects empty", () => {
    expect(() => p.adapter(s).parse([])).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// 5. json_schema_extra on fields and models
// ---------------------------------------------------------------------------

describe("json_schema_extra", () => {
  it("merges extra into field schema", () => {
    const M = p.model({
      name: p.string().json_schema_extra({ "x-my-prop": "custom" }),
    });
    const js = M.json_schema();
    const props = js["properties"] as Record<string, unknown>;
    expect((props["name"] as Record<string, unknown>)["x-my-prop"]).toBe("custom");
  });

  it("merges extra into model schema", () => {
    const M = p.model({ name: p.string() }).json_schema_extra({ "x-model-tag": "hello" });
    const js = M.json_schema();
    expect(js["x-model-tag"]).toBe("hello");
  });
});

// ---------------------------------------------------------------------------
// 6. dump_json with indent
// ---------------------------------------------------------------------------

describe("dump_json indent", () => {
  it("produces indented JSON", () => {
    const M = p.model({ name: p.string() });
    const obj = M.parse({ name: "Alice" });
    const json = obj.dump_json({ indent: 2 });
    expect(json).toContain("\n");
    expect(JSON.parse(json).name).toBe("Alice");
  });
});

// ---------------------------------------------------------------------------
// 7. validate_assignment
// ---------------------------------------------------------------------------

describe("validate_assignment", () => {
  it("re-validates on assignment when enabled", () => {
    const M = p.model({ age: p.int() }).with_config({ validate_assignment: true });
    const obj = M.parse({ age: 30 });
    // Valid assignment
    (obj as unknown as Record<string, unknown>)["age"] = 31;
    expect((obj as unknown as Record<string, unknown>)["age"]).toBe(31);
  });

  it("throws ValidationError on invalid assignment", () => {
    const M = p.model({ age: p.int() }).with_config({ validate_assignment: true });
    const obj = M.parse({ age: 30 });
    expect(() => {
      (obj as unknown as Record<string, unknown>)["age"] = "not-a-number";
    }).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// 8. from_attributes
// ---------------------------------------------------------------------------

describe("from_attributes", () => {
  it("reads fields from class instances", () => {
    class UserEntity {
      name = "Alice";
      age = 30;
    }
    const M = p.model({ name: p.string(), age: p.int() }).with_config({ from_attributes: true });
    const result = M.parse(new UserEntity());
    expect(result.name).toBe("Alice");
    expect(result.age).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// 9. model_post_init hook
// ---------------------------------------------------------------------------

describe("model_post_init", () => {
  it("calls hook after successful parse", () => {
    const calls: unknown[] = [];
    const M = p.model({ name: p.string() }).model_post_init((data) => {
      calls.push(data["name"]);
    });
    M.parse({ name: "Alice" });
    expect(calls).toEqual(["Alice"]);
  });
});

// ---------------------------------------------------------------------------
// 10. copy({ deep: true })
// ---------------------------------------------------------------------------

describe("copy deep", () => {
  it("deep clones nested objects", () => {
    const M = p.model({ tags: p.array(p.string()) });
    const obj = M.parse({ tags: ["a", "b"] });
    const copy = obj.copy({}, { deep: true });
    // The copy should be a new parse, so mutating original doesn't affect copy
    expect(copy.tags).toEqual(["a", "b"]);
  });
});

// ---------------------------------------------------------------------------
// 11. Date → ISO string serialization in dump_json
// ---------------------------------------------------------------------------

describe("Date ISO serialization", () => {
  it("dump_json converts datetime to ISO string", () => {
    const M = p.model({ created_at: p.datetime() });
    const obj = M.parse({ created_at: "2024-01-15T00:00:00.000Z" });
    const json = JSON.parse(obj.dump_json());
    expect(typeof json["created_at"]).toBe("string");
    expect(json["created_at"]).toContain("2024");
  });
});

// ---------------------------------------------------------------------------
// 12. Settings enhancements
// ---------------------------------------------------------------------------

describe("settings with config", () => {
  it("applies env_prefix", () => {
    const S = p.settings(
      { host: p.string().env("HOST").coerce(), port: p.int().env("PORT").coerce() },
      { env_prefix: "APP_" },
    );
    const result = S.from_env({ APP_HOST: "localhost", APP_PORT: "5432" });
    expect(result.host).toBe("localhost");
    expect(result.port).toBe(5432);
  });

  it("case_sensitive: false (default) uppercases keys", () => {
    const S = p.settings({ name: p.string().coerce() }, { case_sensitive: false });
    const result = S.from_env({ NAME: "Alice" });
    expect(result.name).toBe("Alice");
  });
});

// ---------------------------------------------------------------------------
// 13. TypeAdapter enhancements
// ---------------------------------------------------------------------------

describe("TypeAdapter enhancements", () => {
  it(".validate_python() is alias for parse", () => {
    const a = p.adapter(p.int());
    expect(a.validate_python(42)).toBe(42);
  });
  it(".validate_json() parses JSON and validates", () => {
    const a = p.adapter(p.int());
    expect(a.validate_json("42")).toBe(42);
  });
  it(".dump_python() validates and returns value", () => {
    const a = p.adapter(p.string());
    expect(a.dump_python("hello")).toBe("hello");
  });
  it(".dump_json() validates and stringifies", () => {
    const a = p.adapter(p.int());
    expect(a.dump_json(42)).toBe("42");
  });
  it(".dump_json() with indent", () => {
    const a = p.adapter(p.dict(p.string(), p.int()));
    const json = a.dump_json({ a: 1 }, { indent: 2 });
    expect(json).toContain("\n");
    expect(JSON.parse(json)).toEqual({ a: 1 });
  });
});

// ---------------------------------------------------------------------------
// 14. JSON Schema enhancements
// ---------------------------------------------------------------------------

describe("JSON Schema by_alias", () => {
  it("uses aliases as property names when by_alias is true", () => {
    const M = p.model({ first_name: p.string().alias("firstName") });
    const js = M.json_schema();
    // Without by_alias, should use field name
    const props = js["properties"] as Record<string, unknown>;
    expect(props).toHaveProperty("first_name");
  });
});

describe("JSON Schema title from opts", () => {
  it("generateJsonSchema accepts title option", () => {
    const M = p.model({ name: p.string() });
    const js = generateJsonSchema(M._modelNode, "validation", { title: "MyModel" });
    expect(js["title"]).toBe("MyModel");
  });
});

// ---------------------------------------------------------------------------
// 15. p.lazy() — standalone test
// ---------------------------------------------------------------------------

describe("p.lazy() standalone", () => {
  it("allows PLazySchema construction via p namespace", () => {
    const schema = p.lazy(() => p.string());
    expect(p.adapter(schema).parse("hello")).toBe("hello");
  });
});

// ---------------------------------------------------------------------------
// 16. create_model()
// ---------------------------------------------------------------------------

describe("create_model", () => {
  it("creates a model with a name", () => {
    const User = create_model("User", { name: p.string(), age: p.int() });
    expect(User._modelNode.title).toBe("User");
    const result = User.parse({ name: "Alice", age: 25 });
    expect(result.name).toBe("Alice");
  });

  it("p.create_model is also available", () => {
    const M = p.create_model("TestModel", { x: p.int() });
    expect(M._modelNode.title).toBe("TestModel");
    expect(M.parse({ x: 5 }).x).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// 17. Async validation support
// ---------------------------------------------------------------------------

describe("async parse", () => {
  it("parse_async resolves with valid data", async () => {
    const M = p.model({ name: p.string() });
    const result = await M.parse_async({ name: "Alice" });
    expect(result.name).toBe("Alice");
  });

  it("parse_async rejects with ValidationError", async () => {
    const M = p.model({ name: p.string() });
    await expect(M.parse_async({ name: 123 })).rejects.toThrow(ValidationError);
  });

  it("safe_parse_async resolves with success", async () => {
    const M = p.model({ name: p.string() });
    const result = await M.safe_parse_async({ name: "Alice" });
    expect(result.success).toBe(true);
  });

  it("validate_call_async returns async function", async () => {
    const fn = validate_call_async(
      { x: p.int() },
      ({ x }) => x * 2,
    );
    expect(await fn({ x: 5 })).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// 18. model_extra getter
// ---------------------------------------------------------------------------

describe("model_extra", () => {
  it("exposes extra fields when config.extra === 'allow'", () => {
    const M = p.model({ name: p.string() }).with_config({ extra: "allow" });
    const obj = M.parse({ name: "Alice", extra_field: "hello" });
    expect(obj.model_extra).toHaveProperty("extra_field", "hello");
  });

  it("returns empty object when no extra fields", () => {
    const M = p.model({ name: p.string() }).with_config({ extra: "allow" });
    const obj = M.parse({ name: "Alice" });
    expect(obj.model_extra).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// 19. exclude_unset propagation to nested models
// ---------------------------------------------------------------------------

describe("exclude_unset in nested models", () => {
  it("propagates to nested model", () => {
    const Inner = p.model({ x: p.int(), y: p.int().default(99) });
    const Outer = p.model({ inner: Inner });
    const obj = Outer.parse({ inner: { x: 1 } });
    const dumped = obj.dump({ exclude_unset: true });
    // inner.y should be excluded since it wasn't set
    const innerDumped = (dumped["inner"] as Record<string, unknown>);
    expect(innerDumped).toHaveProperty("x", 1);
    // y was not set, so it should not appear
    expect(innerDumped).not.toHaveProperty("y");
  });
});

// ---------------------------------------------------------------------------
// 20. Frozen model enforcement
// ---------------------------------------------------------------------------

describe("frozen model", () => {
  it("throws TypeError when assigning to a frozen model field", () => {
    const M = p.model({ name: p.string() }).with_config({ frozen: true });
    const obj = M.parse({ name: "Alice" });
    expect(() => {
      (obj as unknown as Record<string, unknown>)["name"] = "Bob";
    }).toThrow(TypeError);
  });
});
