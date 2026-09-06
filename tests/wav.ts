export function wavFixture(seconds = 1, sampleRate = 16000, channels = 1) {
  const dataSize = Math.round(seconds * sampleRate * channels * 2);
  const bytes = new ArrayBuffer(44 + dataSize);
  const view = new DataView(bytes);
  const tag = (at: number, text: string) =>
    [...text].forEach((char, index) =>
      view.setUint8(at + index, char.charCodeAt(0)),
    );
  tag(0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, dataSize, true);
  return bytes;
}
