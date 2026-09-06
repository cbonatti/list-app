import { query } from "./_generated/server";
import { v } from "convex/values";
import { requireListAccess } from "./lib/auth";
import { normalizeHintName } from "./lib/draft";
import { Doc } from "./_generated/dataModel";

export const suggest = query({
  args: { listId: v.id("lists") },
  handler: async (ctx, { listId }) => {
    const { list } = await requireListAccess(ctx, listId);
    const current = await ctx.db
      .query("items")
      .withIndex("by_list", (q) => q.eq("listId", listId))
      .collect();
    const existing = new Set(
      current.map((item) => normalizeHintName(item.name)),
    );
    const recent = await ctx.db
      .query("lists")
      .withIndex("by_owner", (q) => q.eq("ownerId", list.ownerId))
      .order("desc")
      .take(21);
    const counts = new Map<string, { item: Doc<"items">; count: number }>();
    for (const previous of recent
      .filter((row) => row._id !== listId)
      .slice(0, 20)) {
      const items = await ctx.db
        .query("items")
        .withIndex("by_list", (q) => q.eq("listId", previous._id))
        .take(300);
      const seen = new Set<string>();
      for (const item of items) {
        const key = normalizeHintName(item.name);
        if (existing.has(key) || seen.has(key)) continue;
        seen.add(key);
        const entry = counts.get(key);
        if (entry) entry.count++;
        else counts.set(key, { item, count: 1 });
      }
    }
    return [...counts.values()]
      .filter((entry) => entry.count >= 2)
      .sort(
        (a, b) => b.count - a.count || a.item.name.localeCompare(b.item.name),
      )
      .slice(0, 8)
      .map(({ item, count }) => ({
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        categoryId: item.categoryId,
        count,
      }));
  },
});
