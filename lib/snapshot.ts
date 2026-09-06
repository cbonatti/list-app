import AsyncStorage from "@react-native-async-storage/async-storage";

export type ListSnapshot = {
  listName: string;
  ownerName: string;
  categories: Array<{
    _id: string;
    name: string;
    color?: string;
    sortOrder: number;
    isFallback: boolean;
  }>;
  items: Array<{
    _id: string;
    name: string;
    quantity?: number;
    unit?: string;
    categoryId?: string;
    sortOrder: number;
  }>;
  savedAt: number;
};
type Cache = { accountId: string; lists: Record<string, ListSnapshot> };
const CACHE_KEY = "offline-lists:v2";
let writes: Promise<unknown> = Promise.resolve();

async function readCache(): Promise<Cache | null> {
  const raw = await AsyncStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  try {
    const cache = JSON.parse(raw) as Cache;
    return typeof cache.accountId === "string" &&
      cache.lists &&
      typeof cache.lists === "object"
      ? cache
      : null;
  } catch {
    return null;
  }
}
function changeCache(change: (cache: Cache | null) => Cache | null) {
  const result = writes.then(async () => {
    const next = change(await readCache());
    if (next) await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(CACHE_KEY);
  });
  writes = result.catch(() => undefined);
  return result;
}
export function setCacheAccount(accountId: string) {
  return changeCache((cache) =>
    cache?.accountId === accountId ? cache : { accountId, lists: {} },
  );
}
export function clearSnapshots() {
  return changeCache(() => null);
}
export async function loadSavedLists() {
  await writes;
  return (await readCache())?.lists ?? {};
}
export async function loadSnapshot(listId: string, accountId: string) {
  await writes;
  const cache = await readCache();
  return cache?.accountId === accountId ? (cache.lists[listId] ?? null) : null;
}
export function saveSnapshot(
  listId: string,
  snapshot: ListSnapshot,
  accountId: string,
) {
  return changeCache((cache) =>
    cache?.accountId === accountId
      ? { ...cache, lists: { ...cache.lists, [listId]: snapshot } }
      : cache,
  );
}
export function pruneSnapshots(listIds: string[], accountId: string) {
  return changeCache((cache) =>
    cache?.accountId === accountId
      ? {
          ...cache,
          lists: Object.fromEntries(
            Object.entries(cache.lists).filter(([id]) => listIds.includes(id)),
          ),
        }
      : cache,
  );
}
export function removeSnapshot(listId: string, accountId: string) {
  return changeCache((cache) => {
    if (cache?.accountId !== accountId) return cache;
    const lists = { ...cache.lists };
    delete lists[listId];
    return { ...cache, lists };
  });
}
