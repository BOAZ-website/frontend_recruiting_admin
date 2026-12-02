// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { click, getBySelector, type Rendered, render } from '@/test/dom';

import { Toast, type ToastMessage } from './Toast';

let screen: Rendered;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  screen?.unmount();
  vi.useRealTimers();
});

const success: ToastMessage = { id: 1, message: '저장했습니다.', tone: 'success' };
const failure: ToastMessage = { id: 2, message: '저장하지 못했습니다.', tone: 'error' };
const closeButton = () => document.querySelector('button[aria-label="알림 닫기"]');

describe('Toast', () => {
  it('성공 알림은 3초 뒤 저절로 닫히고 닫기 버튼은 없다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={success} onClose={onClose} />);
    expect(closeButton()).toBeNull();

    await act(async () => vi.advanceTimersByTime(2999));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('오류 알림은 오래 지나도 저절로 닫히지 않는다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={failure} onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(onClose).not.toHaveBeenCalled();
    expect(getBySelector(document, '[role="alert"]').textContent).toBe(failure.message);
  });

  it('성공 알림이 오류 알림으로 바뀌면 성공 알림의 타이머가 남아 닫지 않는다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={success} onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(2000));
    await screen.rerender(<Toast toast={failure} onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('오류 알림이 성공 알림으로 바뀌면 그때부터 3초 뒤 닫힌다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={failure} onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(10_000));
    await screen.rerender(<Toast toast={success} onClose={onClose} />);
    expect(closeButton()).toBeNull();
    await act(async () => vi.advanceTimersByTime(2999));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('durationMs를 준 성공 알림은 그 시간 뒤에 닫힌다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={{ ...success, durationMs: 8000 }} onClose={onClose} />);
    await act(async () => vi.advanceTimersByTime(7999));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('오류 알림은 닫기 버튼을 눌러야 닫힌다', async () => {
    const onClose = vi.fn();
    screen = await render(<Toast toast={failure} onClose={onClose} />);
    await click(getBySelector(document, 'button[aria-label="알림 닫기"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
