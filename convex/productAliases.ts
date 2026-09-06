import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";
import { normalizeAlias } from "./lib/aliases";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return ctx.db
      .query("productAliases")
      .withIndex("by_user_alias", (q) => q.eq("userId", user._id))
      .collect();
  },
});
export const save = mutation({
  args: {
    id: v.optional(v.id("productAliases")),
    alias: v.string(),
    product: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const alias = args.alias.trim().replace(/\s+/g, " ");
    const product = args.product.trim().replace(/\s+/g, " ");
    if (!alias || alias.length > 80 || !product || product.length > 120)
      throw new Error(
        "Preencha o apelido (até 80 caracteres) e o produto (até 120).",
      );
    const normalizedAlias = normalizeAlias(alias);
    if (args.id) {
      const current = await ctx.db.get(args.id);
      if (!current || current.userId !== user._id)
        throw new Error("Sem permissão");
    }
    const entries = await ctx.db
      .query("productAliases")
      .withIndex("by_user_alias", (q) => q.eq("userId", user._id))
      .collect();
    if (
      entries.some(
        (entry) =>
          entry.normalizedAlias === normalizedAlias && entry._id !== args.id,
      )
    )
      throw new Error("Esse apelido já existe. Edite o termo cadastrado.");
    const value = { userId: user._id, alias, normalizedAlias, product };
    if (args.id) {
      await ctx.db.patch(args.id, value);
      return args.id;
    }
    if (entries.length >= 100)
      throw new Error("O dicionário aceita até 100 termos.");
    return ctx.db.insert("productAliases", value);
  },
});
export const remove = mutation({
  args: { id: v.id("productAliases") },
  handler: async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const current = await ctx.db.get(id);
    if (!current || current.userId !== user._id)
      throw new Error("Sem permissão");
    await ctx.db.delete(id);
  },
});
