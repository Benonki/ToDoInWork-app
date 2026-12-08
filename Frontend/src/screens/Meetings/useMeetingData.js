import { useState, useEffect, useCallback, useRef } from "react";
export default function useMeetingData(loader, interval = 0) {
  const [state, setState] = useState({ loader: null, data: null, error: "", loading: true });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(v => v + 1), []);
  const request = useRef(0);
  useEffect(() => {
    let controller;
    let stopped = false;
    async function load() {
      if (controller) return;
      controller = new AbortController();
      const current = controller;
      const id = ++request.current;
      try {
        const data = await loader(current.signal);
        if (!stopped && id === request.current) setState({ loader, data, error: "", loading: false });
      } catch (error) {
        if (!stopped && id === request.current) setState(s => ({ loader, data: s.loader === loader ? s.data : null, error: error.message, loading: false }));
      } finally { controller = null; }
    }
    load();
    const timer = interval ? setInterval(load, interval) : null;
    return () => { stopped = true; controller?.abort(); if (timer) clearInterval(timer); };
  }, [loader, version, interval]);
  return { ...(state.loader === loader ? state : { data: null, error: "", loading: true }), refresh };
}