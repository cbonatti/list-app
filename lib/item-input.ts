export function parseQuantityInput(text: string): number | undefined {
  if (!text.trim()) return undefined;
  const value = Number(text.trim().replace(",", "."));
  if (!Number.isFinite(value) || value <= 0 || value > 999)
    throw new Error("A quantidade deve ser maior que zero e no máximo 999.");
  return value;
}
