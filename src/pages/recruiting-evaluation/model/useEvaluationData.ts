import { useCallback, useEffect, useRef, useState } from 'react';

import * as recruitmentApi from '@/entities/recruitment/api/recruitmentApi';
import { ApiError } from '@/shared/api/client';

import { tableLayoutOf } from './applicantList';
import {
  checkApplicantResponses,
  InvalidResponseError,
  type SkippedApplicant,
} from './applicantResponse';
import { applyMyEvaluation } from './myEvaluationForm';
import type {
  ApplicantAnswerDto,
  ApplicantEvaluationDto,
  ApplicantEvaluationResponse,
  ApplicantSummaryDto,
  EvaluationDecision,
  EvaluatorDetailItem,
  InterviewQuestionItem,
  MyEvaluationDto,
  MyEvaluationInput,
  TableLayout,
} from './types';

/** 서류 평가 화면의 서버 데이터와 저장 함수. 화면의 선택·필터·입력 상태는 화면이 따로 가진다. */
export interface EvaluationDataState {
  /** 마지막으로 읽은 지원자 목록. 화면이 id로 지원자를 찾을 때 쓴다. */
  applicants: ApplicantEvaluationDto[];
  /** 지금 평가하는 관리자 id. 다른 평가자 결과와 구분할 때 쓴다. */
  currentEvaluatorId: number;
  /** [REC-ADMIN-13·14] 지원자 목록을 읽는다. useLoaded에 넘길 수 있게 참조가 바뀌지 않는다. */
  fetchApplicants: () => Promise<ApplicantEvaluationDto[]>;
  /** [REC-ADMIN-20] 지원서 답변을 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  /** [REC-ADMIN-15] 평가자별 평가를 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchEvaluations: (applicantIdKey: string) => Promise<EvaluatorDetailItem[]>;
  /** [REC-ADMIN-19] 평가자별 면접 질문을 읽는다. useLoaded 키(지원서 id 문자열)를 받는다. */
  fetchInterviewQuestions: (applicantIdKey: string) => Promise<InterviewQuestionItem[]>;
  /** [REC-ADMIN-16] 내 평가를 읽는다. 아직 평가하지 않았으면 null. */
  fetchMyEvaluation: (applicantId: number) => Promise<MyEvaluationDto | null>;
  /** [REC-ADMIN-17] 개인 평가를 저장하고, 목록을 다시 읽어 갱신된 지원자를 돌려준다. 거절되면 ApiError를 던진다. */
  saveMyEvaluation: (
    applicant: ApplicantEvaluationDto,
    previous: { decision: EvaluationDecision | null; score: number | null } | null,
    input: MyEvaluationInput,
  ) => Promise<ApplicantEvaluationDto>;
  /** [REC-ADMIN-18] 지원자별 최종 판정을 바꾼다. 거절되면 ApiError를 던지고 데이터는 그대로 둔다. */
  updateFinalDecision: (applicantId: number, decision: EvaluationDecision) => Promise<void>;
  /**
   * 저장 중인 최종 판정(지원서 id → 고른 값). 목록 화면이 상세에 다녀오며 새로 그려져도 저장이 끝날 때까지
   * 그 행을 잠그고 고른 값을 보이도록 화면 밖에서 가진다(V-10).
   */
  pendingFinalDecisions: Readonly<Record<number, EvaluationDecision>>;
  /**
   * 지금 화면에 그려진 목록(applicants)에서 값이 이상해 뺀 지원서. 목록을 새 값으로 바꿀 때만 함께 바뀌고,
   * 다시 읽기에 일시 실패해 기존 목록을 그대로 두는 동안은 그대로다. 비어 있지 않으면 화면 위에 알린다.
   */
  skippedApplicants: readonly SkippedApplicant[];
}

/** 지원서 요약(DRAFT 포함)에 평가 집계를 붙인다. 집계가 없는 지원서는 빈 집계다. */
export function mergeApplicants(
  summaries: ApplicantSummaryDto[],
  evaluations: ApplicantEvaluationResponse[],
): ApplicantEvaluationDto[] {
  const evaluationById = new Map(evaluations.map((item) => [item.id, item]));
  return summaries.map((summary) => {
    const evaluation = evaluationById.get(summary.id);
    return {
      ...summary,
      pass_count: evaluation?.pass_count ?? 0,
      hold_count: evaluation?.hold_count ?? 0,
      fail_count: evaluation?.fail_count ?? 0,
      total_score: evaluation?.total_score ?? 0,
      final_decision: evaluation?.final_decision ?? 'PENDING',
      my_decision: evaluation?.my_decision ?? null,
    };
  });
}

