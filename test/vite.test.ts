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
