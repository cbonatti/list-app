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
