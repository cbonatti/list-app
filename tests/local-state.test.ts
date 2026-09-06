import { beforeEach, describe, expect, it, vi } from "vitest";
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => memory.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      memory.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      memory.delete(key);
    }),
  },
}));
import {
  clearSnapshots,
  loadSavedLists,
  loadSnapshot,
  pruneSnapshots,
  saveSnapshot,
  setCacheAccount,
} from "../lib/snapshot";
import { loadChecks, saveChecks } from "../lib/checks";
import { parseQuantityInput } from "../lib/item-input";
const snapshot = {
  listName: "Mercado",
  ownerName: "Ana",
  categories: [],
  items: [],
  savedAt: 123,
};
beforeEach(async () => {
  await clearSnapshots();
  memory.clear();
});
describe("cache local", () => {
  it("abre snapshots e marcações sem backend", async () => {
    await setCacheAccount("ana");
    await saveSnapshot("lista", snapshot, "ana");
    await saveChecks("lista", { leite: true });
    expect(await loadSavedLists()).toEqual({ lista: snapshot });
    expect(await loadChecks("lista")).toEqual({ leite: true });
  });
  it("isola contas e impede gravações atrasadas depois de sair", async () => {
    await setCacheAccount("ana");
    await saveSnapshot("lista", snapshot, "ana");
    expect(await loadSnapshot("lista", "bruno")).toBeNull();
    await setCacheAccount("bruno");
    await saveSnapshot("lista", snapshot, "ana");
    expect(await loadSavedLists()).toEqual({});
    await clearSnapshots();
    await saveSnapshot("lista", snapshot, "bruno");
    expect(await loadSavedLists()).toEqual({});
  });
  it("mantém gravações paralelas e remove listas revogadas do cache", async () => {
    await setCacheAccount("ana");
    await Promise.all([
      saveSnapshot("a", snapshot, "ana"),
      saveSnapshot("b", snapshot, "ana"),
    ]);
    expect(Object.keys(await loadSavedLists())).toHaveLength(2);
    await pruneSnapshots(["b"], "ana");
    expect(Object.keys(await loadSavedLists())).toEqual(["b"]);
  });
  it("preserva a última sequência de checks", async () => {
    await Promise.all([
      saveChecks("lista", { a: true }),
      saveChecks("lista", { a: true, b: true }),
      saveChecks("lista", { a: false, b: true }),
    ]);
    expect(await loadChecks("lista")).toEqual({ a: false, b: true });
  });
});
it("campo vazio não vira zero e quantidades inválidas não passam pela revisão", () => {
  expect(parseQuantityInput("")).toBeUndefined();
  expect(parseQuantityInput("1,5")).toBe(1.5);
  for (const value of ["0", "-1", "1000", "NaN"])
    expect(() => parseQuantityInput(value)).toThrow();
});
