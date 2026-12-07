import { describe, expect, it } from 'vitest';

import { splitAnswerLinks } from './answerLinks';

describe('답변 URL 분리', () => {
  it.each([
    ['', []],
    ['일반 답변\n둘째 줄', []],
    ['https://example.com', ['https://example.com']],
    ['자료:https://example.com', ['https://example.com']],
    ['HTTP://example.com HTTPS://example.org', ['HTTP://example.com', 'HTTPS://example.org']],
    ['참고(https://example.com/a_(b)). 다음', ['https://example.com/a_(b)']],
    [
      '[https://example.com/a] {https://example.org/b}',
      ['https://example.com/a', 'https://example.org/b'],
    ],
    [
      '주소: https://example.com/a,\nhttps://example.org/b!',
      ['https://example.com/a', 'https://example.org/b'],
    ],
    ['https://example.com/?q=a%20b&lang=ko#work', ['https://example.com/?q=a%20b&lang=ko#work']],
    ['https://예시.한국', ['https://예시.한국']],
    ['블로그 https://example.com/blog에 회고를', ['https://example.com/blog']],
    ['깃허브(https://github.com/boaz)에 올렸습니다', ['https://github.com/boaz']],
    ['“https://example.org/quoted”', ['https://example.org/quoted']],
    ['https://example.com/path…', ['https://example.com/path']],
    ['https://example.com에 올렸습니다', ['https://example.com']],
    ['https://example.com/?q=경험', ['https://example.com/?q=']],
    ['https://example.com/#경험', ['https://example.com/#']],
    ['https://example.com/경험', ['https://example.com/']],
    ['https://example.com/%EA%B2%BD%ED%97%98', ['https://example.com/%EA%B2%BD%ED%97%98']],
    ['https://a.com/x,https://b.com', ['https://a.com/x', 'https://b.com']],
    ['https://a.com/x，https://b.com', ['https://a.com/x', 'https://b.com']],
    ['https://example.com https://example.com', ['https://example.com', 'https://example.com']],
    ['ftp://example.com javascript:alert(1) data:text/plain,a www.example.com', []],
    ['https:// http://? https://[broken', []],
    ['ftp://https://example.com javascript:https://example.com', []],
    ['<script>alert(1)</script> "https://example.com"', ['https://example.com']],
  ])('원문과 URL 경계를 보존함: %s', (answer, urls) => {
    const parts = splitAnswerLinks(answer as string);
    expect(parts.map((part) => part.text).join('')).toBe(answer);
    expect(parts.flatMap((part) => (part.href ? [part.href] : []))).toEqual(urls);
  });
});
