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
