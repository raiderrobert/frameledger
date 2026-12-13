import adapter from "@sveltejs/adapter-static";
export default {
  kit: {
    adapter: adapter(),
    version: { name: "fixture-v1" },
    files: { routes: "lab/routes", appTemplate: "lab/app.html" },
  },
};
