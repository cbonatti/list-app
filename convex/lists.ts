import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireListAccess, requireUser } from "./lib/auth";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const lists = await ctx.db
      .query("lists")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return lists.filter((list) => list.archivedAt === undefined);
  },
});

export const listLinked = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const links = await ctx.db
      .query("links")
      .withIndex("by_to", (q) => q.eq("toId", user._id))
      .collect();

    const result = [];
    for (const link of links) {
      const owner = await ctx.db.get(link.fromId);
      const lists = await ctx.db
        .query("lists")
        .withIndex("by_owner", (q) => q.eq("ownerId", link.fromId))
        .collect();
      result.push({
        ownerName: owner?.displayName ?? owner?.email ?? "Alguém",
        ownerId: link.fromId,
        lists: lists.filter((list) => list.archivedAt === undefined),
      });
    }
    return result;
  },
});

export const get = query({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const { list, role } = await requireListAccess(ctx, listId, "editor");
    const owner = await ctx.db.get(list.ownerId);
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", list.ownerId))
      .collect();
    const items = await ctx.db
      .query("items")
      .withIndex("by_list", (q) => q.eq("listId", listId))
      .collect();

    categories.sort((a, b) => a.sortOrder - b.sortOrder);
    items.sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      list,
      role,
      ownerName: owner?.displayName ?? owner?.email ?? "Lista",
      categories,
      items,
    };
  },
});

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const user = await requireUser(ctx);
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Dê um nome à lista");
    return await ctx.db.insert("lists", {
      ownerId: user._id,
      name: trimmed,
    });
  },
});

export const rename = mutation({
  args: { listId: v.id("lists"), name: v.string() },
  handler: async (ctx, { listId, name }) => {
    await requireListAccess(ctx, listId, "owner");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Dê um nome à lista");
    await ctx.db.patch(listId, { name: trimmed });
  },
});

export const archive = mutation({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    await requireListAccess(ctx, listId, "owner");
    await ctx.db.patch(listId, { archivedAt: Date.now() });
  },
});

export const history = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return (
      await ctx.db
        .query("lists")
        .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
        .collect()
    )
      .filter((list) => list.archivedAt !== undefined)
      .sort((a, b) => b.archivedAt! - a.archivedAt!);
  },
});
export const historyDetail = query({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const user = await requireUser(ctx);
    const list = await ctx.db.get(listId);
    if (!list || list.ownerId !== user._id) throw new Error("Sem permissão");
    const items = await ctx.db
      .query("items")
      .withIndex("by_list", (q) => q.eq("listId", listId))
      .collect();
    return { list, items: items.sort((a, b) => a.sortOrder - b.sortOrder) };
  },
});
export const restore = mutation({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const user = await requireUser(ctx);
    const list = await ctx.db.get(listId);
    if (!list || list.ownerId !== user._id) throw new Error("Sem permissão");
    await ctx.db.patch(listId, { archivedAt: undefined });
  },
});
export const duplicate = mutation({
  args: { listId: v.id("lists"), name: v.string() },
  handler: async (ctx, { listId, name }) => {
    const user = await requireUser(ctx);
    const list = await ctx.db.get(listId);
    if (!list || list.ownerId !== user._id) throw new Error("Sem permissão");
    if (!name.trim()) throw new Error("Dê um nome à lista");
    const items = await ctx.db
      .query("items")
      .withIndex("by_list", (q) => q.eq("listId", listId))
      .collect();
    const id = await ctx.db.insert("lists", {
      ownerId: user._id,
      name: name.trim(),
    });
    for (const item of items) {
      const { _id, _creationTime, ...copy } = item;
      await ctx.db.insert("items", { ...copy, listId: id, addedBy: user._id });
    }
    return id;
  },
});
