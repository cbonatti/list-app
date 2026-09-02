import AsyncStorage from "@react-native-async-storage/async-storage";
import { Id } from "../convex/_generated/dataModel";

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

const key = (listId: string) => `list:${listId}`;

export async function loadSnapshot(listId: Id<"lists"> | string) {
  const raw = await AsyncStorage.getItem(key(listId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ListSnapshot;
  } catch {
    return null;
  }
}

export async function saveSnapshot(
  listId: Id<"lists"> | string,
  snapshot: ListSnapshot,
) {
  await AsyncStorage.setItem(key(listId), JSON.stringify(snapshot));
}
