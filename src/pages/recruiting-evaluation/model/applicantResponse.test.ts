import { describe, expect, it } from 'vitest';

import { summaryOf } from '@/test/fakeRecruitmentApi';

import { checkApplicantResponses, InvalidResponseError } from './applicantResponse';

const evaluation = {
  id: 1,
  pass_count: 1,
  hold_count: 0,
  fail_count: 0,
  total_score: 5,
  final_decision: 'PENDING',
  my_decision: null,
};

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
  });

  it('배열이 아니거나 id가 없는 구조 오류는 InvalidResponseError', () => {
    expect(() => check({ items: [] }, [])).toThrow(InvalidResponseError);
    expect(() => check([{ name: '이름만' }], [])).toThrow(InvalidResponseError);
    expect(() => check([summaryOf(1)], null)).toThrow(InvalidResponseError);
  });
});
