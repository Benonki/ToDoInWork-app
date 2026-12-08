import { useCallback, useEffect, useState } from "react";

export default function useRemoteData(loader) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await loader(controller.signal);
        if (!controller.signal.aborted) setResult({ loader, version, data, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ loader, version, data: null, error: error.message || "Nie udało się pobrać danych." });
        }
      }
    }
    load();
    return () => controller.abort();
  }, [loader, version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const current = result?.loader === loader && result?.version === version;
  return { data: current ? result.data : null, error: current ? result.error : "", loading: !current, reload };
}
