import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { sanitizeQuantity, normalizeUnit } from "./lib/draft";
import { requireListAccess } from "./lib/auth";

export const add = mutation({
  args: {
    listId: v.id("lists"),
    name: v.string(),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
  },
  handler: async (ctx, args) => {
    const { user, list } = await requireListAccess(ctx, args.listId, "editor");
    const trimmed = args.name.trim();
    if (!trimmed) throw new Error("Escreva o nome do item");

    if (args.categoryId) {
      const category = await ctx.db.get(args.categoryId);
      if (!category || category.userId !== list.ownerId) {
        throw new Error("Categoria inválida");
      }
    }

    return await ctx.db.insert("items", {
      listId: args.listId,
      name: trimmed,
      quantity: sanitizeQuantity(args.quantity),
      unit: normalizeUnit(args.unit),
      categoryId: args.categoryId,
      addedBy: user._id,
      source: "manual",
      sortOrder: Date.now(),
    });
  },
});

export const update = mutation({
  args: {
    itemId: v.id("items"),
    name: v.optional(v.string()),
    quantity: v.optional(v.union(v.number(), v.null())),
    unit: v.optional(v.union(v.string(), v.null())),
    categoryId: v.optional(v.id("categories")),
  },
  handler: async (ctx, { itemId, ...patch }) => {
    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Item não encontrado");
    const { list } = await requireListAccess(ctx, item.listId, "editor");

    const next: {
      name?: string;
      quantity?: number;
      unit?: string;
      categoryId?: typeof item.categoryId;
    } = {};

    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (!trimmed) throw new Error("Escreva o nome do item");
      next.name = trimmed;
    }
    if (patch.quantity !== undefined)
      next.quantity = sanitizeQuantity(patch.quantity);
    if (patch.unit !== undefined) next.unit = normalizeUnit(patch.unit);
    if (patch.categoryId !== undefined) {
      const category = await ctx.db.get(patch.categoryId);
      if (!category || category.userId !== list.ownerId) {
        throw new Error("Categoria inválida");
      }
      next.categoryId = patch.categoryId;
    }

    await ctx.db.patch(itemId, next);
  },
});

export const remove = mutation({
  args: { itemId: v.id("items") },
  handler: async (ctx, { itemId }) => {
    const item = await ctx.db.get(itemId);
    if (!item) return;
    await requireListAccess(ctx, item.listId, "editor");
    await ctx.db.delete(itemId);
  },
});

export const move = mutation({
  args: {
    itemId: v.id("items"),
    direction: v.union(v.literal("up"), v.literal("down")),
  },
  handler: async (ctx, { itemId, direction }) => {
    const item = await ctx.db.get(itemId);
    if (!item) throw new Error("Item não encontrado");
    const { list } = await requireListAccess(ctx, item.listId);
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", list.ownerId))
      .collect();
    const valid = new Set(categories.map((category) => category._id));
    const fallback = categories.find((category) => category.isFallback)?._id;
    const group = (categoryId: typeof item.categoryId) =>
      categoryId && valid.has(categoryId) ? categoryId : fallback;
    const siblings = (
      await ctx.db
        .query("items")
        .withIndex("by_list", (q) => q.eq("listId", item.listId))
        .collect()
    )
      .filter((row) => group(row.categoryId) === group(item.categoryId))
      .sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a._creationTime - b._creationTime ||
          a._id.localeCompare(b._id),
      );
    const index = siblings.findIndex((row) => row._id === itemId);
    const target = index + (direction === "up" ? -1 : 1);
    if (target < 0 || target >= siblings.length) return;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    // Reassign distinct ranks even when old items had identical timestamps.
    for (const [sortOrder, row] of siblings.entries())
      await ctx.db.patch(row._id, { sortOrder });
  },
});
