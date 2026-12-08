// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/apiError';
import { RETRY_BTN } from '@/shared/ui/systemStyles';
import { click, getByText, render, type Rendered } from '@/test/dom';

import { ListLoading, ListRefreshNotice } from './ListLoading';

let screen: Rendered;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  screen?.unmount();
  vi.useRealTimers();
});

const failure = () => new ApiError(503, 'HTTP_ERROR', '');
const view = (error: Error | null, onRetry: () => void, isLoading = false) => (
  <ListLoading error={error} isLoading={isLoading} onRetry={onRetry} />
);

describe('목록 실패 화면 다시 시도 버튼', () => {
  it('평가 화면 색·모서리 덮어쓰기에서 빠지도록 data-keep-color가 붙는다', async () => {
    screen = await render(view(new ApiError(404, 'NOT_FOUND', ''), vi.fn()));
    expect(getByText(document, 'button', '다시 시도').hasAttribute('data-keep-color')).toBe(true);
  });
});

describe('다시 시도 뒤 로딩 표시', () => {
  it('다시 시도를 누르면 role="status" 로딩 표시가 포커스를 받는다', async () => {
    const onRetry = vi.fn();
    screen = await render(view(new ApiError(404, 'NOT_FOUND', ''), onRetry));
    await click(getByText(document, 'button', '다시 시도'));
    await screen.rerender(view(new ApiError(404, 'NOT_FOUND', ''), onRetry, true));

    const status = document.querySelector<HTMLElement>('[role="status"]');
    expect(status).not.toBeNull();
    expect(document.activeElement).toBe(status);
  });

  it('다시 시도 → 실패 → 다시 시도에서도 로딩 표시가 다시 포커스를 받는다', async () => {
    const onRetry = vi.fn();
    const notFound = () => new ApiError(404, 'NOT_FOUND', '');
    screen = await render(view(notFound(), onRetry));
    await click(getByText(document, 'button', '다시 시도'));
    await screen.rerender(view(null, onRetry, true));
    await screen.rerender(view(notFound(), onRetry));
    await click(getByText(document, 'button', '다시 시도'));
    await screen.rerender(view(null, onRetry, true));

    expect(document.activeElement).toBe(document.querySelector('[role="status"]'));
  });
});

describe('로딩 스피너 회전 위치', () => {
  it('다시 그려져도 회전이 이어져 보이도록 시계에 맞춘 animation-delay를 둔다', async () => {
    vi.setSystemTime(12_340);
    screen = await render(view(null, vi.fn(), true));
    expect(document.querySelector('svg')?.style.animationDelay).toBe('-340ms');
    expect(document.querySelector('[role="status"]')?.textContent).toBe('불러오는 중입니다.');
  });
});

describe('목록 불러오기 연속 실패', () => {
  it('3초 뒤 저절로 다시 읽다가 연속 3번 실패하면 안내와 다시 시도 버튼을 보이고 멈춘다', async () => {
    const onRetry = vi.fn();
    screen = await render(view(failure(), onRetry));
    for (const failures of [2, 3]) {
      await act(async () => vi.advanceTimersByTime(3000));
      expect(onRetry).toHaveBeenCalledTimes(failures - 1);
      // 다시 읽는 동안은 로딩, 끝나면 새 오류.
      await screen.rerender(view(failure(), onRetry, true));
      await screen.rerender(view(failure(), onRetry));
    }
    expect(getByText(document, 'p', '목록을 불러오지 못했습니다.')).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(onRetry).toHaveBeenCalledTimes(2);

    // 다시 시도를 누른 뒤에는 한 번만 실패해도 바로 실패 화면을 보인다.
    await click(getByText(document, 'button', '다시 시도'));
    expect(onRetry).toHaveBeenCalledTimes(3);
    await screen.rerender(view(failure(), onRetry, true));
    await screen.rerender(view(failure(), onRetry));
    expect(getByText(document, 'p', '목록을 불러오지 못했습니다.')).toBeTruthy();
  });

  it('실패 화면의 다시 시도 버튼은 로그인 확인 실패 화면과 같은 모양이다', async () => {
    screen = await render(view(new ApiError(404, 'NOT_FOUND', ''), vi.fn()));
    const { className } = getByText(document, 'button', '다시 시도');
    expect(className).toBe(RETRY_BTN);
  });

  it('403이면 권한 요청 안내를 보인다', async () => {
    screen = await render(view(new ApiError(403, 'ACCESS_DENIED', ''), vi.fn()));
    expect(document.body.textContent).toContain('권한이 필요하면 서비스운영팀에 요청해 주세요.');
  });

  it('403을 맡길 곳(onForbidden)이 있으면 안내·버튼·로딩·자동 재시도 없이 빈 채로 한 번 넘긴다', async () => {
    const onRetry = vi.fn();
    const error = new ApiError(403, 'ACCESS_DENIED', '');
    const withHandler = (onForbidden: () => boolean) => (
      <ListLoading error={error} isLoading={false} onRetry={onRetry} onForbidden={onForbidden} />
    );
    const first = vi.fn(() => false);
    screen = await render(withHandler(first));
    // 알림창이 화면을 멈추기 전에 빈 본문이 그려지도록 다음 그리기 뒤에 넘긴다.
    expect(screen.container.textContent).toBe('');
    expect(first).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(50));
    expect(first).toHaveBeenCalledTimes(1);

    // 부르는 쪽이 새 함수를 넘겨 다시 그려도 같은 403으로 또 부르지 않는다.
    const second = vi.fn(() => false);
    await screen.rerender(withHandler(second));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('onForbidden이 true(옮길 곳 없음)를 돌려주면 확인 뒤 로딩을 1초 보이고 다시 읽고, 다시 403이면 빈 화면으로 넘긴다', async () => {
    const onRetry = vi.fn();
    const onForbidden = vi.fn(() => true);
    const view403 = (error: Error, isLoading: boolean) => (
      <ListLoading
        error={error}
        isLoading={isLoading}
        onRetry={onRetry}
        onForbidden={onForbidden}
      />
    );
    const spinner = () => document.querySelector('[role="status"]');
    const first = new ApiError(403, 'ACCESS_DENIED', '');
    screen = await render(view403(first, false));
    // 알림창(onForbidden) 전에는 빈 화면이다.
    expect(screen.container.textContent).toBe('');
    await act(async () => vi.advanceTimersByTime(50));
    expect(onForbidden).toHaveBeenCalledTimes(1);

    // 확인을 누른 뒤(onForbidden이 돌아온 뒤)에는 바로 로딩을 보이고, 1초 뒤에 다시 읽는다.
    expect(spinner()).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(900));
    expect(onRetry).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(100));
    expect(onRetry).toHaveBeenCalledTimes(1);

    // 다시 읽는 동안에도 로딩이다.
    await screen.rerender(view403(first, true));
    expect(spinner()).toBeTruthy();

    // 다시 403이면 빈 화면이 된 뒤 다시 알린다.
    await screen.rerender(view403(new ApiError(403, 'ACCESS_DENIED', ''), false));
    expect(screen.container.textContent).toBe('');
    await act(async () => vi.advanceTimersByTime(50));
    expect(onForbidden).toHaveBeenCalledTimes(2);
  });

  it('영역에 맞는 실패 문구를 받을 수 있다', async () => {
    const onRetry = vi.fn();
    const withMessage = (key: number, error: Error, isLoading = false) => (
      <ListLoading
        key={key}
        error={error}
        isLoading={isLoading}
        onRetry={onRetry}
        failureMessage="평가 결과를 불러오지 못했습니다."
      />
    );
    screen = await render(withMessage(1, failure()));
    for (let i = 0; i < 2; i += 1) {
      await act(async () => vi.advanceTimersByTime(3000));
      await screen.rerender(withMessage(1, failure(), true));
      await screen.rerender(withMessage(1, failure()));
    }
    expect(getByText(document, 'p', '평가 결과를 불러오지 못했습니다.')).toBeTruthy();

    // key가 바뀌면(다른 지원자) 실패 횟수가 이어지지 않고 새로 센다.
    await screen.rerender(withMessage(2, failure()));
    expect(document.querySelector('[role="status"]')).not.toBeNull();
  });
});

