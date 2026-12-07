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
    if (/[.,;:!…。！，；：！\p{Pi}\p{Pf}]/u.test(character)) end--;
    else if (character in balance && balance[character] < 0) {
      balance[character]++;
      end--;
    } else if (/\p{Pe}/u.test(character) && !(character in balance)) end--;
    else break;
  }
  return candidate.slice(0, end);
}

function trimKoreanSuffix(candidate: string): string {
  const authorityStart = candidate.indexOf('://') + 3;
  const remainder = candidate.slice(authorityStart);
  const pathStart = remainder.search(/[/?#]/u);
  const authority = pathStart < 0 ? remainder : remainder.slice(0, pathStart);
  // 영문 주소에 붙은 조사를 제외함. 한글로 시작하는 도메인은 유지함.
  const hostSuffix = authority.search(/[a-z\d]\p{Script=Hangul}/iu);
  if (hostSuffix >= 0) return candidate.slice(0, authorityStart + hostSuffix + 1);
  if (pathStart >= 0) {
    const suffix = remainder.slice(pathStart).search(/\p{Script=Hangul}/u);
    if (suffix >= 0) return candidate.slice(0, authorityStart + pathStart + suffix);
  }
  return candidate;
}

/** HTTP·HTTPS 주소만 분리함. 모든 조각을 이어 붙이면 원문과 같음. */
export function splitAnswerLinks(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/https?:\/\/(?:(?!https?:\/\/)[^\s<>"'`\\\p{Cc}])+/giu)) {
    const start = match.index;
    if (start > 0 && /[\w/@]/u.test(text[start - 1])) continue;
    if (text[start - 1] === ':') {
      let prefixStart = start - 2;
      while (prefixStart >= 0 && /[a-z\d+.-]/iu.test(text[prefixStart])) prefixStart--;
      if (/^[a-z][a-z\d+.-]*:$/iu.test(text.slice(prefixStart + 1, start))) continue;
    }
    const candidate = trimUrlEnd(trimKoreanSuffix(match[0]));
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