// 저장이 이어져도 다시 읽는 횟수는 이만큼까지만 센다.
const MAX_RELOADS_AFTER_SAVES = 3;

/**
 * load()를 부르고, 읽는 사이에 저장이 끝났으면(generation이 바뀌었으면) 저장 전 값일 수 있어 다시 읽는다.
 * 저장보다 먼저 시작한 조회가 늦게 와 저장 결과를 되돌리지 않게 한다. 저장이 끝난 뒤 시작한 조회는 서버 값을 그대로 따른다.
 * 저장이 계속 이어지면 목록이 끝없이 다시 읽히므로 다시 읽는 횟수에 상한을 둔다. 상한을 넘겨서도 마지막 응답이
 * 저장과 겹쳤으면 저장 전 값일 수 있어 쓰지 않고 null을 돌려준다(호출한 쪽은 기존 목록을 두고 다음 조회에 맡긴다).
 */
export async function loadAfterSaves<T>(
  load: () => Promise<T>,
  generation: () => number,
): Promise<T | null> {
  for (let reloads = 0; ; reloads += 1) {
    const before = generation();
    const value = await load();
    if (generation() === before) return value;
    if (reloads >= MAX_RELOADS_AFTER_SAVES) return null;
  }
}

/**
 * 두 요청을 함께 기다린다. 둘 다 성공하면 결과를, 하나라도 실패하면 권한 없음(403)을 먼저 던진다.
 * Promise.all은 먼저 실패한 것만 알려 한쪽 일시 오류가 다른 쪽 403을 가리고, 그러면 목록이 지원자 표를 남긴다.
 */
export async function settleBoth<A, B>(a: Promise<A>, b: Promise<B>): Promise<[A, B]> {
  const [first, second] = await Promise.allSettled([a, b]);
  if (first.status === 'fulfilled' && second.status === 'fulfilled') {
    return [first.value, second.value];
  }
  const errors = [first, second].flatMap((result) =>
    result.status === 'rejected' ? [result.reason as unknown] : [],
  );
  throw errors.find((error) => error instanceof ApiError && error.status === 403) ?? errors[0];
}

