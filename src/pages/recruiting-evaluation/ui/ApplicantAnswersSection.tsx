import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/shared/api/apiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { RETRY_BTN } from '@/shared/ui/systemStyles';

import type { ApplicantAnswerDto } from '../model/types';
import { ApplicantAnswerList } from './ApplicantAnswerList';

const RETRY_DELAY_MS = 1_000;
const MAX_AUTO_RETRY_FAILURES = 2;

function AnswerLoadFailure({
  error,
  isLoading,
  isActive,
  onRetry,
}: {
  error: Error;
  isLoading: boolean;
  isActive: boolean;
  onRetry: () => void;
}) {
  const [failures, setFailures] = useState({ error: null as Error | null, count: 0 });
  if (!isLoading && failures.error !== error) {
    setFailures({ error, count: failures.count + 1 });
  }
  const exhausted = failures.count >= MAX_AUTO_RETRY_FAILURES;
  const notified = useRef(false);

  useEffect(() => {
    if (!exhausted || isLoading || !isActive || notified.current) return;
    notified.current = true;
    window.alert('지원서를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.');
  }, [exhausted, isLoading, isActive]);

  useEffect(() => {
    if (isLoading || exhausted) return;
    const timer = window.setTimeout(onRetry, RETRY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [error, isLoading, exhausted, onRetry]);

  return (
    <div className="relative min-h-[240px]" aria-busy={!exhausted}>
      {!exhausted && isActive && (
        <p role="status" className="sr-only">
          지원서를 다시 불러오는 중입니다.
        </p>
      )}
    </div>
  );
}

interface ApplicantAnswersSectionProps {
  applicantId: number;
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  isActive?: boolean;
  /** 지원서가 없어졌을 때(404)의 후속 동작. 없으면 문구만 둔다. */
  missingAction?: { label: string; onClick: () => void };
  /** 권한이 없을 때(403) 누르는 버튼의 문구와 동작. 없으면 문구만 둔다(모달은 닫기 X로 닫는다). */
  deniedAction?: { label: string; onClick: () => void };
  /** 지원서가 없어졌을 때(404) 한 번 부른다. 모달은 뒤의 목록을 다시 읽어 사라진 줄을 뺀다. */
  onMissing?: () => void;
}

/** 지원서 답변(REC-ADMIN-20)을 읽어 보여 준다. 불러오는 중·없음·권한 없음·실패를 구분한다. */
export function ApplicantAnswersSection({
  applicantId,
  fetchAnswers,
  isActive = true,
  missingAction,
  deniedAction,
  onMissing,
}: ApplicantAnswersSectionProps) {
  const answers = useLoaded(String(applicantId), fetchAnswers);
  const apiError = answers.error instanceof ApiError ? answers.error : null;
  const isMissing = apiError?.status === 404 || apiError?.code === 'APPLICATION_NOT_FOUND';
  const isDenied = apiError?.status === 403 || apiError?.code === 'ACCESS_DENIED';

  useEffect(() => {
    if (isMissing) onMissing?.();
  }, [isMissing, onMissing]);

  if (answers.error) {
    const isLoadFailure = !isMissing && !isDenied;
    if (isLoadFailure) {
      return (
        <AnswerLoadFailure
          key={applicantId}
          error={answers.error}
          isLoading={answers.isLoading}
          isActive={isActive}
          onRetry={answers.reload}
        />
      );
    }
    const action = isMissing ? missingAction : deniedAction;
    return (
      <div
        role="alert"
        className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-sm"
      >
        <p>{isMissing ? '지원서를 찾을 수 없습니다.' : '해당 지원서를 열람할 권한이 없습니다.'}</p>
        {action && (
          <button type="button" onClick={action.onClick} data-keep-color className={RETRY_BTN}>
            {action.label}
          </button>
        )}
      </div>
    );
  }
  // 읽는 동안 문구 없이 영역 높이를 유지한다. 다른 지원자로 넘어갈 때는 앞 답변 자리만 남기고 글은 숨겨,
  // 화면 높이가 줄었다 늘며 튀지 않게 하면서도 앞사람 답변을 보고 평가하지 않게 한다.
  if (!answers.data) {
    return (
      <div className="relative min-h-[240px]" aria-busy={answers.isLoading}>
        {isActive && (
          <p role="status" className="sr-only">
            지원서를 불러오는 중입니다.
          </p>
        )}
      </div>
    );
  }
  const isOtherApplicant = answers.dataKey !== String(applicantId);
  return (
    <div
      aria-busy={answers.isLoading}
      className={`transition-opacity duration-150 ${isOtherApplicant ? 'invisible' : answers.isLoading ? 'opacity-40' : ''}`}
    >
      <ApplicantAnswerList answers={answers.data} />
    </div>
  );
}
