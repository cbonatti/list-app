import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery } from "./_generated/server";
import { DraftItem, normalizeUnit, sanitizeQuantity } from "./lib/draft";
import { applyProductAliases } from "./lib/aliases";
import { completeJson } from "./lib/llm";

export const loadContext = internalQuery({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const list = await ctx.db.get(listId);
    if (!list) throw new Error("Lista não encontrada");

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", list.ownerId))
      .collect();
    categories.sort((a, b) => a.sortOrder - b.sortOrder);

    const hints = await ctx.db
      .query("categoryHints")
      .withIndex("by_user_name", (q) => q.eq("userId", list.ownerId))
      .collect();

    const aliases = await ctx.db
      .query("productAliases")
      .withIndex("by_user_alias", (q) => q.eq("userId", list.ownerId))
      .collect();
    return {
      aliases: aliases.map(({ alias, product }) => ({ alias, product })),
      categories: categories.map((c) => ({
        _id: c._id,
        name: c.name,
        isFallback: c.isFallback,
      })),
      hints: hints.map((h) => {
        const category = categories.find((c) => c._id === h.categoryId);
        return {
          normalizedName: h.normalizedName,
          categoryName: category?.name ?? h.normalizedName,
        };
      }),
    };
  },
});

export const classify = internalAction({
  args: { listId: v.id("lists"), transcript: v.string() },
  handler: async (ctx, { listId, transcript }): Promise<DraftItem[]> => {
    const context = await ctx.runQuery(internal.classify.loadContext, {
      listId,
    });
    const fallback = context.categories.find((c) => c.isFallback);
    const allowed = new Set(context.categories.map((c) => c._id));

    const catalog = context.categories
      .map((c) => `- ${c._id}: ${c.name}${c.isFallback ? " (fallback)" : ""}`)
      .join("\n");
    const hints =
      context.hints.length > 0
        ? context.hints
            .map((h) => `- "${h.normalizedName}" → ${h.categoryName}`)
            .join("\n")
        : "(nenhuma)";

    const payload = await completeJson([
      {
        role: "system",
        content: [
          "Você extrai itens de lista de compras em pt-BR.",
          "Separe itens compostos. Converta quantidade em palavra para número.",
          "Nome no singular, capitalizado, sem quantidade embutida.",
          "Descarte hesitações (é, ahn, aquele).",
          "Unidades preferidas: un, kg, g, L, ml, bandeja, dúzia.",
          "Só use categoryId da lista abaixo. Sem certeza, use o fallback.",
          "Não invente item que não esteja no transcript.",
          "",
          "Categorias do dono da lista:",
          catalog,
          "",
          "Correções anteriores desta lista (respeite-as):",
          hints,
        ].join("\n"),
      },
      {
        role: "user",
        content: applyProductAliases(transcript, context.aliases),
      },
    ]);

    const items = Array.isArray((payload as { items?: unknown }).items)
      ? (payload as { items: unknown[] }).items
      : [];

    const drafts: DraftItem[] = [];
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const row = rawItem as Record<string, unknown>;
      const name = typeof row.name === "string" ? row.name.trim() : "";
      if (!name) continue;

      let categoryId =
        typeof row.categoryId === "string"
          ? (row.categoryId as DraftItem["categoryId"])
          : undefined;
      let resolvedBy: DraftItem["resolvedBy"] = "llm";
      if (!categoryId || !allowed.has(categoryId)) {
        categoryId = fallback?._id;
        resolvedBy = "fallback";
      }

      const quantity = sanitizeQuantity(row.quantity);
      const unit = normalizeUnit(
        typeof row.unit === "string" ? row.unit : undefined,
      );
      const confidence =
        typeof row.confidence === "number" && Number.isFinite(row.confidence)
          ? row.confidence
          : undefined;

      drafts.push({
        raw: typeof row.raw === "string" ? row.raw : name,
        name: name.replace(/\s+/g, " "),
        quantity,
        unit,
        categoryId,
        confidence,
        resolvedBy,
      });
    }

    if (drafts.length === 0) {
      throw new Error("A LLM não devolveu itens");
    }

    return drafts;
  },
});
