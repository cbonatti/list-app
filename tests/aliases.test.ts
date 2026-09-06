import { expect, it } from "vitest";
import { applyProductAliases } from "../convex/lib/aliases";

it("replaces whole aliases while preserving quantities and unrelated words", () => {
  expect(
    applyProductAliases("dois BOB, uma bobina e 3 Bob.", [
      { alias: "Bob", product: "leite fermentado" },
    ]),
  ).toBe("dois leite fermentado, uma bobina e 3 leite fermentado.");
});
it("prefers longer phrases and never chains substitutions", () => {
  expect(
    applyProductAliases("bob light e bob", [
      { alias: "bob", product: "leite fermentado" },
      { alias: "bob light", product: "leite fermentado desnatado" },
      { alias: "leite fermentado", product: "iogurte" },
    ]),
  ).toBe("leite fermentado desnatado e leite fermentado");
});
it("treats regex characters literally and accepts spaces within phrases", () => {
  expect(
    applyProductAliases("C++ e suco   verde", [
      { alias: "C++", product: "cereal" },
      { alias: "suco verde", product: "suco de couve" },
    ]),
  ).toBe("cereal e suco de couve");
});
