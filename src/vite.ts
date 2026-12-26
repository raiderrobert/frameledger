export interface PluginOptions {
  /** The root layout, relative to the project. The default is `src/routes/+layout.svelte`. */
  layout?: string;
  /** A file, relative to the project, whose default export is the toolbar's options. */
  options?: string;
}

/** Adds the toolbar to a SvelteKit app in local development. Pass a path to set only the layout. */
export function frameledger(settings: string | PluginOptions = {}) {
  const { layout = "src/routes/+layout.svelte", options } =
    typeof settings === "string" ? { layout: settings } : settings;
  const load = options
    ? `import(${JSON.stringify("/" + options.replace(/^\.?\//, ""))}).then(file=>file.default,error=>console.error("Frameledger could not load its options.",error))`
    : "undefined";
  let target: string | undefined;
  return {
    name: "frameledger-local",
    apply: "serve" as const,
    enforce: "pre" as const,
    configResolved(config: { root: string; env?: Record<string, unknown> }) {
      target =
        config.env?.VITE_LOCAL_METER === "1"
          ? config.root + "/" + layout
          : undefined;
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
void Promise.all([import('frameledger'),import('frameledger/overlay'),${load}]).then(([core,view,options])=>{
if(dead)return
__flMeter=core.start()
detach=view.attach(__flMeter,options)
})
return stop
})
`,
      );
    },
  };
}
