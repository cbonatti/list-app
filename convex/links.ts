import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { normalizeEmail, requireUser } from "./lib/auth";

export const listGranted = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("links")
      .withIndex("by_from", (q) => q.eq("fromId", user._id))
      .collect();
  },
});

export const addEmail = mutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await requireUser(ctx);
    const normalized = normalizeEmail(email);
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized))
      throw new Error("Digite um email válido");
    if (user.email && normalized === user.email) {
      throw new Error("Esse já é o seu email");
    }

    const duplicate = await ctx.db
      .query("links")
      .withIndex("by_from_email", (q) =>
        q.eq("fromId", user._id).eq("email", normalized),
      )
      .unique();
    if (duplicate) return duplicate._id;

    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .unique();

    return await ctx.db.insert("links", {
      fromId: user._id,
      email: normalized,
      toId: existingUser?.emailVerified ? existingUser._id : undefined,
      createdAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { linkId: v.id("links") },
  handler: async (ctx, { linkId }) => {
    const user = await requireUser(ctx);
    const link = await ctx.db.get(linkId);
    if (!link || link.fromId !== user._id) throw new Error("Sem permissão");
    await ctx.db.delete(linkId);
  },
});
