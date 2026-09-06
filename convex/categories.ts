import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return categories.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

export const rename = mutation({
  args: { categoryId: v.id("categories"), name: v.string() },
  handler: async (ctx, { categoryId, name }) => {
    const user = await requireUser(ctx);
    const category = await ctx.db.get(categoryId);
    if (!category || category.userId !== user._id) {
      throw new Error("Sem permissão");
    }
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Dê um nome à categoria");
    await ctx.db.patch(categoryId, { name: trimmed });
  },
});

export const create = mutation({
  args: { name: v.string(), color: v.optional(v.string()) },
  handler: async (ctx, { name, color }) => {
    const user = await requireUser(ctx);
    if (!name.trim()) throw new Error("Dê um nome à categoria");
    if (color && !/^#[0-9a-f]{6}$/i.test(color))
      throw new Error("Cor inválida");
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return ctx.db.insert("categories", {
      userId: user._id,
      name: name.trim(),
      color: color ?? "#6E6A64",
      sortOrder: Math.max(-1, ...categories.map((c) => c.sortOrder)) + 1,
      isFallback: false,
    });
  },
});

export const reorder = mutation({
  args: { categoryIds: v.array(v.id("categories")) },
  handler: async (ctx, { categoryIds }) => {
    const user = await requireUser(ctx);
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (
      categoryIds.length !== categories.length ||
      new Set(categoryIds).size !== categories.length ||
      categories.some((c) => !categoryIds.includes(c._id))
    )
      throw new Error("Catálogo mudou. Tente novamente.");
    for (const [sortOrder, id] of categoryIds.entries())
      await ctx.db.patch(id, { sortOrder });
  },
});

export const remove = mutation({
  args: { categoryId: v.id("categories") },
  handler: async (ctx, { categoryId }) => {
    const user = await requireUser(ctx);
    const category = await ctx.db.get(categoryId);
    if (!category || category.userId !== user._id)
      throw new Error("Sem permissão");
    if (category.isFallback)
      throw new Error("A categoria de fallback não pode ser apagada");
    const fallback = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .filter((q) => q.eq(q.field("isFallback"), true))
      .first();
    if (!fallback) throw new Error("Categoria de fallback não encontrada");
    const lists = await ctx.db
      .query("lists")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    for (const list of lists) {
      const items = await ctx.db
        .query("items")
        .withIndex("by_list", (q) => q.eq("listId", list._id))
        .collect();
      for (const item of items)
        if (item.categoryId === categoryId)
          await ctx.db.patch(item._id, { categoryId: fallback._id });
      const intakes = await ctx.db
        .query("intakes")
        .withIndex("by_list", (q) => q.eq("listId", list._id))
        .collect();
      for (const intake of intakes) {
        if (
          !intake.committedAt &&
          intake.draftItems?.some((i) => i.categoryId === categoryId)
        ) {
          await ctx.db.patch(intake._id, {
            draftItems: intake.draftItems.map((i) =>
              i.categoryId === categoryId
                ? {
                    ...i,
                    categoryId: fallback._id,
                    resolvedBy: "fallback" as const,
                  }
                : i,
            ),
          });
        }
      }
    }
    const hints = await ctx.db
      .query("categoryHints")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id))
      .collect();
    for (const hint of hints)
      if (hint.categoryId === categoryId) await ctx.db.delete(hint._id);
    await ctx.db.delete(categoryId);
  },
});
