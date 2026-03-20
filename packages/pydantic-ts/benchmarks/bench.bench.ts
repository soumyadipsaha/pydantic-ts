import { bench, describe } from "vitest";
import p from "../src/index.js";

// ── Schemas ────────────────────────────────────────────────────────────────

const StringSchema = p.adapter(p.string());
const IntSchema = p.adapter(p.int());

const SimpleModel = p.model({
  name: p.string(),
  age: p.int(),
  email: p.string().email(),
});

const NestedModel = p.model({
  user: SimpleModel,
  tags: p.array(p.string()),
  meta: p.dict(p.string(), p.any()),
});

const UnionSchema = p.adapter(p.union([p.string(), p.int(), p.bool()]));

const ArraySchema = p.adapter(p.array(p.int()));

// ── Data ───────────────────────────────────────────────────────────────────

const simpleData = { name: "Alice", age: 30, email: "alice@example.com" };
const nestedData = {
  user: { name: "Alice", age: 30, email: "alice@example.com" },
  tags: ["admin", "user", "moderator"],
  meta: { role: "admin", active: true },
};
const bigArray = Array.from({ length: 1000 }, (_, i) => i);

// ── Benchmarks ─────────────────────────────────────────────────────────────

describe("primitive validation", () => {
  bench("string parse", () => {
    StringSchema.parse("hello world");
  });

  bench("int parse", () => {
    IntSchema.parse(42);
  });

  bench("union parse (string)", () => {
    UnionSchema.parse("hello");
  });

  bench("union parse (int)", () => {
    UnionSchema.parse(42);
  });
});

describe("model validation", () => {
  bench("simple model parse", () => {
    SimpleModel.parse(simpleData);
  });

  bench("simple model parse + dump", () => {
    SimpleModel.parse(simpleData).dump();
  });

  bench("nested model parse", () => {
    NestedModel.parse(nestedData);
  });

  bench("nested model parse + dump", () => {
    NestedModel.parse(nestedData).dump();
  });
});

describe("collection validation", () => {
  bench("array of 1000 ints", () => {
    ArraySchema.parse(bigArray);
  });

  bench("array of 10 strings", () => {
    p.adapter(p.array(p.string())).parse(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"]);
  });
});

describe("safe_parse", () => {
  bench("safe_parse success", () => {
    SimpleModel.safe_parse(simpleData);
  });

  bench("safe_parse failure", () => {
    SimpleModel.safe_parse({ name: 123, age: "old", email: "bad" });
  });
});

describe("JSON Schema generation", () => {
  bench("generateJsonSchema (simple model)", () => {
    SimpleModel.json_schema();
  });

  bench("generateJsonSchema (nested model)", () => {
    NestedModel.json_schema();
  });
});

describe("dump options", () => {
  bench("dump with exclude_none", () => {
    SimpleModel.parse(simpleData).dump({ exclude_none: true });
  });

  bench("dump_json", () => {
    SimpleModel.parse(simpleData).dump_json();
  });
});
