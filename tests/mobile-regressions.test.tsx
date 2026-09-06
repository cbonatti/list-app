import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mocks = vi.hoisted(() => ({
  clerk: { isLoaded: true, isSignedIn: false, userId: null as string | null },
  convex: { isLoading: false, isAuthenticated: false },
  ensureMe: vi.fn(),
  cache: vi.fn(),
  recorder: { isRecording: true, uri: "file:///recording.wav", stop: vi.fn() },
  recordingState: { isRecording: true, durationMillis: 1000 },
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => mocks.clerk }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => mocks.convex,
  useMutation: () => mocks.ensureMe,
}));
vi.mock("expo-router", () => ({ Redirect: "redirect", Stack: "stack" }));
vi.mock("react-native", () => ({
  View: "view",
  Text: "text",
  ActivityIndicator: "spinner",
  Pressable: "pressable",
  Alert: { alert: vi.fn() },
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock("../components/offline-access", () => ({ OfflineAccess: () => null }));
vi.mock("../components/ui", () => ({ Button: "button" }));
vi.mock("../lib/snapshot", () => ({ setCacheAccount: mocks.cache }));
vi.mock("../lib/voice", () => ({
  MAX_RECORD_SECONDS: 59,
  formatClock: () => "00:01",
}));
vi.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: { ios: {} } },
  IOSOutputFormat: { LINEARPCM: "pcm" },
  setAudioModeAsync: vi.fn().mockResolvedValue(undefined),
  requestRecordingPermissionsAsync: vi
    .fn()
    .mockResolvedValue({ granted: true }),
  useAudioRecorder: () => mocks.recorder,
  useAudioRecorderState: () => mocks.recordingState,
}));
import Index from "../app/index";
import AuthLayout from "../app/(auth)/_layout";
import AppLayout from "../app/(app)/_layout";
import { RecorderButton } from "../components/recorder";

let root: ReactTestRenderer;
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const find = (type: string) => root.root.findAll((node) => node.type === type);
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.clerk = { isLoaded: true, isSignedIn: false, userId: null };
  mocks.convex = { isLoading: false, isAuthenticated: false };
  mocks.ensureMe.mockReset().mockResolvedValue(undefined);
  mocks.cache.mockReset().mockResolvedValue(undefined);
  mocks.recorder.isRecording = true;
  mocks.recorder.stop.mockReset();
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("leaves the login layout when Clerk activates, even before Convex authenticates", async () => {
  await act(async () => {
    root = create(<AuthLayout />);
  });
  expect(find("stack")).toHaveLength(1);
  mocks.clerk = { isLoaded: true, isSignedIn: true, userId: "user-1" };
  await act(async () => root.update(<AuthLayout />));
  expect(find("redirect")[0].props.href).toBe("/(app)");
  await act(async () => root.update(<Index />));
  expect(find("redirect")[0].props.href).toBe("/(app)");
});
it("waits for Convex and profile setup without bouncing a signed-in user to login", async () => {
  mocks.clerk = { isLoaded: true, isSignedIn: true, userId: "user-1" };
  const profile = deferred();
  mocks.ensureMe.mockReturnValue(profile.promise);
  await act(async () => {
    root = create(<AppLayout />);
  });
  expect(find("redirect")).toHaveLength(0);
  expect(find("spinner")).toHaveLength(1);
  mocks.convex.isAuthenticated = true;
  await act(async () => root.update(<AppLayout />));
  expect(find("stack")).toHaveLength(0);
  await act(async () => {
    profile.resolve();
  });
  expect(find("stack")).toHaveLength(1);
  expect(mocks.cache).toHaveBeenCalledWith("user-1");
  mocks.clerk = { isLoaded: true, isSignedIn: false, userId: null };
  await act(async () => root.update(<AppLayout />));
  expect(find("redirect")[0].props.href).toBe("/(auth)/sign-in");
});
it("stops and uploads once on repeated taps, disabling the button until upload completes", async () => {
  const stop = deferred();
  const upload = deferred();
  mocks.recorder.stop.mockReturnValue(stop.promise);
  const onRecorded = vi.fn().mockReturnValue(upload.promise);
  await act(async () => {
    root = create(<RecorderButton onRecorded={onRecorded} />);
  });
  const onPress = find("pressable")[0].props.onPress;
  let first!: Promise<void>;
  await act(async () => {
    first = onPress();
    void onPress();
  });
  expect(mocks.recorder.stop).toHaveBeenCalledTimes(1);
  expect(find("pressable")[0].props.disabled).toBe(true);
  expect(onRecorded).not.toHaveBeenCalled();
  await act(async () => {
    mocks.recorder.isRecording = false;
    stop.resolve();
  });
  expect(onRecorded).toHaveBeenCalledExactlyOnceWith("file:///recording.wav");
  expect(find("pressable")[0].props.disabled).toBe(true);
  await act(async () => {
    upload.resolve();
    await first;
  });
  expect(onRecorded).toHaveBeenCalledTimes(1);
});
it("uses native recording status when the polled state is stale after automatic stop", async () => {
  mocks.recorder.isRecording = false;
  const onRecorded = vi.fn().mockResolvedValue(undefined);
  await act(async () => {
    root = create(<RecorderButton onRecorded={onRecorded} />);
  });
  await act(async () => {
    await find("pressable")[0].props.onPress();
  });
  expect(mocks.recorder.stop).not.toHaveBeenCalled();
  expect(onRecorded).toHaveBeenCalledExactlyOnceWith("file:///recording.wav");
});
