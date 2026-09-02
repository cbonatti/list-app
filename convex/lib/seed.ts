import { MutationCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";

export const DEFAULT_CATEGORIES = [
  { name: "Quitanda", color: "#3D7A4A", sortOrder: 0, isFallback: false },
  { name: "Frios e Laticínios", color: "#C9A227", sortOrder: 1, isFallback: false },
  { name: "Padaria", color: "#C46A3A", sortOrder: 2, isFallback: false },
  { name: "Carnes", color: "#9B3B32", sortOrder: 3, isFallback: false },
  { name: "Mercearia", color: "#6B5344", sortOrder: 4, isFallback: false },
  { name: "Bebidas", color: "#2F5F73", sortOrder: 5, isFallback: false },
  { name: "Limpeza", color: "#4A6B8A", sortOrder: 6, isFallback: false },
  { name: "Higiene", color: "#7A5A78", sortOrder: 7, isFallback: false },
  { name: "Outros", color: "#6E6A64", sortOrder: 8, isFallback: true },
] as const;

export async function seedDefaultCategories(
  ctx: MutationCtx,
  userId: Id<"users">,
) {
  const existing = await ctx.db
    .query("categories")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  if (existing) return;

  for (const category of DEFAULT_CATEGORIES) {
    await ctx.db.insert("categories", {
      userId,
      name: category.name,
      color: category.color,
      sortOrder: category.sortOrder,
      isFallback: category.isFallback,
    });
  }
}
