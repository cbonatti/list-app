import {
  prepareSpeechRecording,
  removePreparedRecording,
} from "../modules/speech-audio";
import { Id } from "../convex/_generated/dataModel";

export const MAX_RECORD_SECONDS = 59;
export const voiceFlagOn = process.env.EXPO_PUBLIC_VOICE !== "0";

export async function uploadRecording(
  uri: string,
  uploadUrl: string,
): Promise<Id<"_storage">> {
  const wavUri = await prepareSpeechRecording(uri);
  try {
    const fileRes = await fetch(wavUri);
    if (!fileRes.ok) throw new Error("Não consegui ler o áudio gravado");
    // Expo fetch overrides Content-Type with Blob.type, which can be empty
    // for file:// responses. Raw bytes preserve our explicit WAV header.
    const bytes = await fileRes.arrayBuffer();
    if (bytes.byteLength <= 44)
      throw new Error(
        "A gravação está vazia. Grave novamente antes de enviar.",
      );
    const uploaded = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: bytes,
    });
    if (!uploaded.ok) {
      const detail = await uploaded.text().catch(() => "");
      let message = "";
      try {
        const error = JSON.parse(detail) as {
          message?: unknown;
          code?: unknown;
        };
        if (typeof error.message === "string")
          message = error.message.slice(0, 300);
      } catch {
        // Proxies may return HTML instead of a Convex JSON error.
      }
      throw new Error(
        `Upload falhou (${uploaded.status})${message ? `: ${message}` : ""}`,
      );
    }
    const payload = (await uploaded.json()) as { storageId?: Id<"_storage"> };
    if (!payload.storageId) throw new Error("Upload sem storageId");
    return payload.storageId;
  } finally {
    await removePreparedRecording(wavUri).catch(() => undefined);
  }
}

export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
