import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

import { ApiError } from '@/shared/api/client';

import { InvalidResponseError } from '../model/applicantResponse';

// 목록을 읽지 못했을 때 다시 읽기까지 기다리는 시간.
const RETRY_DELAY_MS = 3_000;
// 이만큼 연속으로 실패하면 스피너로 계속 기다리게 두지 않고 실패 안내와 다시 시도 버튼을 보인다.
const MAX_AUTO_RETRY_FAILURES = 3;

// 요소가 화면에 붙을 때 한 번만 포커스를 받는다(autoFocus는 입력 요소에서만 동작한다).
const focusOnAttach = (element: HTMLElement | null) => element?.focus();

interface ListLoadingProps {
  /** 마지막 읽기의 오류. 다시 시도해도 안 되는 403·404는 안내를 보이고 멈추며, 나머지는 잠시 뒤 저절로 다시 읽다가 연속 3번 실패하면 멈춘다. */
  error: Error | null;
  /** 지금 읽는 중인지. 읽는 동안에는 오류가 있어도 로딩 표시를 둔다. */
  isLoading: boolean;
  onRetry: () => void;
  /** 가운데에 보일 문구. 기본은 지원자 목록이다. */
  message?: string;
  /** 연속 실패 뒤 보일 문구. 기본은 목록이다. */
  failureMessage?: string;
  /** 표시 영역의 최소 높이. 화면 전체는 50vh, 카드 안은 더 작게 준다. */
  minHeightClassName?: string;
}

/** 다시 읽어도 결과가 같은 오류의 안내. 이 오류면 저절로 다시 읽지 않는다. */
function permanentErrorMessageOf(error: Error | null): string | null {
  // 응답 모양이 맞지 않으면 다시 읽어도 같으므로 이유를 보이고 멈춘다.
  if (error instanceof InvalidResponseError) return error.message;
  if (!(error instanceof ApiError)) return null;
  if (error.status === 403)
    return '볼 수 있는 권한이 없습니다. 권한이 필요하면 서비스운영팀에 요청해 주세요.';
  if (error.status === 404) return '찾을 수 없습니다. 공고나 지원서가 삭제되었을 수 있습니다.';
  return null;
}

interface ListRefreshNoticeProps {
  /** 마지막 다시 읽기의 오류. 없으면 아무것도 그리지 않는다. */
  error: Error | null;
  isLoading: boolean;
  onRetry: () => void;
}

/**
 * 이미 목록을 보여 주는 중에 다시 읽기만 실패했을 때 표 위에 두는 안내(C-03). 표·필터·스크롤은 그대로 둔다.
 * 일시 오류는 연속 3회 실패까지 재시도하고, 403·404·구조 오류는 자동 재시도하지 않음.
 */
export function ListRefreshNotice({ error, isLoading, onRetry }: ListRefreshNoticeProps) {
  const hasError = error !== null && !isLoading;
  const [failures, setFailures] = useState({ error: null as Error | null, count: 0 });
  if (hasError && failures.error !== error) {
    setFailures({ error, count: failures.count + 1 });
  } else if (error === null && failures.count > 0) {
    setFailures({ error: null, count: 0 });
  }
  const exhausted = failures.count >= MAX_AUTO_RETRY_FAILURES;
  const permanentMessage = hasError ? permanentErrorMessageOf(error) : null;

  useEffect(() => {
    if (!hasError || permanentMessage || exhausted) return;
    const timer = window.setTimeout(onRetry, RETRY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, permanentMessage, exhausted, onRetry]);

  if (!error) return null;
  return (
    <div
      role={isLoading ? 'status' : 'alert'}
      className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700"
    >
      <p>
        {isLoading
          ? '목록을 다시 불러오는 중입니다.'
          : (permanentMessage ??
            '목록을 새로 불러오지 못했습니다. 마지막으로 불러온 목록을 표시합니다.')}
      </p>
      {!isLoading && (
        <button
          type="button"
          onClick={() => {
            setFailures({ error, count: MAX_AUTO_RETRY_FAILURES - 1 });
            onRetry();
          }}
          className="px-3"
        >
          다시 불러오기
        </button>
      )}
    </div>
  );
}

/**
 * 목록·평가 결과를 읽는 동안 영역 가운데에 보이는 로딩 표시. 연결 끊김 같은 일시 오류면 오류 상자 대신 이 표시를 두고 잠시 뒤 다시 읽는다.
 * 권한 없음(403)·없음(404)은 다시 읽어도 같으니 이유를 보이고 멈춘다.
 */
export function ListLoading({
  error,
  isLoading,
  onRetry,
  message = '지원자 목록을 불러오는 중입니다.',
  failureMessage = '목록을 불러오지 못했습니다.',
  minHeightClassName = 'min-h-[50vh]',
}: ListLoadingProps) {
  const hasError = error !== null && !isLoading;
  // 연속 실패 횟수. 새 오류가 올 때마다 하나 늘고, 읽기에 성공하면(오류가 사라짐) 0으로 돌아간다. 다시 시도를 누르면 한 번만 더 실패해도 실패 화면이 되도록 한도 직전으로 둔다.
  const [failures, setFailures] = useState({ error: null as Error | null, count: 0 });
  if (hasError && failures.error !== error) {
    setFailures({ error, count: failures.count + 1 });
  } else if (error === null && failures.count > 0) {
    setFailures({ error: null, count: 0 });
  }
  // 다시 시도를 누르면 버튼이 사라져 포커스가 body로 빠지므로, 이어서 나오는 로딩 표시로 포커스를 옮겨 화면 읽기 프로그램이 상태를 읽게 한다.
  // 실패 화면과 로딩 표시가 같은 요소를 재사용하면 ref가 다시 불리지 않으므로, 누른 횟수를 key로 써서 매번 새로 붙인다.
  const [retryCount, setRetryCount] = useState(0);
  const exhausted = failures.count >= MAX_AUTO_RETRY_FAILURES;
  const permanentMessage = hasError
    ? (permanentErrorMessageOf(error) ?? (exhausted ? failureMessage : null))
    : null;

  useEffect(() => {
    if (!hasError || permanentMessage) return;
    const timer = window.setTimeout(onRetry, RETRY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, permanentMessage, onRetry]);

  if (permanentMessage) {
    return (
      <div
        role="alert"
        className={`flex ${minHeightClassName} flex-col items-center justify-center gap-3 text-sm`}
      >
        <p>{permanentMessage}</p>
        <button
          type="button"
          onClick={() => {
            // 다시 시도 뒤에는 한 번만 실패해도 바로 실패 화면을 보인다. 사용자가 이미 기다린 뒤라 또 스피너로 돌리지 않는다.
            setFailures({ error, count: MAX_AUTO_RETRY_FAILURES - 1 });
            setRetryCount((count) => count + 1);
            onRetry();
          }}
          data-keep-color
          className="cursor-pointer rounded-sm border border-slate-300 bg-white px-4 py-2 text-[13px] font-semibold text-slate-800 hover:bg-slate-50"
        >
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      tabIndex={-1}
      key={retryCount}
      ref={retryCount > 0 ? focusOnAttach : undefined}
      className={`flex ${minHeightClassName} flex-col items-center justify-center gap-3`}
    >
      <LoaderCircle size={28} className="animate-spin text-slate-400" aria-hidden="true" />
      <p className="text-sm text-slate-500">{message}</p>
    </div>
  );
}
