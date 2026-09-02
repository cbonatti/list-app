import AsyncStorage from "@react-native-async-storage/async-storage";
import { Id } from "../convex/_generated/dataModel";

const key = (listId: string) => `checks:${listId}`;

export async function loadChecks(listId: Id<"lists">) {
  const raw = await AsyncStorage.getItem(key(listId));
  if (!raw) return {} as Record<string, boolean>;
  try {
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {} as Record<string, boolean>;
  }
}

export async function saveChecks(
  listId: Id<"lists">,
  checks: Record<string, boolean>,
) {
  await AsyncStorage.setItem(key(listId), JSON.stringify(checks));
}

export async function toggleCheck(listId: Id<"lists">, itemId: string) {
  const checks = await loadChecks(listId);
  const next = { ...checks, [itemId]: !checks[itemId] };
  await saveChecks(listId, next);
  return next;
}
