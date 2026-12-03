// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthSession } from '@/entities/auth/model/types';
import { ApiError } from '@/shared/api/apiError';
import { fake, ME } from '@/test/fakeRecruitmentApi';
import {
  click,
  getBySelector,
  getByText,
  keyDown,
  type Rendered,
  render,
  typeInto,
  waitFor,
} from '@/test/dom';

import { EvaluationManagePage } from './EvaluationManagePage';
import { SkippedApplicantsNotice } from './SkippedApplicantsNotice';

vi.mock('@/entities/recruitment/api/recruitmentApi', () => import('@/test/fakeRecruitmentApi'));

const account: AuthSession = {
  adminId: ME,
  username: 'me',
  name: '나',
  role: 'TEAM',
  teamName: '엔지니어링팀',
  track: 'ENGINEERING',
};

let screen: Rendered;

beforeEach(() => {
  fake.reset();
  sessionStorage.clear();
  // 앞 테스트가 평가 화면을 열며 쌓은 방문 기록을 지운다(남아 있으면 뒤로 가기로 화면이 닫힌다).
  window.history.replaceState(null, '');
  Element.prototype.scrollTo = () => {};
  fake.myEvaluations.set(1, {
    evaluation_id: 1,
    applicant_id: 1,
    decision: 'PASS',
    score: 5,
    memo: '저장본',
    interview_question: '',
  });
});

afterEach(() => {
  screen?.unmount();
  vi.restoreAllMocks();
});

async function renderList(viewer: AuthSession = account) {
  screen = await render(
    <EvaluationManagePage
      recruitmentId={3}
      account={viewer}
      initialTab="my"
      track="ENGINEERING"
      onOpenTrack={() => {}}
    />,
  );
}

async function openApplicant(id: number) {
  await renderList();
  const row = await waitFor(() =>
    getBySelector(document, `tr[aria-label="지원자${id} 평가 열기"]`),
  );
  await click(row);
  await waitFor(() =>
    expect(getBySelector<HTMLTextAreaElement>(document, '#review-memo').disabled).toBe(false),
  );
}

const memoField = () => getBySelector<HTMLTextAreaElement>(document, '#review-memo');
const tab = (label: string) => getByText(document, 'button', label) as HTMLButtonElement;

describe('운영진 평가 현황 본인 행 편집', () => {
  it('R-01: 행 편집을 취소해도 개인 평가 탭의 미저장 입력은 남는다', async () => {
    await openApplicant(1);
    await typeInto(memoField(), '미저장 메모');
    await click(tab('운영진 평가 현황'));
    await click(await waitFor(() => getBySelector(document, 'button[aria-label="내 평가 수정"]')));
    const rowMemo = getBySelector<HTMLTextAreaElement>(
      document,
      'textarea[aria-label="내 평가 메모"]',
    );
    expect(rowMemo.value).toBe('미저장 메모');
    await typeInto(rowMemo, '행에서 고친 메모');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await click(getByText(document, 'button', '확인'));

    await click(tab('개인 평가'));
    expect(memoField().value).toBe('미저장 메모');
    expect(fake.saved).toHaveLength(0);
  });

  it('R-02: 행 저장 중에는 입력이 잠기고, 저장 후 보낸 값이 저장 기준이 된다', async () => {
    let release = () => {};
    fake.saveGate = new Promise((resolve) => {
      release = resolve;
    });
    await openApplicant(1);
    await click(tab('운영진 평가 현황'));
    await click(await waitFor(() => getBySelector(document, 'button[aria-label="내 평가 수정"]')));
    const rowMemo = getBySelector<HTMLTextAreaElement>(
      document,
      'textarea[aria-label="내 평가 메모"]',
    );
    await typeInto(rowMemo, '행수정-저장본');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await click(getByText(document, 'button', '확인'));

    await waitFor(() => expect(fake.saved).toHaveLength(1));
    expect(rowMemo.disabled).toBe(true);
    for (const label of ['내 판정', '내 점수']) {
      expect(
        getBySelector<HTMLButtonElement>(document, `button[aria-label="${label}"]`).disabled,
      ).toBe(true);
    }
    expect(
      getBySelector<HTMLTextAreaElement>(document, 'textarea[aria-label="내 면접 추천 질문"]')
        .disabled,
    ).toBe(true);

    release();
    await waitFor(() =>
      expect(document.querySelector('textarea[aria-label="내 평가 메모"]')).toBeNull(),
    );
    expect(fake.saved[0].input.memo).toBe('행수정-저장본');
    await click(tab('개인 평가'));
    expect(memoField().value).toBe('행수정-저장본');
    // 보낸 값과 화면 값이 같으므로 저장하지 않은 수정이 없다.
    expect(getByText(document, 'button', '저장하기').hasAttribute('disabled')).toBe(true);
  });

  it('R-09: 개인 평가 저장 중에는 탭을 옮길 수 없다', async () => {
    let release = () => {};
    fake.saveGate = new Promise((resolve) => {
      release = resolve;
    });
    await openApplicant(1);
    await typeInto(memoField(), '새 메모');
    await click(getByText(document, 'button', '저장하기'));
    await waitFor(() => expect(fake.saved).toHaveLength(1));

    expect(tab('운영진 평가 현황').disabled).toBe(true);
    await click(tab('운영진 평가 현황'));
    expect(tab('개인 평가').getAttribute('aria-pressed')).toBe('true');

    release();
    await waitFor(() => expect(tab('운영진 평가 현황').disabled).toBe(false));
  });
});

