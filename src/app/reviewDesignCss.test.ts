/// <reference types="node" />
// vitest는 CSS를 비워서 가져오므로 파일을 직접 읽는다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import myList from '../pages/recruiting-evaluation/ui/MyEvaluationList.tsx?raw';
import managePage from '../pages/recruiting-evaluation/ui/EvaluationManagePage.tsx?raw';
import overview from '../pages/recruiting-evaluation/ui/ApplicantsOverview.tsx?raw';

const css = readFileSync(new URL('./styles/review-design.css', import.meta.url), 'utf8');

describe('서류 평가 화면 덮어쓰기 예외', () => {
  it('data-keep-color 요소는 바탕·테두리·모서리 덮어쓰기에서도 빠진다', () => {
    expect(css).toContain(".evaluation-page [class*='bg-']:not(:where([data-keep-color]))");
    expect(css).toContain(".evaluation-page [class*='border-']:not(:where([data-keep-color]))");
    expect(css).toMatch(
      /\.evaluation-page button\[data-keep-color\] \{\s*border-radius: var\(--radius-sm\);/,
    );
  });

  it('상세 창 제목 포커스 윤곽선에 간격을 두고, 값 없음 글자는 4.5:1 이상 색이다', () => {
    expect(css).toMatch(/\.evaluation-detail h2:focus-visible \{\s*outline-offset: 4px;/);
    expect(css).toMatch(/\.review-empty-value \{[^}]*color: #64748b;/);
  });

  it('목록 이름 칸은 줄바꿈하지 않고, 긴 이름은 말줄임으로 자르며 전체 이름을 title로 보인다', () => {
    for (const source of [myList, overview]) {
      expect(source).toContain('className="px-4 font-semibold truncate"');
      expect(source).toContain('title={applicant.name ?? undefined}');
    }
  });

  it('서류 평가 표 이름 칸은 6글자 이름이 들어가는 7단위(112px) 폭이고, 표 최소 너비가 그만큼 늘어난다', () => {
    expect(css).toMatch(
      /review-eval-table col:nth-child\(1\) \{\s*width: calc\(7 \* var\(--u\)\) !important;/,
    );
    expect(css).toMatch(/review-eval-table \{[^}]*min-width: calc\(69\.25 \* var\(--u\)\);/);
  });

  it('빠진 지원서 안내가 있어도 상세가 안내를 뺀 높이에 맞도록 세로 flex로 묶는다', () => {
    expect(managePage).toContain('<div className="flex h-full flex-col">');
    expect(managePage).toContain('<div className="mb-3 shrink-0">');
  });
});
