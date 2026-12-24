// __root.tsx가 이 함수의 소스를 <head>에 인라인해 첫 페인트 전에 실행한다(다크 모드에서
// 흰 화면이 번쩍이지 않도록). 그래서 함수 밖의 값을 참조하면 안 된다.
export function applyTheme(): void {
  const stored = localStorage.getItem("theme");
  const isDark =
    stored === "dark" ||
    (stored !== "light" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", isDark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", isDark ? "#000000" : "#f2f2f7");
}
