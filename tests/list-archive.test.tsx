import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLayoutEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useListArchive } from "../lib/use-list-archive";
let root: ReactTestRenderer;
let control: ReturnType<typeof useListArchive>;
let subscribed: boolean;
const archive = vi.fn();
const clearCache = vi.fn();
const leave = vi.fn();
const onError = vi.fn();
function Screen() {
  control = useListArchive({ archive, clearCache, leave, onError });
  useLayoutEffect(() => {
    subscribed = !control.archiving;
  });
  return null;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  archive.mockReset().mockImplementation(async () => {
    expect(subscribed).toBe(false);
  });
  clearCache.mockReset().mockResolvedValue(undefined);
  leave.mockReset();
  onError.mockReset();
  await act(async () => {
    root = create(<Screen />);
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
it("archives only after subscriptions are suspended, despite repeated confirmation", async () => {
  expect(subscribed).toBe(true);
  await act(async () => {
    control.startArchive();
    control.startArchive();
  });
  expect(archive).toHaveBeenCalledOnce();
  expect(clearCache).toHaveBeenCalledOnce();
  expect(leave).toHaveBeenCalledOnce();
  expect(subscribed).toBe(false);
});
it("leaves after successful archive even if removing the snapshot fails", async () => {
  clearCache.mockRejectedValue(new Error("Disk error"));
  await act(async () => {
    control.startArchive();
  });
  expect(leave).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
  expect(subscribed).toBe(false);
});
it("restores queries after a failed archive and permits retry", async () => {
  archive.mockRejectedValueOnce(new Error("Offline"));
  await act(async () => {
    control.startArchive();
  });
  expect(subscribed).toBe(true);
  expect(onError).toHaveBeenCalledOnce();
  expect(clearCache).not.toHaveBeenCalled();
  expect(leave).not.toHaveBeenCalled();
  await act(async () => {
    control.startArchive();
  });
  expect(archive).toHaveBeenCalledTimes(2);
  expect(leave).toHaveBeenCalledOnce();
});
