/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
import type * as categories from "../categories.js";
import type * as items from "../items.js";
import type * as links from "../links.js";
import type * as lists from "../lists.js";
import type * as users from "../users.js";

declare const fullApi: ApiFromModules<{
  categories: typeof categories;
  items: typeof items;
  links: typeof links;
  lists: typeof lists;
  users: typeof users;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
