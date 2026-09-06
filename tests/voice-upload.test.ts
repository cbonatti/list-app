import { afterEach, expect, it, vi } from "vitest";
const native = vi.hoisted(() => ({
  prepareSpeechRecording: vi.fn().mockResolvedValue("file:///prepared.wav"),
  removePreparedRecording: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../modules/speech-audio", () => native);
import { uploadRecording } from "../lib/voice";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("uploads the original bytes with a WAV header even when the local file has no MIME type", async () => {
  const bytes = new Uint8Array(100);
  bytes.set([82, 73, 70, 70]);
  const localFile = new Blob([bytes]);
  expect(localFile.type).toBe("");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(localFile))
    .mockResolvedValueOnce(Response.json({ storageId: "stored-audio" }));
  vi.stubGlobal("fetch", fetch);
  await expect(
    uploadRecording("file:///original.m4a", "https://upload.example"),
  ).resolves.toBe("stored-audio");
  const request = fetch.mock.calls[1][1];
  expect(request.headers["Content-Type"]).toBe("audio/wav");
  expect(request.body).toBeInstanceOf(ArrayBuffer);
  expect(new Uint8Array(request.body)).toEqual(bytes);
  expect(native.removePreparedRecording).toHaveBeenCalledWith(
    "file:///prepared.wav",
  );
});
it("reports the server error and removes the temporary WAV after a failed upload", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(100)))
      .mockResolvedValueOnce(
        Response.json(
          { code: "InvalidHeader", message: "Invalid Content-Type" },
          { status: 400 },
        ),
      ),
  );
  await expect(
    uploadRecording("file:///original", "https://upload.example"),
  ).rejects.toThrow("Upload falhou (400): Invalid Content-Type");
  expect(native.removePreparedRecording).toHaveBeenCalledOnce();
});
it("rejects an empty recording before sending it", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(new Uint8Array(44)));
  vi.stubGlobal("fetch", fetch);
  await expect(
    uploadRecording("file:///original", "https://upload.example"),
  ).rejects.toThrow("gravação está vazia");
  expect(fetch).toHaveBeenCalledOnce();
  expect(native.removePreparedRecording).toHaveBeenCalledOnce();
});
it("keeps the HTTP status when the server returns an HTML error", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(100)))
      .mockResolvedValueOnce(
        new Response("<html>Bad gateway</html>", { status: 502 }),
      ),
  );
  await expect(
    uploadRecording("file:///original", "https://upload.example"),
  ).rejects.toThrow("Upload falhou (502)");
});
