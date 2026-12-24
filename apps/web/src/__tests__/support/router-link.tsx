// 라우터 없이 화면만 렌더링하는 테스트에서 Link 대신 쓴다. 실제처럼 params와 search로 href를 만든다.
export function RouterLink({
  to,
  params = {},
  search = {},
  ...props
}: React.ComponentProps<"a"> & {
  to: string;
  params?: Record<string, string>;
  search?: Record<string, string>;
}) {
  const path = to.replace(/\$(\w+)/g, (_, name: string) => params[name] ?? "");
  const query = new URLSearchParams(search).toString();
  return <a {...props} href={query ? `${path}?${query}` : path} />;
}
