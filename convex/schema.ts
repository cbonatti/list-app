import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.optional(v.string()),
    displayName: v.optional(v.string()),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"]),

  categories: defineTable({
    userId: v.id("users"),
    name: v.string(),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    sortOrder: v.number(),
    isFallback: v.boolean(),
  }).index("by_user", ["userId"]),

  lists: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    archivedAt: v.optional(v.number()),
  }).index("by_owner", ["ownerId"]),

  items: defineTable({
    listId: v.id("lists"),
    name: v.string(),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
    addedBy: v.id("users"),
    source: v.union(v.literal("voice"), v.literal("manual")),
    sortOrder: v.number(),
  }).index("by_list", ["listId"]),

  links: defineTable({
    fromId: v.id("users"),
    email: v.string(),
    toId: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_from", ["fromId"])
    .index("by_email", ["email"])
    .index("by_to", ["toId"])
    .index("by_from_email", ["fromId", "email"]),

  intakes: defineTable({
    listId: v.id("lists"),
    userId: v.id("users"),
    storageId: v.id("_storage"),
    transcript: v.optional(v.string()),
    draftItems: v.optional(
      v.array(
        v.object({
          raw: v.string(),
          name: v.string(),
          quantity: v.optional(v.number()),
          unit: v.optional(v.string()),
          categoryId: v.optional(v.id("categories")),
          confidence: v.optional(v.number()),
          resolvedBy: v.union(v.literal("llm"), v.literal("fallback")),
        }),
      ),
    ),
    status: v.union(
      v.literal("transcribing"),
      v.literal("classifying"),
      v.literal("done"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
  })
    .index("by_list", ["listId"])
    .index("by_storage", ["storageId"]),

  categoryHints: defineTable({
    userId: v.id("users"),
    normalizedName: v.string(),
    categoryId: v.id("categories"),
  }).index("by_user_name", ["userId", "normalizedName"]),
});