describe('기존 목록 재조회 제한', () => {
  const refresh = (error: Error | null, retry: () => void, isLoading = false) => (
    <ListRefreshNotice error={error} isLoading={isLoading} onRetry={retry} />
  );

  it('연속 3회 실패하면 멈추고 수동 재시도 실패 뒤에도 자동 반복하지 않는다', async () => {
    const retry = vi.fn();
    screen = await render(refresh(failure(), retry));
    for (const count of [1, 2]) {
      await act(async () => vi.advanceTimersByTime(3000));
      expect(retry).toHaveBeenCalledTimes(count);
      const error = failure();
      await screen.rerender(refresh(error, retry, true));
      await screen.rerender(refresh(error, retry));
    }
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(retry).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('마지막으로 불러온 목록을 표시합니다.');
    await click(getByText(document, 'button', '다시 불러오기'));
    expect(retry).toHaveBeenCalledTimes(3);
    const error = failure();
    await screen.rerender(refresh(error, retry, true));
    await screen.rerender(refresh(error, retry));
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(retry).toHaveBeenCalledTimes(3);
  });

  it('재조회에 성공하면 실패 횟수를 초기화한다', async () => {
    const retry = vi.fn();
    screen = await render(refresh(failure(), retry));
    await screen.rerender(refresh(null, retry));
    await screen.rerender(refresh(failure(), retry));
    await act(async () => vi.advanceTimersByTime(3000));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe('화면 틀 안 로딩(#79)', () => {
  const framed = (error: Error | null, onRetry: () => void, isLoading = false) => (
    <ListLoading
      error={error}
      isLoading={isLoading}
      onRetry={onRetry}
      frame={(indicator) => <section data-frame>{indicator}</section>}
    />
  );

  it('읽는 동안은 로딩 표시를 틀 안에 두고 화면 절반 높이를 쓰지 않는다', async () => {
    screen = await render(framed(null, vi.fn(), true));
    const status = document.querySelector<HTMLElement>('[data-frame] > [role="status"]');
    expect(status).not.toBeNull();
    expect(status?.className).not.toContain('min-h-[50vh]');
  });

  it('403 안내는 틀 없이 보이고, 다시 시도 뒤 로딩 표시는 틀 안에서 포커스를 받는다', async () => {
    const onRetry = vi.fn();
    const forbidden = () => new ApiError(403, 'FORBIDDEN', '');
    screen = await render(framed(forbidden(), onRetry));
    expect(document.querySelector('[data-frame]')).toBeNull();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();

    await click(getByText(document, 'button', '다시 시도'));
    await screen.rerender(framed(forbidden(), onRetry, true));
    expect(document.activeElement).toBe(document.querySelector('[data-frame] > [role="status"]'));
  });
});
