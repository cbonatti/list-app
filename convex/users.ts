import { mutation, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { normalizeEmail } from "./lib/auth";
import { seedDefaultCategories } from "./lib/seed";

export const ensureMe = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Não autenticado");

    const email = normalizeEmail(identity.email);
    const emailVerified = identity.emailVerified === true;
    const displayName = identity.name ?? undefined;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { email, emailVerified, displayName });
      const linked = await ctx.db
        .query("links")
        .withIndex("by_to", (q) => q.eq("toId", existing._id))
        .collect();
      for (const link of linked)
        if (!emailVerified || link.email !== email)
          await ctx.db.patch(link._id, { toId: undefined });
      await claimLinks(ctx, existing._id, emailVerified ? email : undefined);
      return existing._id;
    }

    const userId = await ctx.db.insert("users", {
      clerkId: identity.subject,
      email,
      emailVerified,
      displayName,
    });
    await seedDefaultCategories(ctx, userId);
    await claimLinks(ctx, userId, emailVerified ? email : undefined);
    return userId;
  },
});

async function claimLinks(
  ctx: MutationCtx,
  userId: Id<"users">,
  email: string | undefined,
) {
  if (!email) return;

  const pending = await ctx.db
    .query("links")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();

  for (const link of pending) {
    if (!link.toId) {
      await ctx.db.patch(link._id, { toId: userId });
    }
  }
}
