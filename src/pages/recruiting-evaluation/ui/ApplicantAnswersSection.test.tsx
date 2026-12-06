// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/apiError';
import { click, getByText, render, type Rendered } from '@/test/dom';

import { ApplicantAnswersSection } from './ApplicantAnswersSection';

let screen: Rendered;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
});
afterEach(() => {
  screen?.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (milliseconds = 1_000) =>
  act(async () => vi.advanceTimersByTimeAsync(milliseconds));

describe('지원서 답변 자동 재시도', () => {
  it('첫 조회 중에는 화면에 보이지 않는 상태 안내만 두고 성공하면 제거한다', async () => {
    let complete!: () => void;
    const fetchAnswers = () =>
      new Promise<[]>((resolve) => {
        complete = () => resolve([]);
      });
    screen = await render(
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        missingAction={{ label: '목록으로', onClick: vi.fn() }}
        deniedAction={{ label: '닫기', onClick: vi.fn() }}
      />,
    );
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toBe('지원서를 불러오는 중입니다.');
    expect(status?.classList.contains('sr-only')).toBe(true);
    expect(document.querySelector('svg, button')).toBeNull();
    await act(async () => complete());
    expect(document.querySelector('[role="status"], [aria-busy="true"]')).toBeNull();
  });

  it('1초 뒤 한 번만 재시도하고 2회 실패 뒤 알린 다음 더 요청하지 않는다', async () => {
    const fetchAnswers = vi.fn(async () => {
      throw new Error('연결 실패');
    });
    screen = await render(
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        missingAction={{ label: '목록으로', onClick: vi.fn() }}
        deniedAction={{ label: '닫기', onClick: vi.fn() }}
      />,
    );
    expect(document.querySelector('[role="alert"], button, svg')).toBeNull();
    expect(document.querySelector('[role="status"]')?.classList.contains('sr-only')).toBe(true);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    await advance(999);
    expect(fetchAnswers).toHaveBeenCalledTimes(1);
    expect(window.alert).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchAnswers).toHaveBeenCalledTimes(2);
    expect(window.alert).toHaveBeenCalledWith(
      '지원서를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.',
    );
    expect(document.querySelector('button')).toBeNull();
    await advance();
    expect(fetchAnswers).toHaveBeenCalledTimes(2);
    expect(window.alert).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="status"], [role="alert"], button')).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('재시도에 성공하면 실패 안내 없이 답변을 표시한다', async () => {
    const fetchAnswers = vi
      .fn()
      .mockRejectedValueOnce(new Error('연결 실패'))
      .mockResolvedValue([]);
    screen = await render(
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        missingAction={{ label: '목록으로', onClick: vi.fn() }}
        deniedAction={{ label: '닫기', onClick: vi.fn() }}
      />,
    );
    await advance();
    await advance();
    expect(fetchAnswers).toHaveBeenCalledTimes(2);
    expect(window.alert).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it.each([
    [404, 'APPLICATION_NOT_FOUND', '목록으로'],
    [403, 'ACCESS_DENIED', '닫기'],
    [404, 'HTTP_ERROR', '목록으로'],
    [403, 'HTTP_ERROR', '닫기'],
  ])('%s 안내에서는 자동 재시도 없이 기존 동작을 유지한다', async (status, code, label) => {
    const fetchAnswers = vi.fn(async () => {
      throw new ApiError(status as number, code as string, '');
    });
    const onClick = vi.fn();
    screen = await render(
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        missingAction={{ label: '목록으로', onClick }}
        deniedAction={{ label: '닫기', onClick }}
      />,
    );
    await advance();
    expect(fetchAnswers).toHaveBeenCalledTimes(1);
    expect(window.alert).not.toHaveBeenCalled();
    await click(getByText(document, 'button', label as string));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('403에 후속 버튼을 넘기지 않으면 문구만 보이고 버튼은 두지 않는다', async () => {
    const fetchAnswers = vi.fn(async () => {
      throw new ApiError(403, 'ACCESS_DENIED', '');
    });
    screen = await render(
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        missingAction={{ label: '목록으로', onClick: vi.fn() }}
      />,
    );
    await advance();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      '해당 지원서를 열람할 권한이 없습니다.',
    );
    expect(document.querySelector('button')).toBeNull();
    expect(fetchAnswers).toHaveBeenCalledTimes(1);
  });

  it('숨긴 탭에서는 알리지 않고 다시 표시할 때 한 번만 알린다', async () => {
    const fetchAnswers = vi.fn(async () => {
      throw new Error('연결 실패');
    });
    const view = (isActive: boolean) => (
      <ApplicantAnswersSection
        applicantId={1}
        fetchAnswers={fetchAnswers}
        isActive={isActive}
        missingAction={{ label: '목록으로', onClick: vi.fn() }}
        deniedAction={{ label: '닫기', onClick: vi.fn() }}
      />
    );
    screen = await render(view(true));
    await screen.rerender(view(false));
    await advance();
    await advance();
    expect(fetchAnswers).toHaveBeenCalledTimes(2);
    expect(window.alert).not.toHaveBeenCalled();
    expect(document.querySelector('[role="status"]')).toBeNull();
    await screen.rerender(view(true));
    expect(window.alert).toHaveBeenCalledTimes(1);
    await screen.rerender(view(false));
    await screen.rerender(view(true));
    expect(window.alert).toHaveBeenCalledTimes(1);
  });
});
