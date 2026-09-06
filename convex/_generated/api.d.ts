/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as audio from "../audio.js";
import type * as categories from "../categories.js";
import type * as classify from "../classify.js";
import type * as crons from "../crons.js";
import type * as frequents from "../frequents.js";
import type * as items from "../items.js";
import type * as lib_aliases from "../lib/aliases.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_draft from "../lib/draft.js";
import type * as lib_llm from "../lib/llm.js";
import type * as lib_seed from "../lib/seed.js";
import type * as lib_speech from "../lib/speech.js";
import type * as links from "../links.js";
import type * as lists from "../lists.js";
import type * as productAliases from "../productAliases.js";
import type * as storageCleanup from "../storageCleanup.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  audio: typeof audio;
  categories: typeof categories;
  classify: typeof classify;
  crons: typeof crons;
  frequents: typeof frequents;
  items: typeof items;
  "lib/aliases": typeof lib_aliases;
  "lib/auth": typeof lib_auth;
  "lib/draft": typeof lib_draft;
  "lib/llm": typeof lib_llm;
  "lib/seed": typeof lib_seed;
  "lib/speech": typeof lib_speech;
  links: typeof links;
  lists: typeof lists;
  productAliases: typeof productAliases;
  storageCleanup: typeof storageCleanup;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
