import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";

export type Role = "owner" | "editor";

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Não autenticado");

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) throw new Error("Chame ensureMe primeiro");
  return user;
}

export async function requireListAccess(
  ctx: QueryCtx | MutationCtx,
  listId: Id<"lists">,
  minimum: Role = "editor",
): Promise<{ user: Doc<"users">; role: Role; list: Doc<"lists"> }> {
  const user = await requireUser(ctx);
  const list = await ctx.db.get(listId);
  if (!list || list.archivedAt !== undefined)
    throw new Error("Lista não encontrada ou arquivada");

  if (list.ownerId === user._id) return { user, role: "owner", list };

  const link = await ctx.db
    .query("links")
    .withIndex("by_to", (q) => q.eq("toId", user._id))
    .filter((q) => q.eq(q.field("fromId"), list.ownerId))
    .first();

  if (!link) throw new Error("Sem permissão");
  if (minimum === "owner") throw new Error("Sem permissão");
  return { user, role: "editor", list };
}

export function normalizeEmail(email: string | undefined | null) {
  return email?.trim().toLowerCase() || undefined;
}
