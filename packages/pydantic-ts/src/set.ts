import { type BaseSchema, PSetSchema } from "./core/types.js";

export function set<T>(items: BaseSchema<T>): PSetSchema<T> {
  return new PSetSchema<T>(items);
}
