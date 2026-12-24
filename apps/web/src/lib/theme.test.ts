import { afterEach, expect, it, vi } from "vitest";
import { applyTheme } from "./theme";

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
  document.documentElement.className = "";
});

it.each([
  { stored: null, system: "dark", expected: true },
  { stored: null, system: "light", expected: false },
  { stored: "light", system: "dark", expected: false },
  { stored: "dark", system: "light", expected: true },
])("resolves stored $stored on a $system system", ({
  stored,
  system,
  expected,
}) => {
  document.head.innerHTML = '<meta name="theme-color" content="">';
  vi.stubGlobal("localStorage", { getItem: () => stored });
  vi.stubGlobal("matchMedia", () => ({ matches: system === "dark" }));

  // <head>에 인라인되는 형태 그대로 실행한다. 바깥 값을 참조하면 여기서 실패한다.
  new Function(`(${applyTheme})()`)();

  expect(document.documentElement.classList.contains("dark")).toBe(expected);
  expect(
    document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
  ).toBe(expected ? "#000000" : "#f2f2f7");
});