describe('저장 중 표시와 포커스', () => {
  async function startSaving() {
    let release = () => {};
    fake.saveGate = new Promise((resolve) => {
      release = resolve;
    });
    await openApplicant(1);
    await typeInto(memoField(), '새 메모');
    const save = getByText(document, 'button', '저장하기');
    save.focus();
    await click(save);
    await waitFor(() => expect(fake.saved).toHaveLength(1));
    // 브라우저는 잠긴 요소의 포커스를 body로 보낸다. jsdom은 그러지 않아 body로 직접 옮겨 흉내 낸다.
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute('tabindex');
    return release;
  }
  const form = () => getBySelector(document, 'form[aria-label="개인 평가"]');

  it('저장 중에는 aria-busy와 "저장 중…" 문구가 보이고, 끝나면 사라진다', async () => {
    const release = await startSaving();
    expect(form().getAttribute('aria-busy')).toBe('true');
    expect(form().querySelector('button[type="submit"]')?.textContent).toContain('저장 중…');
    release();
    await waitFor(() => expect(form().getAttribute('aria-busy')).toBe('false'));
    expect(form().querySelector('button[type="submit"]')?.textContent).toBe('저장하기');
  });

  it('저장에 성공하면 body에 빠진 포커스를 입력 영역으로 되돌린다(저장 버튼은 잠김)', async () => {
    const release = await startSaving();
    expect(document.activeElement).toBe(document.body);
    release();
    await waitFor(() =>
      expect(document.activeElement).toBe(form().querySelector('.review-scroll')),
    );
  });

  it('저장 중 다른 곳으로 옮긴 포커스는 건드리지 않는다', async () => {
    const release = await startSaving();
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    outside.focus();
    release();
    await waitFor(() => expect(form().getAttribute('aria-busy')).toBe('false'));
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});

describe('저장 뒤 이동의 포커스', () => {
  it('"저장 후 이동"으로 다음 지원자에 가면 포커스가 잠겼던 다음 버튼으로 돌아온다', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let release = () => {};
    fake.saveGate = new Promise((resolve) => {
      release = resolve;
    });
    await openApplicant(1);
    await typeInto(memoField(), '새 메모');
    const next = getBySelector<HTMLButtonElement>(document, 'button[aria-label="다음 지원자"]');
    next.focus();
    await click(next);
    await waitFor(() => expect(fake.saved).toHaveLength(1));
    // 브라우저는 잠긴 버튼의 포커스를 body로 보낸다. jsdom은 그러지 않아 직접 흉내 낸다.
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute('tabindex');

    release();
    await waitFor(() => expect(document.activeElement).toBe(next));
  });
});

describe('입력 길이와 저장 실패', () => {
  const over = '가'.repeat(20_001);

  it('R-03: 의견이 20,000자를 넘으면 저장하지 않고 알림 창만 띄우며 입력은 그대로 둔다', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await openApplicant(1);
    await typeInto(memoField(), over);
    await click(getByText(document, 'button', '저장하기'));

    expect(alert).toHaveBeenCalledWith('평가 의견은 20,000자 이내로 입력해 주세요.');
    expect(fake.saved).toHaveLength(0);
    expect(memoField().value).toBe(over);
    expect(memoField().maxLength).toBe(-1);
  });

  it('R-15: 행 편집도 같은 한도를 쓰고, 저장할지 묻기 전에 알린다', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openApplicant(1);
    await click(tab('운영진 평가 현황'));
    await click(await waitFor(() => getBySelector(document, 'button[aria-label="내 평가 수정"]')));
    await typeInto(
      getBySelector<HTMLTextAreaElement>(document, 'textarea[aria-label="내 면접 추천 질문"]'),
      over,
    );
    await click(getByText(document, 'button', '확인'));

    expect(alert).toHaveBeenCalledWith('면접 추천 질문은 20,000자 이내로 입력해 주세요.');
    expect(confirm).not.toHaveBeenCalled();
    expect(fake.saved).toHaveLength(0);
  });

  it('C-05: 서버 저장 실패는 알림 창 대신 토스트로 알리고 입력을 유지한다', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    fake.saveError = new Error('500');
    await openApplicant(1);
    await typeInto(memoField(), '실패할 메모');
    await click(getByText(document, 'button', '저장하기'));

    const toast = await waitFor(() => getBySelector(document, '[role="alert"].fixed'));
    expect(toast.textContent).toBe('지원자1: 평가를 저장하지 못했습니다.');
    expect(toast.className).toContain('bg-rose-700');
    expect(alert).not.toHaveBeenCalled();
    expect(memoField().value).toBe('실패할 메모');
  });

  it('C-05: 같은 저장을 다시 시도해 성공하면 실패 알림이 성공 알림으로 바뀐다', async () => {
    fake.saveError = new Error('500');
    await openApplicant(1);
    await typeInto(memoField(), '다시 저장할 메모');
    await click(getByText(document, 'button', '저장하기'));
    await waitFor(() => getBySelector(document, '[role="alert"].fixed'));

    fake.saveError = null;
    await click(getByText(document, 'button', '저장하기'));
    const toast = await waitFor(() => getBySelector(document, '[role="status"].fixed'));
    expect(toast.textContent).toBe('평가가 저장되었습니다.');
    expect(document.querySelector('[role="alert"].fixed')).toBeNull();
  });
});

