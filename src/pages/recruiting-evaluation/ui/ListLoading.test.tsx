// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/apiError';
import { click, getByText, render, type Rendered } from '@/test/dom';

import { ListLoading } from './ListLoading';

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

    // 다시 시도를 누르면 횟수가 0부터 다시 시작해 저절로 다시 읽기를 재개한다.
    await click(getByText(document, 'button', '다시 시도'));
    expect(onRetry).toHaveBeenCalledTimes(3);
    await screen.rerender(view(failure(), onRetry, true));
    await screen.rerender(view(failure(), onRetry));
    expect(document.querySelector('[role="status"]')).not.toBeNull();
  });
});
