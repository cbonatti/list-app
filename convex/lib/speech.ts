// Azure Short Audio accepts PCM WAV, 16 kHz, mono, 16-bit, up to 60 seconds.
export const MAX_SPEECH_BYTES = 2_000_000;
export const SPEECH_CONTENT_TYPE =
  "audio/wav; codecs=audio/pcm; samplerate=16000";
const RECOGNITION_PATH =
  "/speech/recognition/conversation/cognitiveservices/v1";

export function speechUrl(region = "eastus", configuredEndpoint?: string) {
  if (!/^[a-z0-9-]+$/.test(region)) throw new Error("Azure: região inválida.");
  const url = new URL(
    configuredEndpoint || `https://${region}.stt.speech.microsoft.com`,
  );
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new Error("Azure: endpoint inválido.");
  const portal = url.hostname.match(
    /^([a-z0-9-]+)\.api\.cognitive\.microsoft\.com$/,
  );
  if (portal) {
    // The portal's general endpoint is not the regional short-audio endpoint.
    url.hostname = `${portal[1]}.stt.speech.microsoft.com`;
    url.pathname = RECOGNITION_PATH;
  } else if (/^[a-z0-9-]+\.stt\.speech\.microsoft\.com$/.test(url.hostname)) {
    url.pathname = RECOGNITION_PATH;
  } else if (/^[a-z0-9-]+\.cognitiveservices\.azure\.com$/.test(url.hostname)) {
    url.pathname = `/stt${RECOGNITION_PATH}`;
  } else throw new Error("Azure: use um endpoint do recurso Speech.");
  url.search = "";
  url.hash = "";
  url.searchParams.set("language", "pt-BR");
  url.searchParams.set("format", "simple");
  url.searchParams.set("profanity", "raw");
  return url.toString();
}

export function validateSpeechWav(buffer: ArrayBuffer) {
  const invalid = () =>
    new Error(
      "Áudio: formato incompatível. Grave novamente com a versão atual do app.",
    );
  if (buffer.byteLength < 44 || buffer.byteLength > MAX_SPEECH_BYTES)
    throw invalid();
  const view = new DataView(buffer);
  const tag = (offset: number) =>
    String.fromCharCode(...new Uint8Array(buffer, offset, 4));
  if (
    tag(0) !== "RIFF" ||
    tag(8) !== "WAVE" ||
    view.getUint32(4, true) + 8 !== buffer.byteLength
  )
    throw invalid();
  let hasFormat = false;
  let dataSize = 0;
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const name = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > buffer.byteLength) throw invalid();
    if (name === "fmt ") {
      if (
        hasFormat ||
        size < 16 ||
        view.getUint16(start, true) !== 1 ||
        view.getUint16(start + 2, true) !== 1 ||
        view.getUint32(start + 4, true) !== 16000 ||
        view.getUint32(start + 8, true) !== 32000 ||
        view.getUint16(start + 12, true) !== 2 ||
        view.getUint16(start + 14, true) !== 16
      )
        throw invalid();
      hasFormat = true;
    }
    if (name === "data") {
      if (dataSize || size === 0 || size % 2 !== 0) throw invalid();
      dataSize = size;
    }
    offset = start + size + (size % 2);
  }
  if (offset !== buffer.byteLength || !hasFormat || !dataSize) throw invalid();
  if (dataSize > 16000 * 2 * 60)
    throw new Error("Áudio: a gravação deve ter no máximo 60 segundos.");
  return dataSize / 32000;
}

export async function transcribeShortAudio(blob: Blob) {
  const key = process.env.AZURE_SPEECH_KEY;
  if (!key) throw new Error("AZURE_SPEECH_KEY ausente");
  const bytes = await blob.arrayBuffer();
  validateSpeechWav(bytes);
  const url = speechUrl(
    process.env.AZURE_SPEECH_REGION || "eastus",
    process.env.AZURE_SPEECH_ENDPOINT,
  );
  const controller = new AbortController();
  // A real-time recognizer may take the duration of the recording to respond.
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": SPEECH_CONTENT_TYPE,
        Accept: "application/json",
      },
      body: bytes,
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403)
      throw new Error("Azure: confira a chave e a região do recurso Speech.");
    if (response.status === 429)
      throw new Error(
        "Azure: a transcrição está ocupada ou a franquia foi atingida. Tente depois ou adicione os itens na mão.",
      );
    if (!response.ok) throw new Error(`Azure HTTP ${response.status}`);
    const result = (await response.json()) as {
      RecognitionStatus?: string;
      DisplayText?: string;
    };
    if (
      result.RecognitionStatus === "InitialSilenceTimeout" ||
      result.RecognitionStatus === "NoMatch"
    ) {
      throw new Error(
        "Áudio: não consegui entender a fala. Grave novamente, mais perto do microfone.",
      );
    }
    if (result.RecognitionStatus === "BabbleTimeout")
      throw new Error(
        "Áudio: há muito ruído na gravação. Tente em um lugar mais silencioso.",
      );
    if (
      result.RecognitionStatus !== "Success" ||
      typeof result.DisplayText !== "string" ||
      !result.DisplayText.trim()
    )
      throw new Error(
        "Áudio: não consegui transcrever a gravação. Tente novamente.",
      );
    return result.DisplayText.trim();
  } finally {
    clearTimeout(timer);
  }
}