describe('지원자별 실패 토스트 유지', () => {
  const superAccount: AuthSession = { ...account, role: 'SUPER', teamName: '대표진' };
  const pickFinal = async (id: number, label: string) => {
    await click(
      await waitFor(() => getBySelector(document, `button[aria-label="지원자${id} 최종 평가"]`)),
    );
    await click(getByText(document, '[role="option"]', label));
  };

  it('A의 최종 판정 실패 뒤 B가 성공해도 A의 실패 알림이 남고, A를 다시 저장해 성공하면 바뀐다', async () => {
    await renderList(superAccount);
    fake.finalDecisionError = new Error('PATCH 실패');
    await pickFinal(1, '합격');
    await waitFor(() => getBySelector(document, '[role="alert"].fixed'));

    fake.finalDecisionError = null;
    await pickFinal(2, '합격');
    await waitFor(() =>
      expect(
        (getBySelector(document, 'button[aria-label="지원자2 최종 평가"]') as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    // 남은 실패 알림은 B가 아니라 A의 실패임을 이름으로 알 수 있어야 한다.
    expect(getBySelector(document, '[role="alert"].fixed').textContent).toMatch(/^지원자1: /);
    expect(document.querySelector('[role="status"].fixed')).toBeNull();

    await pickFinal(1, '합격');
    await waitFor(() => getBySelector(document, '[role="status"].fixed'));
    expect(document.querySelector('[role="alert"].fixed')).toBeNull();
  });

  it('A의 내 평가 저장 실패 뒤 A의 최종 판정이 성공해도 실패 알림이 남는다', async () => {
    fake.saveError = new Error('500');
    await renderList(superAccount);
    await click(getBySelector(document, 'tr[aria-label="지원자1 평가 열기"]'));
    await waitFor(() =>
      expect(getBySelector<HTMLTextAreaElement>(document, '#review-memo').disabled).toBe(false),
    );
    await typeInto(memoField(), '실패할 메모');
    await click(getByText(document, 'button', '저장하기'));
    await waitFor(() => getBySelector(document, '[role="alert"].fixed'));
    await click(getBySelector(document, 'button[aria-label="지원자 목록으로"]'));

    await pickFinal(1, '보류');
    await waitFor(() =>
      expect(
        (getBySelector(document, 'button[aria-label="지원자1 최종 평가"]') as HTMLButtonElement)
          .textContent,
      ).toBe('보류'),
    );
    expect(document.querySelector('[role="alert"].fixed')).not.toBeNull();
    expect(document.querySelector('[role="status"].fixed')).toBeNull();
  });
});

describe('지원자를 옮겨도 실패 알림 유지', () => {
  // 목록으로 돌아가면 브라우저 뒤로 가기(history.back)가 비동기로 끝난다. 끝나기 전에 다음 행을 열면 늦게 온 popstate가 그 화면을 닫으므로 기다린다.
  const backToList = async () => {
    const popped = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    await click(getBySelector(document, 'button[aria-label="지원자 목록으로"]'));
    await popped;
  };

  it('A의 내 평가 저장 실패 뒤 B의 평가 화면을 열어도 A의 실패 알림이 남고, 성공 알림은 닫힌다', async () => {
    // 저장하지 않은 입력이 있는 채로 목록으로 돌아가면 저장할지 묻는다. 이 시험은 저장하지 않고 나가는 쪽(취소)을 고른다.
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    fake.saveError = new Error('500');
    // 지원자 1·2가 모두 보이는 계정으로 연다.
    await renderList({ ...account, role: 'SUPER', teamName: '대표진' });
    await click(await waitFor(() => getBySelector(document, 'tr[aria-label="지원자1 평가 열기"]')));
    await waitFor(() => expect(memoField().disabled).toBe(false));
    await typeInto(memoField(), '실패할 메모');
    await click(getByText(document, 'button', '저장하기'));
    await waitFor(() => getBySelector(document, '[role="alert"].fixed'));
    await backToList();
    await click(await waitFor(() => getBySelector(document, 'tr[aria-label="지원자2 평가 열기"]')));
    await waitFor(() => expect(memoField().disabled).toBe(false));
    expect(getBySelector(document, '[role="alert"].fixed').textContent).toMatch(/^지원자1: /);

    // B 저장 성공은 A의 실패를 덮지 않는다. A의 실패를 닫은 뒤의 성공 알림은 다음 지원자 화면을 열면 닫힌다.
    fake.saveError = null;
    await click(getBySelector(document, 'button[aria-label="알림 닫기"]'));
    await typeInto(memoField(), '성공할 메모');
    await click(getBySelector(document, 'button[data-decision="PASS"]'));
    await click(getByText(document, 'button', '저장하기'));
    await waitFor(() => getBySelector(document, '[role="status"].fixed'));
    await backToList();
    await click(await waitFor(() => getBySelector(document, 'tr[aria-label="지원자1 평가 열기"]')));
    await waitFor(() => expect(memoField().disabled).toBe(false));
    expect(document.querySelector('[role="status"].fixed')).toBeNull();
  });
});

describe('C-03 최종 평가 저장 실패 후 재조회 실패', () => {
  it('이미 보이던 표를 남기고 표 위에 안내와 다시 불러오기 버튼을 둔다', async () => {
    fake.finalDecisionError = new Error('PATCH 실패');
    await renderList({ ...account, role: 'SUPER', teamName: '대표진' });
    const button = await waitFor(() =>
      getBySelector(document, 'button[aria-label="지원자1 최종 평가"]'),
    );
    fake.listErrors = [new Error('GET 실패')];
    await click(button);
    await click(getByText(document, '[role="option"]', '합격'));

    await waitFor(() =>
      getByText(
        document,
        'p',
        '목록을 새로 불러오지 못했습니다. 마지막으로 불러온 목록을 표시합니다.',
      ),
    );
    expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(
      getByText(document, '[role="alert"].fixed', '지원자1: 평가를 저장하지 못했습니다.'),
    ).toBeTruthy();

    await click(getByText(document, 'button', '다시 불러오기'));
    await waitFor(() => expect(document.body.textContent).not.toContain('목록을 새로 불러오지'));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(3);
  });
});

describe('재조회가 권한 없음(403)으로 거절될 때', () => {
  it('이미 보이던 지원자 표를 숨기고 권한 안내만 둔다', async () => {
    fake.finalDecisionError = new Error('PATCH 실패');
    await renderList({ ...account, role: 'SUPER', teamName: '대표진' });
    const button = await waitFor(() =>
      getBySelector(document, 'button[aria-label="지원자1 최종 평가"]'),
    );
    fake.listErrors = [new ApiError(403, 'ACCESS_DENIED', '')];
    await click(button);
    await click(getByText(document, '[role="option"]', '합격'));

    await waitFor(() => expect(document.body.textContent).toContain('볼 수 있는 권한이 없습니다.'));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);

    // 다시 시도가 연결 오류로 끝나도 숨긴 표를 다시 보이지 않는다.
    fake.listErrors = [new Error('연결 끊김')];
    await click(getByText(document, 'button', '다시 시도'));
    await waitFor(() => expect(fake.listErrors).toHaveLength(0));
    // 다시 시도 뒤 한 번 실패하면 바로 실패 화면이 된다. 이때도 숨긴 표는 다시 보이지 않는다.
    await waitFor(() => expect(document.body.textContent).toContain('목록을 불러오지 못했습니다.'));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);

    // 다시 시도해 성공하면 표가 돌아온다.
    await click(getByText(document, 'button', '다시 시도'));
    await waitFor(() => expect(document.querySelectorAll('tbody tr')).toHaveLength(3));
  });
});

describe('지원자 이동 키', () => {
  const position = () => getBySelector(document, '.review-toolbar span').textContent?.trim();

  it('R-07·C-07: 점수 목록이 열린 동안 →로 이동하지 않고 저장 요청도 없다', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    await openApplicant(2);
    await click(getBySelector(document, 'button[data-decision="FAIL"]'));
    const scoreButton = getBySelector(document, 'button[aria-label="점수"]');
    await click(scoreButton);
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();

    await keyDown(document.body, 'ArrowRight');
    expect(position()).toBe('2 / 3');
    expect(confirm).not.toHaveBeenCalled();
    expect(fake.saved).toHaveLength(0);

    // 목록을 닫으면 다시 이동할 수 있다(입력이 있으니 저장할지 묻는다).
    await keyDown(scoreButton, 'Escape');
    confirm.mockReturnValue(false);
    await keyDown(document.body, 'ArrowRight');
    expect(confirm).toHaveBeenCalled();
  });

  it('R-08: 키를 누르고 있어 반복되는 입력은 무시한다', async () => {
    await openApplicant(2);
    await keyDown(document.body, 'ArrowRight', { repeat: true });
    expect(position()).toBe('2 / 3');
    await keyDown(document.body, 'ArrowRight');
    await waitFor(() => expect(position()).toBe('3 / 3'));
  });
});

