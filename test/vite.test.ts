import { expect, it } from "vitest";
import { frameledger } from "../src/vite.js";

it("leaves the layout untouched without explicit dev opt-in", () => {
  const plugin = frameledger();
  for (const flag of [undefined, "0", "true"]) {
    plugin.configResolved({ root: "/app", env: { VITE_LOCAL_METER: flag } });
    expect(
      plugin.transform("<main />", "/app/src/routes/+layout.svelte"),
    ).toBeUndefined();
  }
});

it("requires the resolved opt-in on every adapter configuration", () => {
  const plugin = frameledger("custom/+layout.svelte");
  const file = "/app/custom/+layout.svelte";
  const code = "<script></script>";
  plugin.configResolved({ root: "/app" });
  expect(plugin.transform(code, file)).toBeUndefined();
  plugin.configResolved({ root: "/app", env: { VITE_LOCAL_METER: "1" } });
  expect(plugin.transform(code, file)).toBeDefined();
  plugin.configResolved({ root: "/app" });
  expect(plugin.transform(code, file)).toBeUndefined();
});

it("loads the options file from the project", () => {
  const file = "/app/src/routes/+layout.svelte";
  const config = { root: "/app", env: { VITE_LOCAL_METER: "1" } };
  for (const options of ["src/toolbar.ts", "./src/toolbar.ts"]) {
    const plugin = frameledger({ options });
    plugin.configResolved(config);
    expect(plugin.transform("<script></script>", file)).toContain(
      'import("/src/toolbar.ts")',
    );
  }
});

it("injects one meter when a shared config registers the plugin twice", () => {
  const file = "/app/src/routes/+layout.svelte";
  const config = { root: "/app", env: { VITE_LOCAL_METER: "1" } };
  const first = frameledger(),
    second = frameledger();
  first.configResolved(config);
  second.configResolved(config);
  const transformed = first.transform('<script lang="ts"></script>', file);
  expect(transformed).toBeDefined();
  expect(second.transform(transformed!, file)).toBeUndefined();
});