/** 공고 하나의 서류 평가 데이터를 서버에서 읽고 쓴다. recruitmentId가 바뀌면 화면을 key로 새로 만든다. */
export function useEvaluationData(recruitmentId: number, adminId: number): EvaluationDataState {
  const [applicants, setApplicants] = useState<ApplicantEvaluationDto[]>([]);
  const [skippedApplicants, setSkippedApplicants] = useState<readonly SkippedApplicant[]>([]);
  // 저장과 겹쳐 쓰지 못한 조회는 지금 목록을 그대로 돌려준다. 그때 읽을 수 있게 마지막 목록을 가진다.
  const applicantsRef = useRef(applicants);
  useEffect(() => {
    applicantsRef.current = applicants;
  }, [applicants]);
  // 연달아 다시 읽을 때 늦게 온 옛 응답이 새 목록을 덮지 않게 마지막 요청만 반영한다.
  const fetchRequestRef = useRef(0);
  // 개인 평가·최종 평가 저장이 성공할 때마다 올린다. 그 전에 시작한 목록 조회 결과는 버리고 다시 읽는다.
  const saveGenerationRef = useRef(0);

  const fetchApplicants = useCallback(async (): Promise<ApplicantEvaluationDto[]> => {
    const requestId = ++fetchRequestRef.current;
    try {
      const loaded = await loadAfterSaves(
        () =>
          settleBoth(
            recruitmentApi.fetchApplicantSummaries(recruitmentId),
            recruitmentApi.fetchApplicantEvaluations(recruitmentId),
          ),
        () => saveGenerationRef.current,
      );
      // 저장과 계속 겹쳐 쓰지 못했다. 저장 결과를 확인한 지금 목록을 두고 다음 조회에 맡긴다.
      if (!loaded) return applicantsRef.current;
      // 구조가 틀리면 목록 영역에 '지원자 정보를 불러오지 못했습니다.'를 보이고, 값이 이상한 지원서는 그 건만 빼고 그린다.
      const checked = checkApplicantResponses(...loaded);
      const merged = mergeApplicants(checked.summaries, checked.evaluations);
      if (requestId === fetchRequestRef.current) {
        setApplicants(merged);
        setSkippedApplicants(checked.skipped);
      }
      return merged;
    } catch (error) {
      // 일시 오류면 화면은 기존 목록을 그대로 두므로 안내도 그대로 둔다. 목록을 숨기는 오류(403·404·응답 모양 오류)면 안내도 숨긴다.
      const hidesList =
        error instanceof InvalidResponseError ||
        (error instanceof ApiError && (error.status === 403 || error.status === 404));
      if (hidesList && requestId === fetchRequestRef.current) setSkippedApplicants([]);
      throw error;
    }
  }, [recruitmentId]);

  // 표 문항의 줄·칸은 답변 API에 없어 공고 문항 목록에서 가져온다. 공고마다 한 번만 읽는다.
  const tableLayoutsRef = useRef<Promise<Map<number, TableLayout>> | null>(null);
  const loadTableLayouts = useCallback(() => {
    tableLayoutsRef.current ??= recruitmentApi
      .fetchQuestions(recruitmentId)
      .then(
        (questions) =>
          new Map(
            questions.flatMap((question) => {
              const layout = tableLayoutOf(question.metadata);
              return layout ? [[question.question_id, layout] as const] : [];
            }),
          ),
      )
      .catch(() => {
        // 문항을 못 읽어도 답변은 보여 준다(표는 줄 이름·답 두 칸으로 그린다). 다음 지원자를 열 때 다시 읽는다.
        tableLayoutsRef.current = null;
        return new Map<number, TableLayout>();
      });
    return tableLayoutsRef.current;
  }, [recruitmentId]);

  const fetchAnswers = useCallback(
    async (applicantIdKey: string): Promise<ApplicantAnswerDto[]> => {
      const [{ answers }, layouts] = await Promise.all([
        recruitmentApi.fetchApplicantAnswers(Number(applicantIdKey)),
        loadTableLayouts(),
      ]);
      return answers.map((answer) =>
        answer.type === 'TABLE'
          ? { ...answer, table_layout: layouts.get(answer.question_id) ?? null }
          : answer,
      );
    },
    [loadTableLayouts],
  );

  const fetchEvaluations = useCallback(
    (applicantIdKey: string) => recruitmentApi.fetchEvaluators(Number(applicantIdKey)),
    [],
  );

  const fetchInterviewQuestions = useCallback(
    (applicantIdKey: string) => recruitmentApi.fetchInterviewQuestions(Number(applicantIdKey)),
    [],
  );

  const fetchMyEvaluation = useCallback(
    (applicantId: number) => recruitmentApi.fetchMyEvaluation(applicantId),
    [],
  );

  const saveMyEvaluation = async (
    applicant: ApplicantEvaluationDto,
    previous: { decision: EvaluationDecision | null; score: number | null } | null,
    input: MyEvaluationInput,
  ): Promise<ApplicantEvaluationDto> => {
    await recruitmentApi.saveMyEvaluation(applicant.id, input);
    saveGenerationRef.current += 1;
    // 전체 목록을 다시 받지 않고 이 지원자만 고친다. 목록은 목록 화면으로 돌아갈 때 한 번 다시 읽는다.
    const updated = applyMyEvaluation(applicant, previous, input);
    setApplicants((current) => current.map((item) => (item.id === applicant.id ? updated : item)));
    return updated;
  };

  const [pendingFinalDecisions, setPendingFinalDecisions] = useState<
    Record<number, EvaluationDecision>
  >({});
  const updateFinalDecision = async (
    applicantId: number,
    decision: EvaluationDecision,
  ): Promise<void> => {
    setPendingFinalDecisions((current) => ({ ...current, [applicantId]: decision }));
    try {
      const result = await recruitmentApi.updateFinalDecision(applicantId, decision);
      saveGenerationRef.current += 1;
      setApplicants((current) =>
        current.map((item) =>
          item.id === applicantId ? { ...item, final_decision: result.final_decision } : item,
        ),
      );
    } finally {
      setPendingFinalDecisions((current) => {
        const next = { ...current };
        delete next[applicantId];
        return next;
      });
    }
  };

  return {
    applicants,
    currentEvaluatorId: adminId,
    fetchApplicants,
    fetchAnswers,
    fetchEvaluations,
    fetchInterviewQuestions,
    fetchMyEvaluation,
    saveMyEvaluation,
    updateFinalDecision,
    pendingFinalDecisions,
    skippedApplicants,
  };
}
