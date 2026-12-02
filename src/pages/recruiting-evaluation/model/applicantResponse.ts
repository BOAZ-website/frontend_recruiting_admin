/**
 * 지원자 목록 응답(REC-ADMIN-13·14) 검사.
 *   · 배열이 아니거나 id가 없는 등 구조가 틀리면 '지원자 정보를 불러오지 못했습니다.'로 알린다(다시 읽어도 같아 저절로 다시 읽지 않는다).
 *   · 한 건의 값만 이상하면(모르는 상태·부문·판정, 그리다 깨질 필드 모양, 제출했는데 부문이 빈 지원서) 그 건만 빼고 나머지는 그린다.
 *     뺀 건수는 화면 위에 알려 평가에서 조용히 빠지지 않게 한다. 한 건 때문에 평가자 전원이 막히지 않게 하기 위해서다.
 */
import type { EvaluationDecision, TrackType } from './types';

export const INVALID_APPLICANTS_MESSAGE = '지원자 정보를 불러오지 못했습니다.';

/** 응답 모양이 이 화면이 아는 것과 다를 때 던진다. */
export class InvalidResponseError extends Error {
  constructor() {
    super(INVALID_APPLICANTS_MESSAGE);
    this.name = 'InvalidResponseError';
  }
}

const STATUSES: readonly unknown[] = ['DRAFT', 'SUBMITTED'];
const TRACKS: readonly unknown[] = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];
const DECISIONS: readonly unknown[] = [
  'PASS',
  'HOLD',
  'FAIL',
  'PENDING',
] satisfies EvaluationDecision[];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isNullableString = (value: unknown) => value === null || typeof value === 'string';

/** 구조 검사: 배열이고 모든 항목이 숫자 id를 가진 객체인지. */
const isIdList = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.id === 'number');

function isSummary(value: Record<string, unknown>): boolean {
  return (
    STATUSES.includes(value.status) &&
    // 부문은 임시저장에서만 비어 있을 수 있다. 제출했는데 비면 어느 부문 목록에도 나오지 않아 평가에서 빠진다.
    (TRACKS.includes(value.track) || (value.track === null && value.status === 'DRAFT')) &&
    // 화면이 글자 메서드(검색 toLowerCase, 전화번호 replace)를 부르는 필드는 글자이거나 비어 있어야 한다.
    ['name', 'email', 'phone', 'university', 'major'].every((field) =>
      isNullableString(value[field]),
    ) &&
    (value.minor_double_major == null || Array.isArray(value.minor_double_major))
  );
}

function isEvaluation(value: Record<string, unknown>): boolean {
  return (
    ['pass_count', 'hold_count', 'fail_count', 'total_score'].every(
      (field) => typeof value[field] === 'number',
    ) &&
    DECISIONS.includes(value.final_decision) &&
    (value.my_decision === null || DECISIONS.includes(value.my_decision))
  );
}

export interface CheckedApplicantResponses<S, E> {
  summaries: S[];
  evaluations: E[];
  /** 값이 이상해 뺀 지원서. 비어 있지 않으면 화면이 id를 적어 알린다(서비스운영팀이 찾을 수 있게). */
  skipped: SkippedApplicant[];
}

/** 값이 이상해 목록에서 뺀 지원서. 부문을 알 수 없으면(비어 있거나 모르는 값) track은 null이다. */
export interface SkippedApplicant {
  id: number;
  track: TrackType | null;
}

/** 뺀 지원서 중 이 계정이 볼 수 있는 부문의 건과 부문을 알 수 없는 건의 id. 다른 부문 건은 알리지 않는다. */
export function skippedIdsVisibleTo(
  skipped: readonly SkippedApplicant[],
  visibleTracks: readonly TrackType[],
): number[] {
  return skipped
    .filter((item) => item.track === null || visibleTracks.includes(item.track))
    .map((item) => item.id);
}

/**
 * 지원서 요약과 평가 집계 응답을 검사한다. 구조가 틀리면 InvalidResponseError를 던지고,
 * 값이 이상한 지원서는 요약·집계 모두에서 빼고(집계만 빼면 판정이 '미정'으로 잘못 보인다) 그 수를 돌려준다.
 */
export function checkApplicantResponses<S, E>(
  summaries: S[],
  evaluations: E[],
): CheckedApplicantResponses<S, E> {
  // 타입은 서버 계약일 뿐이라 실제 값은 모르는 것으로 보고 검사한다.
  const rawSummaries: unknown = summaries;
  const rawEvaluations: unknown = evaluations;
  if (!isIdList(rawSummaries) || !isIdList(rawEvaluations)) throw new InvalidResponseError();
  const badIds = new Set<unknown>([
    ...rawSummaries.filter((item) => !isSummary(item)).map((item) => item.id),
    ...rawEvaluations.filter((item) => !isEvaluation(item)).map((item) => item.id),
  ]);
  const keep = (item: Record<string, unknown>) => !badIds.has(item.id);
  const keptSummaries = rawSummaries.filter(keep);
  return {
    summaries: keptSummaries as S[],
    evaluations: rawEvaluations.filter(keep) as E[],
    // id는 위 구조 검사로 숫자임이 확인된 값이라 그대로 보여도 된다.
    skipped: rawSummaries
      .filter((item) => !keep(item))
      .map((item) => ({
        id: item.id as number,
        track: TRACKS.includes(item.track) ? (item.track as TrackType) : null,
      })),
  };
}
