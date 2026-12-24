// 공유 시트와 클립보드는 "제목 https://…"처럼 링크를 문장에 섞어 넘기는 일이 많다.
export function extractUrl(text: string): string | null {
  return text.match(/https?:\/\/\S+/i)?.[0] ?? null;
}
