export function normalizeAlias(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}

// One pass, longest phrase first, whole words only: Bob never replaces bobina.
// Replacement products are not interpreted again as aliases.
export function applyProductAliases(
  transcript: string,
  aliases: { alias: string; product: string }[],
) {
  if (!aliases.length) return transcript;
  const products = new Map(
    aliases.map((entry) => [normalizeAlias(entry.alias), entry.product]),
  );
  const patterns = [...products.keys()]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((alias) =>
      alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"),
    );
  if (!patterns.length) return transcript;
  const matcher = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${patterns.join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
  );
  return transcript
    .normalize("NFC")
    .replace(matcher, (match) => products.get(normalizeAlias(match)) ?? match);
}
