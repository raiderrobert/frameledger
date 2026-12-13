import { onMount } from "svelte";
import { beforeNavigate, afterNavigate } from "$app/navigation";
import { browser, dev } from "$app/env";
let current;
beforeNavigate(() => current?.navigation(false));
afterNavigate(() => current?.navigation(true));
onMount(() => {
  if (
    !browser ||
    !dev ||
    !import.meta.env.DEV ||
    !["B", "C"].includes(window.labMode)
  )
    return;
  let dead = false,
    detach;
  function clear() {
    detach?.();
    current?.dispose();
    current = detach = undefined;
  }
  function stop() {
    dead = true;
    clear();
    delete window.localMeter;
  }
  if (import.meta.hot) import.meta.hot.dispose(stop);
  void (async () => {
    const core = await import("/dist/index.js");
    const view =
      window.labMode === "C" ? await import("/dist/overlay.js") : null;
    if (dead) return;
    window.localMeter = {
      begin(n) {
        clear();
        current = core.start(n);
        detach = view?.attach(current);
        return current.origin;
      },
      finish() {
        const r = current.seal();
        clear();
        return r;
      },
      clear,
    };
    window.localMeter.begin();
  })();
  return stop;
});