describe('V-10 최종 평가 저장 중 화면 왕복', () => {
  it('상세에 다녀와도 저장이 끝날 때까지 그 행을 잠그고 고른 값을 보인다', async () => {
    let release = () => {};
    fake.finalDecisionGate = new Promise((resolve) => {
      release = resolve;
    });
    await renderList({ ...account, role: 'SUPER', teamName: '대표진' });
    const finalButton = () =>
      getBySelector<HTMLButtonElement>(document, 'button[aria-label="지원자1 최종 평가"]');
    await click(await waitFor(finalButton));
    await click(getByText(document, '[role="option"]', '보류'));
    expect(finalButton().disabled).toBe(true);

    await click(getBySelector(document, 'tr[aria-label="지원자2 평가 열기"]'));
    await waitFor(() => getBySelector(document, '#review-memo'));
    await click(getBySelector(document, 'button[aria-label="지원자 목록으로"]'));

    await waitFor(finalButton);
    expect(finalButton().disabled).toBe(true);
    expect(finalButton().textContent).toBe('보류');

    release();
    await waitFor(() => expect(finalButton().disabled).toBe(false));
    expect(finalButton().textContent).toBe('보류');
  });
});

describe('로그인 만료 뒤 초안 복구와 화면 기억', () => {
  const keepDraftOf = (adminId: number) =>
    sessionStorage.setItem(
      'boaz_recruit_drafts',
      JSON.stringify({
        [`${adminId}:3:1`]: {
          draft: { decision: 'HOLD', score: 3, memo: '만료 전 쓰던 메모', interview_question: '' },
          savedAt: Date.now(),
        },
      }),
    );

  it('같은 계정이면 서버 값을 저장 기준으로 두고 미저장 입력으로 되살린다(자동 저장 없음)', async () => {
    keepDraftOf(ME);
    await openApplicant(1);
    expect(memoField().value).toBe('만료 전 쓰던 메모');
    expect(getByText(document, 'button', '저장하기').hasAttribute('disabled')).toBe(false);
    expect(fake.saved).toHaveLength(0);
    expect(sessionStorage.getItem('boaz_recruit_drafts')).toBeNull();
    expect(document.body.textContent).toContain(
      '저장하지 않은 입력을 복구했습니다. 저장해야 반영됩니다.',
    );
  });

  it('다른 계정이 남긴 초안은 보이지 않고 복구 안내도 없다', async () => {
    keepDraftOf(ME + 1);
    await openApplicant(1);
    expect(memoField().value).toBe('저장본');
    expect(document.body.textContent).not.toContain(
      '저장하지 않은 입력을 복구했습니다. 저장해야 반영됩니다.',
    );
  });

  it('보던 지원자 화면은 같은 계정·공고일 때만 되살린다', async () => {
    const detail = { recruitmentId: 3, applicantId: 1, tab: 'review', queue: [3, 2, 1] };
    sessionStorage.setItem('boaz_recruit_detail', JSON.stringify({ ...detail, adminId: ME + 1 }));
    await renderList();
    await waitFor(() => getBySelector(document, 'tr[aria-label="지원자1 평가 열기"]'));
    expect(document.querySelector('#review-memo')).toBeNull();
    screen.unmount();

    sessionStorage.setItem('boaz_recruit_detail', JSON.stringify({ ...detail, adminId: ME }));
    await renderList();
    await waitFor(() => expect(memoField().value).toBe('저장본'));
  });
});

