import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

export const sweep = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.system
      .query("_storage")
      .paginate({ cursor: cursor ?? null, numItems: 100 });
    let deleted = 0;
    for (const file of page.page) {
      if (file._creationTime > Date.now() - 24 * 60 * 60 * 1000) continue;
      const intake = await ctx.db
        .query("intakes")
        .withIndex("by_storage", (q) => q.eq("storageId", file._id))
        .first();
      if (!intake) {
        await ctx.storage.delete(file._id);
        deleted++;
      }
    }
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.storageCleanup.sweep, {
        cursor: page.continueCursor,
      });
    return deleted;
  },
});
