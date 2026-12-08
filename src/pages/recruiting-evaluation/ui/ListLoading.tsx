import { type ReactNode, useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

import { ApiError } from '@/shared/api/client';
import { focusOnAttach } from '@/shared/lib/focusOnAttach';
import { syncSpin } from '@/shared/lib/syncSpin';
import { RETRY_BTN } from '@/shared/ui/systemStyles';

import { FORBIDDEN_MESSAGE, InvalidResponseError } from '../model/applicantResponse';

// 목록을 읽지 못했을 때 다시 읽기까지 기다리는 시간.
const RETRY_DELAY_MS = 3_000;
// 403인데 옮길 메뉴가 없을 때 알림창의 확인을 누른 뒤 로딩을 보이며 다시 읽기까지 기다리는 시간.
// 매번 같은 흐름(확인 → 로딩 → 알림창)이 되게 하고, 알림창이 바로 닫히는 환경(크롬 대화상자 차단 등)에서도 요청이 쉬지 않고 이어지지 않게 한다.
const FORBIDDEN_RETRY_DELAY_MS = 1_000;
// 이만큼 연속으로 실패하면 스피너로 계속 기다리게 두지 않고 실패 안내와 다시 시도 버튼을 보인다.
const MAX_AUTO_RETRY_FAILURES = 3;
/** 화면 틀(요약·필터·표 머리) 안에서 표 본문 자리를 채우는 로딩 표시. 표 상자의 최소 높이(min-h-64) 안 가운데에 둔다. 첫 화면 로그인 확인(App)도 같은 값을 쓴다(#79). */
export const FRAME_LOADING_CLASS = 'flex flex-1 flex-col items-center justify-center gap-3';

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
  /**
   * 403이면 안내 대신 부른다(메뉴 목록은 App이 알리고 다른 메뉴로 옮긴다). true를 돌려주면 옮길 곳이 없다는 뜻이라 이 목록을 다시 읽는다.
   * 없으면 403 안내와 다시 시도 버튼을 보인다.
   */
  onForbidden?: () => boolean;
  /**
   * 읽는 동안 그릴 화면 틀. 받은 로딩 표시를 표 본문 자리에 넣어 돌려준다. 있으면 빈 화면 가운데 대신 틀 안에 로딩을 보인다(#79).
   * 오류 안내(403·404·연속 실패)는 틀 없이 지금처럼 가운데에 보인다.
   */
  frame?: (indicator: ReactNode) => ReactNode;
}

/** 다시 읽어도 결과가 같은 오류의 안내. 이 오류면 저절로 다시 읽지 않는다. */
function permanentErrorMessageOf(error: Error | null): string | null {
  // 응답 모양이 맞지 않으면 다시 읽어도 같으므로 이유를 보이고 멈춘다.
  if (error instanceof InvalidResponseError) return error.message;
  if (!(error instanceof ApiError)) return null;
  if (error.status === 403) return FORBIDDEN_MESSAGE;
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
  // 첫 화면의 로그인 확인(App)과 같은 문구라 단계가 바뀌어도 그대로 보인다(#66).
  message = '불러오는 중입니다.',
  failureMessage = '목록을 불러오지 못했습니다.',
  minHeightClassName = 'min-h-[50vh]',
  onForbidden,
  frame,
}: ListLoadingProps) {
  const hasError = error !== null && !isLoading;
  // 403을 맡길 곳이 있으면 안내·버튼·로딩·자동 재시도 없이 빈 채로 넘긴다. 403 뒤 다시 읽는 동안에도 로딩을 보이지 않는다.
  const isForbiddenError =
    onForbidden !== undefined && error instanceof ApiError && error.status === 403;
  const isForbiddenHandled = hasError && isForbiddenError;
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
  const permanentMessage =
    hasError && !isForbiddenHandled
      ? (permanentErrorMessageOf(error) ?? (exhausted ? failureMessage : null))
      : null;

  // 부르는 쪽이 그릴 때마다 새 함수를 넘겨도 같은 403으로 두 번 부르지 않게, 마지막 함수만 기억해 오류마다 한 번 부른다.
  // 확인을 누른 뒤 다시 읽기 전까지 기다리는 중인지. 이 동안은 403이 남아 있어도 로딩을 보인다.
  const [isWaitingForbiddenRetry, setIsWaitingForbiddenRetry] = useState(false);
  const onForbiddenRef = useRef(onForbidden);
  const onRetryRef = useRef(onRetry);
  useEffect(() => {
    onForbiddenRef.current = onForbidden;
    onRetryRef.current = onRetry;
  });
  useEffect(() => {
    if (!isForbiddenHandled) return;
    // App이 띄우는 알림창은 화면을 멈춘다. 바로 부르면 빈 본문이 그려지기 전이라 멈춘 화면에 로딩 표시가 남으므로,
    // 다음 그리기(requestAnimationFrame) 뒤로 미뤄 빈 본문이 그려진 다음에 넘긴다.
    let timer: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (!onForbiddenRef.current?.()) return;
        // 확인을 누른 뒤에는 로딩을 보이고 1초 뒤에 다시 읽는다.
        setIsWaitingForbiddenRetry(true);
        timer = window.setTimeout(() => {
          setIsWaitingForbiddenRetry(false);
          onRetryRef.current();
        }, FORBIDDEN_RETRY_DELAY_MS);
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isForbiddenHandled, error]);

  useEffect(() => {
    if (!hasError || permanentMessage || isForbiddenHandled) return;
    const timer = window.setTimeout(onRetry, RETRY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, permanentMessage, isForbiddenHandled, onRetry]);

  // 403을 받은 뒤 알림창이 뜨기 전·떠 있는 동안은 본문을 비워 둔다. 확인 뒤 다시 읽는 동안은 아래 로딩을 보인다.
  if (isForbiddenHandled && !isWaitingForbiddenRetry) return null;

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
          className={RETRY_BTN}
        >
          다시 시도
        </button>
      </div>
    );
  }

  const indicator = (
    <div
      role="status"
      tabIndex={-1}
      key={retryCount}
      ref={retryCount > 0 ? focusOnAttach : undefined}
      className={
        frame
          ? FRAME_LOADING_CLASS
          : `flex ${minHeightClassName} flex-col items-center justify-center gap-3`
      }
    >
      <LoaderCircle
        ref={syncSpin}
        size={28}
        className="animate-spin text-slate-400"
        aria-hidden="true"
      />
      <p className="text-sm text-slate-500">{message}</p>
    </div>
  );
  return frame ? frame(indicator) : indicator;
}
