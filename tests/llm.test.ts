import { afterEach, expect, it, vi } from "vitest";
import { completeJson } from "../convex/lib/llm";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it.each(["not json", '{"items":[]}', '{"items":[{"name":""}]}'])(
  "usa GPT quando Gemini retorna resposta inválida: %s",
  async (text) => {
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("OPENAI_API_KEY", "test-gpt");
    vi.stubEnv("LLM_PROVIDER", "gemini");
    const expected = { items: [{ name: "Leite" }] };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ candidates: [{ content: { parts: [{ text }] } }] }),
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: JSON.stringify(expected) } }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    expect(await completeJson([{ role: "user", content: "leite" }])).toEqual(
      expected,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);
