import { useEffect, useRef, useState } from "react";

// Start the mutation only after React commits the render that skips the queries.
export function useListArchive({
  archive,
  clearCache,
  leave,
  onError,
}: {
  archive: () => Promise<unknown>;
  clearCache: () => Promise<unknown>;
  leave: () => void;
  onError: () => void;
}) {
  const [archiving, setArchiving] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (!archiving || started.current) return;
    started.current = true;
    void (async () => {
      try {
        await archive();
      } catch {
        started.current = false;
        setArchiving(false);
        onError();
        return;
      }
      // Cache failure cannot undo a successful archive or leave the screen open.
      try {
        await clearCache();
      } catch {
        /* The home also prunes archived lists. */
      }
      leave();
    })();
  }, [archiving, archive, clearCache, leave, onError]);
  return { archiving, startArchive: () => setArchiving(true) };
}
