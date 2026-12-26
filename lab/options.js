window.optionCleanups ??= 0;

export default {
  items: [
    "frame",
    "peak",
    "nav",
    (element) => {
      element.textContent = "From the options file";
      return () => window.optionCleanups++;
    },
  ],
};