describe('잘못된 목록 응답', () => {
  it('한 건의 상태 값만 모르면 그 건만 빼고 나머지를 그리며 뺀 지원서 id를 알린다', async () => {
    fake.summaries = [
      { ...fake.summaries[0], status: 'WITHDRAWN' as never },
      ...fake.summaries.slice(1),
    ];
    await renderList();
    await waitFor(() => expect(document.querySelectorAll('tbody tr')).toHaveLength(2));
    expect(
      getByText(
        document,
        '[role="alert"]',
        '지원서 1건(id 1)은 정보를 확인할 수 없어 목록에서 뺐습니다. 서비스운영팀에 알려 주시고, 해결 전에는 서류 평가를 마감하지 마세요.',
      ),
    ).toBeTruthy();
    expect(document.querySelector('tr[aria-label="지원자1 평가 열기"]')).toBeNull();
  });
});

describe('평가 중 목록에서 빠진 지원서', () => {
  it('이전·다음 이동이 빠진 지원서를 건너뛰고 상세 화면에도 빠진 지원서 안내를 보인다', async () => {
    // 새로고침으로 되살린 평가 화면의 순서(3, 2, 1)에 있는 2번 지원서가 다시 읽은 목록에서는 빠져 있다.
    fake.summaries = [
      fake.summaries[0],
      { ...fake.summaries[1], status: 'WITHDRAWN' as never },
      fake.summaries[2],
    ];
    sessionStorage.setItem(
      'boaz_recruit_detail',
      JSON.stringify({
        recruitmentId: 3,
        applicantId: 1,
        tab: 'review',
        queue: [3, 2, 1],
        adminId: ME,
      }),
    );
    await renderList();
    const position = () => getBySelector(document, '.review-toolbar span').textContent?.trim();
    await waitFor(() => expect(position()).toBe('2 / 2'));
    expect(
      [...document.querySelectorAll('[role="alert"]')].some((el) =>
        el.textContent?.startsWith('목록에 없는 지원서 1건은 이동 대상에서 뺐습니다.'),
      ),
    ).toBe(true);

    await keyDown(document.body, 'ArrowLeft');
    await waitFor(() => expect(position()).toBe('1 / 2'));
  });

  const skippedNotice = () =>
    [...document.querySelectorAll('[role="alert"]')].some((el) =>
      el.textContent?.startsWith('지원서 1건(id 1)'),
    );
  async function renderWithSkippedAndFailingReload(error: Error) {
    fake.summaries = [
      { ...fake.summaries[0], status: 'WITHDRAWN' as never },
      ...fake.summaries.slice(1),
    ];
    fake.finalDecisionError = new Error('PATCH 실패');
    await renderList({ ...account, role: 'SUPER', teamName: '대표진' });
    const button = await waitFor(() =>
      getBySelector(document, 'button[aria-label="지원자2 최종 평가"]'),
    );
    expect(skippedNotice()).toBe(true);
    fake.listErrors = [error];
    await click(button);
    await click(getByText(document, '[role="option"]', '합격'));
  }

  it('표가 남는 일시 오류 재조회 실패에서는 빠진 지원서 안내도 남는다', async () => {
    await renderWithSkippedAndFailingReload(new Error('GET 실패'));
    await waitFor(() => getByText(document, 'button', '다시 불러오기'));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(skippedNotice()).toBe(true);
  });

  it('403으로 목록을 숨기면 빠진 지원서 안내도 숨긴다', async () => {
    await renderWithSkippedAndFailingReload(new ApiError(403, 'ACCESS_DENIED', ''));
    await waitFor(() => expect(document.body.textContent).toContain('볼 수 있는 권한이 없습니다.'));
    expect(skippedNotice()).toBe(false);
  });

  it('남은 지원자가 1명이면 이전·다음 버튼이 잠기고 이유를 보인다', async () => {
    fake.summaries = fake.summaries.map((item) =>
      item.id === 1 ? item : { ...item, status: 'WITHDRAWN' as never },
    );
    sessionStorage.setItem(
      'boaz_recruit_detail',
      JSON.stringify({
        recruitmentId: 3,
        applicantId: 1,
        tab: 'review',
        queue: [3, 2, 1],
        adminId: ME,
      }),
    );
    await renderList();
    await waitFor(() =>
      expect(getBySelector(document, '.review-toolbar span').textContent?.trim()).toBe('1 / 1'),
    );
    for (const label of ['이전 지원자', '다음 지원자']) {
      const button = getBySelector<HTMLButtonElement>(document, `button[aria-label="${label}"]`);
      expect(button.disabled).toBe(true);
      expect(button.title).toBe('이동할 다른 지원자가 없습니다');
    }
  });
});

