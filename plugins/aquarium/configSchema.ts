/* eslint-disable @typescript-eslint/no-explicit-any -- a JSON Schema / a config is loose JSON */
/**
 * One source of truth for the aquarium's process configs (AGENTS_TO_DO.md
 * 2026-10-16, tech debt 5): each config module (controlConfig.ts,
 * co2Config.ts, dosingConfig.ts, wqConfig.ts) holds its defaults AND its
 * field rules (limits, choices, time format) side by side; `configSchema()`
 * builds the JSON Schema from both - the API plugin registers it with the
 * core (ctx.registerConfigSchema: config edits checked on the server,
 * served at GET /process-kinds/:kind/config-schema), the UI reads a
 * field's limits from the same rules (`ruleOf`).
 *
 * A rule's path: "section.field"; an array's items - "list[]" /
 * "list[].field"; a map's values (an object keyed by anything) - "map{}".
 * The types come from the defaults; a field whose default is null is not
 * typed unless its rule says. Unknown fields pass (older configs, fields a
 * process keeps there itself) - nothing is required (a section is merged
 * over its defaults).
 */

export interface FieldRule {
  min?: number;
  max?: number;
  integer?: boolean;
  enum?: string[];
  time?: boolean; // "HH:MM", 00:00 - 24:00
  nullable?: boolean;
  // a map: an object keyed by anything - its values typed by "path{}"
  map?: boolean;
  // leave untyped (a structure described by its own module)
  any?: boolean;
  description?: string;
}
export type ConfigRules = Record<string, FieldRule>;

const TIME_PATTERN = "^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$";

function nodeFor(value: any, path: string, rules: ConfigRules): any {
  const rule = rules[path] ?? {};
  if (rule.any) return withMeta({}, rule, value);
  let node: any;
  if (rule.map) {
    const sample = value && typeof value === "object" ? Object.values(value)[0] : undefined;
    node = { type: "object", additionalProperties: nodeFor(sample, `${path}{}`, rules) };
  } else if (Array.isArray(value)) {
    node = { type: "array", items: nodeFor(value[0], `${path}[]`, rules) };
  } else if (value !== null && typeof value === "object") {
    node = {
      type: "object",
      properties: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nodeFor(v, path ? `${path}.${k}` : k, rules)])),
    };
  } else if (typeof value === "number") {
    node = { type: rule.integer ? "integer" : "number" };
  } else if (typeof value === "boolean") {
    node = { type: "boolean" };
  } else if (typeof value === "string") {
    node = { type: "string" };
  } else {
    // null / undefined default: typed only by its rule
    node = rule.enum || rule.time ? { type: "string" } : rule.min !== undefined || rule.max !== undefined ? { type: "number" } : {};
  }
  if (rule.min !== undefined) node.minimum = rule.min;
  if (rule.max !== undefined) node.maximum = rule.max;
  if (rule.enum) node.enum = rule.nullable ? [...rule.enum, null] : rule.enum;
  if (rule.time) node.pattern = TIME_PATTERN;
  if (rule.nullable && node.type) node.type = [node.type, "null"];
  return withMeta(node, rule, value);
}

function withMeta(node: any, rule: FieldRule, value: any): any {
  if (rule.description) node.description = rule.description;
  if (value !== undefined && (value === null || typeof value !== "object" || Array.isArray(value))) node.default = value;
  return node;
}

/** The JSON Schema of a config: its `defaults` typed, its `rules` applied. */
export function configSchema(defaults: Record<string, any>, rules: ConfigRules, meta: { title: string; description?: string }): object {
  const root = nodeFor(defaults, "", rules);
  return { $schema: "http://json-schema.org/draft-07/schema#", title: meta.title, ...(meta.description ? { description: meta.description } : {}), ...root };
}

/** A field's rule by its path in the config (["heater", "onBelow"]; array indexes - numbers), for a UI field's limits. */
export function ruleOf(rules: ConfigRules, path: (string | number)[]): FieldRule | undefined {
  const key = (parts: (string | number)[]) => parts.reduce<string>((acc, p) => (typeof p === "number" ? `${acc}[]` : acc ? `${acc}.${p}` : p), "");
  // a map's value: "map{}"
  const parent = key(path.slice(0, -1));
  return rules[key(path)] ?? (rules[parent]?.map ? rules[`${parent}{}`] : undefined);
}
