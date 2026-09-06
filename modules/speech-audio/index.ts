import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

type SpeechAudio = {
  toWav(uri: string): Promise<string>;
  removeWav(uri: string): Promise<void>;
};
const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<SpeechAudio>("SpeechAudio")
    : null;
export async function prepareSpeechRecording(uri: string) {
  if (Platform.OS === "ios") return uri;
  if (Platform.OS !== "android")
    throw new Error("A gravação por voz está disponível no Android e iOS.");
  if (!native)
    throw new Error(
      "Instale o novo build do app para gravar no formato compatível com Azure Free.",
    );
  return native.toWav(uri);
}
export async function removePreparedRecording(uri: string) {
  if (Platform.OS === "android") await native?.removeWav(uri);
}