describe('빠진 지원서 안내의 id 범위', () => {
  const notice = async (count: number, variant: 'list' | 'detail' = 'list') => {
    screen = await render(
      <SkippedApplicantsNotice
        ids={Array.from({ length: count }, (_, index) => index + 1)}
        variant={variant}
      />,
    );
    return getBySelector(document, '[role="alert"]').textContent ?? '';
  };

  it('id는 앞 20개만 적고 나머지는 외 N건과 표시 한도로 알린다', async () => {
    const text = await notice(23);
    expect(text).toContain('지원서 23건(id 1, 2,');
    expect(text).toContain('19, 20 외 3건, 앞 20건만 표시)');
    expect(text).not.toContain('21,');
  });

  it('경계: 정확히 20개는 외가 없고 21개는 외 1건이다', async () => {
    expect(await notice(20)).not.toContain('외');
    screen.unmount();
    expect(await notice(21)).toContain('20 외 1건');
  });

  it('상세 안내는 마감 경고를 덧붙이되 1280px 한 줄에 들어갈 만큼 짧다', async () => {
    const text = await notice(3, 'detail');
    expect(text).toContain('해결 전에는 서류 평가를 마감하지 마세요.');
    // 본문 폭(약 970px)에 14px 글자로 한 줄에 들어가는 문자 수 안쪽이어야 한다.
    expect(text.length).toBeLessThan(75);
  });

  it('상세 화면에서는 이동 대상에서 뺐다고 알린다', async () => {
    expect(await notice(1, 'detail')).toContain('이동 대상에서 뺐습니다');
    screen.unmount();
    // 상세에서는 id를 나열하지 않는다.
    const detail = await notice(23, 'detail');
    expect(detail).toContain('23건');
    expect(detail).not.toContain('id 1');
    expect(detail).not.toMatch(/\d, \d/);
    screen.unmount();
    expect(await notice(1)).toContain('목록에서 뺐습니다');
  });
});
