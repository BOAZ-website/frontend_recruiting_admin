export interface AnswerPart {
  text: string;
  href?: string;
}

function trimUrlEnd(candidate: string): string {
  const balance: Record<string, number> = { ')': 0, ']': 0, '}': 0 };
  const closing: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (const character of candidate) {
    if (closing[character]) balance[closing[character]]++;
    else if (character in balance) balance[character]--;
  }
  let end = candidate.length;
  while (end > 0) {
    const character = candidate[end - 1];
    if (/[.,;:!。！，；：！]/u.test(character)) end--;
    else if (character in balance && balance[character] < 0) {
      balance[character]++;
      end--;
    } else break;
  }
  return candidate.slice(0, end);
}

/** HTTP·HTTPS 주소만 분리함. 모든 조각을 이어 붙이면 원문과 같음. */
export function splitAnswerLinks(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`\\\p{Cc}]+/giu)) {
    const start = match.index;
    if (start > 0 && /[\w/@]/u.test(text[start - 1])) continue;
    if (text[start - 1] === ':') {
      let prefixStart = start - 2;
      while (prefixStart >= 0 && /[a-z\d+.-]/iu.test(text[prefixStart])) prefixStart--;
      if (/^[a-z][a-z\d+.-]*:$/iu.test(text.slice(prefixStart + 1, start))) continue;
    }
    const candidate = trimUrlEnd(match[0]);
    try {
      const url = new URL(candidate);
      if (!url.hostname || !['http:', 'https:'].includes(url.protocol)) continue;
    } catch {
      continue;
    }
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ text: candidate, href: candidate });
    cursor = start + candidate.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
