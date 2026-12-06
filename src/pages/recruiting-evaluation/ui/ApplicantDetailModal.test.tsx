// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/apiError';

import { click, getBySelector, keyDown, render, type Rendered } from '@/test/dom';

import type { ApplicantEvaluationDto } from '../model/types';
import { ApplicantDetailModal } from './ApplicantDetailModal';

let screen: Rendered;
afterEach(() => screen?.unmount());

function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      <button type="button" id="opener">
        열기
      </button>
      {open && (
        <ApplicantDetailModal
          applicant={{ id: 7, name: '홍길동' } as ApplicantEvaluationDto}
          fetchAnswers={() => Promise.resolve([])}
          onClose={onClose}
          withAnswers={false}
        />
      )}
    </>
  );
}

describe('지원서 상세 창 포커스', () => {
  it.each([
    [403, '해당 지원서를 열람할 권한이 없습니다.'],
    [404, '지원서를 찾을 수 없습니다.'],
  ])(
    '%s에서는 가운데 문구만 표시하고 상단 닫기와 하단 평가를 유지한다',
    async (status, message) => {
      const fetchAnswers = vi.fn(async () => {
        throw new ApiError(status as number, 'HTTP_ERROR', '');
      });
      const onClose = vi.fn();
      const onEvaluate = vi.fn();
      screen = await render(
        <ApplicantDetailModal
          applicant={
            { id: 7, name: '확인용 지원자', status: 'SUBMITTED' } as ApplicantEvaluationDto
          }
          fetchAnswers={fetchAnswers}
          onClose={onClose}
          onEvaluate={onEvaluate}
        />,
      );
      const alert = getBySelector(document, '[role="alert"]');
      expect(alert.textContent).toBe(message);
      expect(alert.classList.contains('items-center')).toBe(true);
      expect(alert.classList.contains('justify-center')).toBe(true);
      expect(alert.querySelector('button')).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(fetchAnswers).toHaveBeenCalledTimes(1);
      await click(getBySelector(document, '.review-link-button'));
      expect(onEvaluate).toHaveBeenCalledWith(7);
      await click(getBySelector(document, 'button[aria-label="지원서 상세 닫기"]'));
      expect(onClose).toHaveBeenCalledTimes(1);
    },
  );

  it('404면 창을 닫지 않고 뒤의 목록을 한 번 다시 읽게 한다', async () => {
    const onMissing = vi.fn();
    const onClose = vi.fn();
    screen = await render(
      <ApplicantDetailModal
        applicant={{ id: 7, name: '확인용 지원자', status: 'SUBMITTED' } as ApplicantEvaluationDto}
        fetchAnswers={async () => {
          throw new ApiError(404, 'HTTP_ERROR', '');
        }}
        onClose={onClose}
        onMissing={onMissing}
      />,
    );
    expect(getBySelector(document, '[role="alert"]').textContent).toBe(
      '지원서를 찾을 수 없습니다.',
    );
    expect(onMissing).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('403이면 목록을 다시 읽지 않는다', async () => {
    const onMissing = vi.fn();
    screen = await render(
      <ApplicantDetailModal
        applicant={{ id: 7, name: '확인용 지원자', status: 'SUBMITTED' } as ApplicantEvaluationDto}
        fetchAnswers={async () => {
          throw new ApiError(403, 'HTTP_ERROR', '');
        }}
        onClose={() => {}}
        onMissing={onMissing}
      />,
    );
    expect(onMissing).not.toHaveBeenCalled();
  });

  it('열면 제목으로 포커스가 가고, 닫으면 연 버튼으로 돌아간다', async () => {
    screen = await render(<Harness open={false} onClose={() => {}} />);
    const opener = getBySelector<HTMLButtonElement>(document, '#opener');
    opener.focus();

    await screen.rerender(<Harness open onClose={() => {}} />);
    expect(document.activeElement).toBe(getBySelector(document, '#applicant-detail-7'));

    await screen.rerender(<Harness open={false} onClose={() => {}} />);
    expect(document.activeElement).toBe(opener);
  });

  it('제목에 포커스가 있을 때 Shift+Tab은 창 밖으로 나가지 않고 창 안 마지막 요소로 간다', async () => {
    screen = await render(<Harness open onClose={() => {}} />);
    expect(document.activeElement).toBe(getBySelector(document, '#applicant-detail-7'));
    const event = await keyDown(document.activeElement!, 'Tab', { shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    const panel = getBySelector(document, '[role="dialog"]');
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(getBySelector(document, '#applicant-detail-7'));
  });

  it('값이 없는 칸은 "-"를 화면 읽기 프로그램에서 숨기고 "정보 없음"으로 읽게 한다', async () => {
    screen = await render(<Harness open onClose={() => {}} />);
    const empty = getBySelector(document, '.review-empty-value');
    expect(getBySelector(empty, '[aria-hidden="true"]').textContent).toBe('-');
    expect(getBySelector(empty, '.sr-only').textContent).toBe('정보 없음');
  });

  it('인적사항 묶음이 Tab 순서에 들어 창 안을 돌 때 멈춘다', async () => {
    screen = await render(<Harness open onClose={() => {}} />);
    const info = getBySelector<HTMLElement>(document, 'dl[aria-label="인적사항"]');
    expect(info.tabIndex).toBe(0);
    // 답변 없이 연 창에서는 인적사항이 마지막이라, 제목에서 Shift+Tab을 누르면 인적사항으로 간다.
    await keyDown(document.activeElement!, 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(info);
  });

  it('Escape·닫기 버튼 동작은 그대로다', async () => {
    let closed = 0;
    screen = await render(<Harness open onClose={() => (closed += 1)} />);
    await keyDown(document.body, 'Escape');
    await click(getBySelector(document, 'button[aria-label="지원서 상세 닫기"]'));
    expect(closed).toBe(2);
  });
});
