export function frameledger(layout = "src/routes/+layout.svelte") {
  let target: string | undefined;
  return {
    name: "frameledger-local",
    apply: "serve" as const,
    enforce: "pre" as const,
    configResolved(config: { root: string; env?: Record<string, unknown> }) {
      target =
        config.env && config.env.VITE_LOCAL_METER !== "1"
          ? undefined
          : config.root + "/" + layout;
    },
    transform(code: string, id: string) {
      if (id !== target || code.includes("import {onMount as __flMount}"))
        return;
      const tag = /<script(?:\s+lang=["'](?:ts|js)["'])?\s*>/;
      if (!tag.test(code))
        throw Error(
          "Frameledger requires an instance script in the root layout",
        );
      return code.replace(
        tag,
        (open) =>
          open +
          `
import {onMount as __flMount} from 'svelte'
import {beforeNavigate as __flBefore,afterNavigate as __flAfter} from '$app/navigation'
import {browser as __flBrowser,dev as __flDev} from '$app/env'
let __flMeter
__flBefore(()=>__flMeter?.navigation(false))
__flAfter(()=>__flMeter?.navigation(true))
__flMount(()=>{
if(!__flBrowser||!__flDev||!import.meta.env.DEV||import.meta.env.VITE_LOCAL_METER!=='1')return
let dead=false,detach
function stop(){dead=true;detach?.();__flMeter?.dispose();__flMeter=detach=undefined}
if(import.meta.hot)import.meta.hot.dispose(stop)
void Promise.all([import('frameledger'),import('frameledger/overlay')]).then(([core,view])=>{
if(dead)return
__flMeter=core.start()
detach=view.attach(__flMeter)
})
return stop
})
`,
      );
    },
  };
}
