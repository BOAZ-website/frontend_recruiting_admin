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
    ['https://예시.한국/경험', ['https://예시.한국/경험']],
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
