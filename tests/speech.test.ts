import { afterEach, expect, it, vi } from "vitest";
import {
  speechUrl,
  validateSpeechWav,
  transcribeShortAudio,
  SPEECH_CONTENT_TYPE,
} from "../convex/lib/speech";
import { wavFixture } from "./wav";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("envia WAV binário ao endpoint F0 e lê RecognitionStatus/DisplayText", async () => {
  vi.stubEnv("AZURE_SPEECH_KEY", "test-key");
  vi.stubEnv("AZURE_SPEECH_REGION", "eastus");
  vi.stubEnv(
    "AZURE_SPEECH_ENDPOINT",
    "https://eastus.api.cognitive.microsoft.com/",
  );
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        RecognitionStatus: "Success",
        DisplayText: "  Dois leites e pão.  ",
      }),
    );
  vi.stubGlobal("fetch", fetchMock);
  const bytes = wavFixture();
  expect(
    await transcribeShortAudio(new Blob([bytes], { type: "audio/wav" })),
  ).toBe("Dois leites e pão.");
  const [url, request] = fetchMock.mock.calls[0];
  expect(url).toBe(
    "https://eastus.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=pt-BR&format=simple&profanity=raw",
  );
  expect(request.headers["Content-Type"]).toBe(SPEECH_CONTENT_TYPE);
  expect(request.headers["Ocp-Apim-Subscription-Key"]).toBe("test-key");
  expect(request.body).toEqual(bytes);
});
it("aceita endpoint regional ou domínio próprio Speech e rejeita outros hosts", () => {
  expect(speechUrl()).toContain("eastus.stt.speech.microsoft.com/speech/");
  expect(
    speechUrl("eastus", "https://meu-speech.cognitiveservices.azure.com/"),
  ).toContain("/stt/speech/");
  expect(() => speechUrl("eastus", "https://example.com/")).toThrow("endpoint");
});
it("valida formato, duração e conteúdo real do WAV antes de chamar Azure", () => {
  expect(validateSpeechWav(wavFixture(59))).toBe(59);
  expect(validateSpeechWav(wavFixture(60))).toBe(60);
  expect(() => validateSpeechWav(wavFixture(60.1))).toThrow("60 segundos");
  expect(() => validateSpeechWav(wavFixture(1, 44100))).toThrow("formato");
  expect(() => validateSpeechWav(wavFixture(1, 16000, 2))).toThrow("formato");
  expect(() => validateSpeechWav(wavFixture(0))).toThrow("formato");
  const truncated = wavFixture().slice(0, 100);
  expect(() => validateSpeechWav(truncated)).toThrow("formato");
});
it("aceita chunks de metadados WAV antes do áudio", () => {
  const original = new Uint8Array(wavFixture());
  const withMetadata = new Uint8Array(original.length + 12);
  withMetadata.set(original.slice(0, 36));
  withMetadata.set([74, 85, 78, 75, 3, 0, 0, 0, 1, 2, 3, 0], 36);
  withMetadata.set(original.slice(36), 48);
  new DataView(withMetadata.buffer).setUint32(4, withMetadata.length - 8, true);
  expect(validateSpeechWav(withMetadata.buffer)).toBe(1);
});
it("rejeita M4A antigo sem gastar requisição Azure", async () => {
  vi.stubEnv("AZURE_SPEECH_KEY", "test-key");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  await expect(
    transcribeShortAudio(new Blob(["old m4a"], { type: "audio/mp4" })),
  ).rejects.toThrow("Grave novamente");
  expect(fetchMock).not.toHaveBeenCalled();
});
it.each(["NoMatch", "InitialSilenceTimeout", "BabbleTimeout", "Error"])(
  "trata RecognitionStatus %s como erro, mesmo com HTTP 200",
  async (status) => {
    vi.stubEnv("AZURE_SPEECH_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ RecognitionStatus: status, DisplayText: "" }),
        ),
    );
    await expect(
      transcribeShortAudio(new Blob([wavFixture()])),
    ).rejects.toThrow("Áudio:");
  },
);
it.each([401, 403, 429])(
  "trata HTTP %s sem sugerir upgrade para S0",
  async (status) => {
    vi.stubEnv("AZURE_SPEECH_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response("secret provider body", { status })),
    );
    await expect(
      transcribeShortAudio(new Blob([wavFixture()])),
    ).rejects.toThrow(status === 429 ? "franquia" : "chave e a região");
  },
);
