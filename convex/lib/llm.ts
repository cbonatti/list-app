import { ITEMS_JSON_SCHEMA } from "./draft";

type ChatMessage = { role: "system" | "user"; content: string };

async function fetchWithTimeout(url: string, init: RequestInit, ms = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const body = await response.text();
    return new Response(body, {
      status: response.status,
      headers: response.headers,
    });
  } finally {
    clearTimeout(timer);
  }
}

function extractJsonObject(text: string) {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Resposta da LLM sem JSON");
  }
  const parsed = JSON.parse(trimmed.slice(start, end + 1)) as {
    items?: unknown;
  };
  if (
    !parsed ||
    !Array.isArray(parsed.items) ||
    !parsed.items.some(
      (item) => item && typeof item.name === "string" && item.name.trim(),
    )
  ) {
    throw new Error("Resposta da LLM sem itens válidos");
  }
  return parsed;
}

async function completeGemini(messages: ChatMessage[]) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY ausente");
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const prompt = messages.map((m) => `${m.role}: ${m.content}`).join("\n\n");

  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema: ITEMS_JSON_SCHEMA,
        },
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini sem texto");
  return extractJsonObject(text);
}

async function completeOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  label: string,
) {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "shopping_items",
          strict: true,
          schema: ITEMS_JSON_SCHEMA,
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`${label} ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error(`${label} sem texto`);
  return extractJsonObject(text);
}

async function completeGpt(messages: ChatMessage[]) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY ausente");
  return completeOpenAiCompatible(
    "https://api.openai.com/v1/chat/completions",
    key,
    process.env.OPENAI_MODEL || "gpt-4o-mini",
    messages,
    "GPT",
  );
}

async function completeGrok(messages: ChatMessage[]) {
  const key = process.env.XAI_API_KEY;
  if (!key) throw new Error("XAI_API_KEY ausente");
  return completeOpenAiCompatible(
    "https://api.x.ai/v1/chat/completions",
    key,
    process.env.XAI_MODEL || "grok-3-mini",
    messages,
    "Grok",
  );
}

export async function completeJson(messages: ChatMessage[]) {
  const provider = (process.env.LLM_PROVIDER || "gemini").toLowerCase();
  const errors: string[] = [];

  const tryProvider = async (name: string, fn: () => Promise<unknown>) => {
    try {
      return await fn();
    } catch (err) {
      errors.push(
        `${name}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return undefined;
    }
  };

  if (provider === "grok") {
    const grok = await tryProvider("grok", () => completeGrok(messages));
    if (grok) return grok;
    const gpt = await tryProvider("gpt", () => completeGpt(messages));
    if (gpt) return gpt;
  } else if (provider === "gpt") {
    const gpt = await tryProvider("gpt", () => completeGpt(messages));
    if (gpt) return gpt;
  } else {
    const gemini = await tryProvider("gemini", () => completeGemini(messages));
    if (gemini) return gemini;
    const gpt = await tryProvider("gpt", () => completeGpt(messages));
    if (gpt) return gpt;
  }

  throw new Error(errors.join(" | ") || "Nenhum provedor de LLM respondeu");
}
