import { describe, expect, it } from 'vitest';

import { summaryOf } from '@/test/fakeRecruitmentApi';

import {
  checkApplicantResponses,
  InvalidResponseError,
  skippedIdsVisibleTo,
} from './applicantResponse';

const evaluation = {
  id: 1,
  pass_count: 1,
  hold_count: 0,
  fail_count: 0,
  total_score: 5,
  final_decision: 'PENDING',
  my_decision: null,
};

describe('빠진 지원서의 부문별 거르기', () => {
  const bad = (id: number, track: string | null) =>
    ({ ...summaryOf(id), status: 'WITHDRAWN', track }) as never;
  const skipped = checkApplicantResponses(
    [bad(1, 'ENGINEERING'), bad(2, 'ANALYSIS'), bad(3, 'UNKNOWN'), bad(4, null)],
    [],
  ).skipped;

  it('빠진 건의 id와 부문을 돌려주고 모르는 부문은 null로 둔다', () => {
    expect(skipped).toEqual([
      { id: 1, track: 'ENGINEERING' },
      { id: 2, track: 'ANALYSIS' },
      { id: 3, track: null },
      { id: 4, track: null },
    ]);
  });

  it('볼 수 있는 부문의 건과 부문을 모르는 건만 남긴다', () => {
    expect(skippedIdsVisibleTo(skipped, ['ENGINEERING'])).toEqual([1, 3, 4]);
    // 볼 수 있는 부문이 없으면 부문을 모르는 건만 남는다.
    expect(skippedIdsVisibleTo(skipped, [])).toEqual([3, 4]);
  });
});

describe('지원자 목록 응답 검증', () => {
  const check = (summaries: unknown, evaluations: unknown) =>
    checkApplicantResponses(summaries as never[], evaluations as never[]);

  it('아는 값이면 모두 남긴다(임시저장의 빈 부문·빈 전공 포함)', () => {
    const result = check(
      [
        summaryOf(1),
        summaryOf(2, { status: 'DRAFT', track: null as never, major: null }),
        summaryOf(3, { minor_double_major: ['경영학', null] }),
      ],
      [evaluation],
    );
    expect(result.summaries).toHaveLength(3);
    expect(result.skipped.map((item) => item.id)).toEqual([]);
  });

  it('한 건의 값만 이상하면 그 건만 빼고 나머지는 남긴다', () => {
    const cases: [string, unknown, unknown][] = [
      ['모르는 상태', { ...summaryOf(1), status: 'WITHDRAWN' }, evaluation],
      ['모르는 부문(ALL 포함)', { ...summaryOf(1), track: 'ALL' }, evaluation],
      ['제출했는데 빈 부문', { ...summaryOf(1), track: null }, evaluation],
      ['숫자 전화번호', { ...summaryOf(1), phone: 1012345678 }, evaluation],
      ['숫자 이메일', { ...summaryOf(1), email: 1 }, evaluation],
      ['배열이 아닌 복수전공', { ...summaryOf(1), minor_double_major: '경영학' }, evaluation],
      ['모르는 최종 판정', summaryOf(1), { ...evaluation, final_decision: 'MAYBE' }],
      ['모르는 내 판정', summaryOf(1), { ...evaluation, my_decision: 'MAYBE' }],
      ['글자 점수', summaryOf(1), { ...evaluation, total_score: '5' }],
    ];
    for (const [name, badSummary, badEvaluation] of cases) {
      const result = check([badSummary, summaryOf(2)], [badEvaluation, { ...evaluation, id: 2 }]);
      expect(
        result.summaries.map((item) => (item as { id: number }).id),
        name,
      ).toEqual([2]);
      // 집계만 남으면 판정이 잘못 보이므로 같은 id의 집계도 뺀다.
      expect(
        result.evaluations.map((item) => (item as { id: number }).id),
        name,
      ).toEqual([2]);
      // 서비스운영팀이 찾을 수 있게 뺀 지원서 id를 돌려준다.
      expect(
        result.skipped.map((item) => item.id),
        name,
      ).toEqual([1]);
    }
  });

  it('배열이 아니거나 id가 없는 구조 오류는 InvalidResponseError', () => {
    expect(() => check({ items: [] }, [])).toThrow(InvalidResponseError);
    expect(() => check([{ name: '이름만' }], [])).toThrow(InvalidResponseError);
    expect(() => check([summaryOf(1)], null)).toThrow(InvalidResponseError);
  });
});
