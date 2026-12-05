export const INVALID_APPLICANTS_MESSAGE = '지원자 정보를 불러오지 못했습니다.';
/** 403 안내. 목록 403과 서류 평가 권한 없는 계정(MASTER) 화면이 함께 쓴다. */
export const FORBIDDEN_MESSAGE =
  '볼 수 있는 권한이 없습니다. 권한이 필요하면 서비스운영팀에 요청해 주세요.';

/** 응답 모양이 이 화면이 아는 것과 다를 때 던진다. */
export class InvalidResponseError extends Error {
  constructor() {
    super(INVALID_APPLICANTS_MESSAGE);
    this.name = 'InvalidResponseError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** 구조 검사: 배열이고 모든 항목이 숫자 id를 가진 객체인지. */
const isIdList = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.id === 'number');

/** 응답 일부를 제외하지 않고, 검증 실패를 목록 불러오기 실패로 처리함. */
export function checkApplicantResponses<S, E>(
  summaries: S[],
  evaluations: E[],
): { summaries: S[]; evaluations: E[] } {
  const rawSummaries: unknown = summaries;
  const rawEvaluations: unknown = evaluations;
  if (!isIdList(rawSummaries) || !isIdList(rawEvaluations)) {
    throw new InvalidResponseError();
  }
  return { summaries, evaluations };
}
