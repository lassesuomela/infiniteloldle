import "@testing-library/jest-dom";

// jsdom has none, and react-tooltip needs it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
