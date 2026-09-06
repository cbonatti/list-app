import {
  RecordingPresets,
  IOSOutputFormat,
  type RecordingOptions,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { colors } from "../lib/theme";
import { formatClock, MAX_RECORD_SECONDS } from "../lib/voice";

const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16_000,
  numberOfChannels: 1,
  bitRate: 64_000,
  ios: {
    ...RecordingPresets.HIGH_QUALITY.ios,
    extension: ".wav",
    outputFormat: IOSOutputFormat.LINEARPCM,
    sampleRate: 16_000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};

export function RecorderButton({
  busy,
  onRecorded,
}: {
  busy?: boolean;
  onRecorded: (uri: string) => Promise<void>;
}) {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 200);
  const sent = useRef(false);
  const transitioning = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const wasRecording = useRef(false);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (state.isRecording) {
      wasRecording.current = true;
      if (state.durationMillis >= MAX_RECORD_SECONDS * 1000) {
        finish().catch(() => undefined);
      }
      return;
    }
    if (wasRecording.current && recorder.uri && !sent.current) {
      wasRecording.current = false;
      finish().catch(() => undefined);
    }
  }, [state.durationMillis, state.isRecording]);

  async function start() {
    if (transitioning.current || busy) return;
    transitioning.current = true;
    setPreparing(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Microfone",
          "Libere o microfone nas configurações para ditar a lista.",
        );
        return;
      }
      sent.current = false;
      wasRecording.current = false;
      await recorder.prepareToRecordAsync(OPTIONS);
      recorder.record({ forDuration: MAX_RECORD_SECONDS });
    } catch {
      Alert.alert(
        "Áudio",
        "Não foi possível iniciar a gravação. Tente novamente.",
      );
    } finally {
      transitioning.current = false;
      setPreparing(false);
    }
  }

  async function finish() {
    if (transitioning.current || sent.current) return;
    transitioning.current = true;
    setStopping(true);
    try {
      // The React polling snapshot may be up to 200ms behind the native recorder.
      if (recorder.isRecording) await recorder.stop();
      const uri = recorder.uri;
      if (!uri) {
        Alert.alert("Áudio", "A gravação veio vazia. Tente novamente.");
        return;
      }
      sent.current = true;
      wasRecording.current = false;
      await onRecorded(uri);
    } catch {
      Alert.alert("Áudio", "Não foi possível finalizar a gravação.");
    } finally {
      transitioning.current = false;
      setStopping(false);
    }
  }

  if (stopping || busy) {
    return (
      <Pressable
        disabled
        style={[styles.button, styles.idle, styles.disabled]}
        accessibilityRole="button"
        accessibilityState={{ disabled: true, busy: true }}
      >
        <Text style={styles.idleText}>
          {busy ? "Enviando…" : "Finalizando gravação…"}
        </Text>
      </Pressable>
    );
  }

  if (state.isRecording) {
    return (
      <Pressable onPress={finish} style={[styles.button, styles.live]}>
        <Text style={styles.liveText}>
          Parar · {formatClock(state.durationMillis)}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={start}
      disabled={busy || preparing}
      style={[styles.button, styles.idle, busy && styles.disabled]}
    >
      <Text style={styles.idleText}>
        {busy
          ? "Enviando…"
          : preparing
            ? "Preparando…"
            : `Falar · até ${MAX_RECORD_SECONDS}s`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    marginTop: 12,
    paddingVertical: 14,
    alignItems: "center",
    borderRadius: 10,
  },
  idle: {
    backgroundColor: colors.ink,
  },
  live: {
    backgroundColor: colors.tomato,
  },
  disabled: {
    opacity: 0.45,
  },
  idleText: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.cream,
  },
  liveText: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.white,
  },
});
