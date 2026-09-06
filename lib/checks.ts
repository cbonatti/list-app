import AsyncStorage from "@react-native-async-storage/async-storage";

const key = (listId: string) => `checks:${listId}`;

export async function loadChecks(listId: string) {
  await writes;
  const raw = await AsyncStorage.getItem(key(listId));
  if (!raw) return {} as Record<string, boolean>;
  try {
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {} as Record<string, boolean>;
  }
}

let writes: Promise<unknown> = Promise.resolve();

export async function saveChecks(
  listId: string,
  checks: Record<string, boolean>,
) {
  const result = writes.then(() =>
    AsyncStorage.setItem(key(listId), JSON.stringify(checks)),
  );
  writes = result.catch(() => undefined);
  await result;
}

export async function toggleCheck(listId: string, itemId: string) {
  const checks = await loadChecks(listId);
  const next = { ...checks, [itemId]: !checks[itemId] };
  await saveChecks(listId, next);
  return next;
}
