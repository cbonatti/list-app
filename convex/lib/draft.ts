import { v } from "convex/values";
import { Id } from "../_generated/dataModel";

export const draftItemValidator = v.object({
  raw: v.string(),
  name: v.string(),
  quantity: v.optional(v.number()),
  unit: v.optional(v.string()),
  categoryId: v.optional(v.id("categories")),
  confidence: v.optional(v.number()),
  resolvedBy: v.union(v.literal("llm"), v.literal("fallback")),
});

export type DraftItem = {
  raw: string;
  name: string;
  quantity?: number;
  unit?: string;
  categoryId?: Id<"categories">;
  confidence?: number;
  resolvedBy: "llm" | "fallback";
};

const UNIT_ALIASES: Record<string, string> = {
  un: "un",
  unidade: "un",
  unidades: "un",
  kg: "kg",
  kilo: "kg",
  kilos: "kg",
  quilo: "kg",
  quilos: "kg",
  g: "g",
  gr: "g",
  grama: "g",
  gramas: "g",
  l: "L",
  lt: "L",
  litro: "L",
  litros: "L",
  ml: "ml",
  mililitro: "ml",
  mililitros: "ml",
  bandeja: "bandeja",
  bandejas: "bandeja",
  duzia: "dúzia",
  duzias: "dúzia",
  dúzia: "dúzia",
  dúzias: "dúzia",
};

export function normalizeUnit(unit: string | undefined | null) {
  if (!unit) return undefined;
  const key = unit
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();
  return UNIT_ALIASES[key] ?? (unit.trim().slice(0, 20) || undefined);
}

export function normalizeHintName(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function sanitizeQuantity(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (value <= 0 || value > 999) return undefined;
  return value;
}

export const ITEMS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          raw: { type: "string" },
          name: { type: "string" },
          quantity: { type: ["number", "null"] },
          unit: { type: ["string", "null"] },
          categoryId: { type: ["string", "null"] },
          confidence: { type: ["number", "null"] },
        },
        required: [
          "raw",
          "name",
          "quantity",
          "unit",
          "categoryId",
          "confidence",
        ],
      },
    },
  },
  required: ["items"],
} as const;
