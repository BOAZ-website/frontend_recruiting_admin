// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthSession } from '@/entities/auth/model/types';
import { fake, summaryOf } from '@/test/fakeRecruitmentApi';
import { click, getBySelector, getByText, type Rendered, render, waitFor } from '@/test/dom';

import { EvaluationManagePage } from './EvaluationManagePage';

vi.mock('@/entities/recruitment/api/recruitmentApi', () => import('@/test/fakeRecruitmentApi'));

const ownTrackAccount: AuthSession = {
  adminId: 7,
  username: 'me',
  name: '나',
  role: 'TEAM',
  teamName: '엔지니어링팀',
  track: 'ENGINEERING',
};

const nextLeader: AuthSession = { ...ownTrackAccount, role: 'SUPER', teamName: '차기대표진' };

let screen: Rendered;

beforeEach(() => {
  fake.reset();
  sessionStorage.clear();
  // 가짜 API는 계정과 관계없이 같은 목록을 준다. 범위 밖 지원서도 넣어 화면의 부문 조건까지 시험한다.
  fake.summaries = [
    summaryOf(1),
    summaryOf(2, { status: 'DRAFT', submitted_at: null }),
    summaryOf(3, { track: 'ANALYSIS' }),
    summaryOf(4, { status: 'DRAFT', submitted_at: null, track: 'ANALYSIS' }),
    // 부문을 고르지 않은 임시저장. 서버는 track을 null로 줄 수 있지만 DTO 타입에는 없다(applicantResponse.test와 같은 방식).
    summaryOf(5, { status: 'DRAFT', submitted_at: null, track: null as never }),
  ];
});

afterEach(() => {
  screen?.unmount();
  vi.restoreAllMocks();
});

async function renderOverview(viewer: AuthSession) {
  screen = await render(
    <EvaluationManagePage
      recruitmentId={3}
      account={viewer}
      initialTab="applicants"
      track="ENGINEERING"
      onOpenTrack={() => {}}
    />,
  );
  await waitFor(() => getBySelector(document, 'tr[aria-label="지원자1 지원서 상세"]'));
}

const rowNames = () =>
  [...document.querySelectorAll('tbody tr')].map((row) => row.getAttribute('aria-label'));

const optionLabels = () =>
  [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent?.trim());

async function pick(filterLabel: string, optionLabel: string) {
  await click(getBySelector(document, `button[aria-label="${filterLabel}"]`));
  await click(getByText(document, '[role="option"]', optionLabel));
}

describe('#51 본인 부문 계정의 전체 지원 현황', () => {
  it('본인 부문의 제출 완료와 임시저장을 모두 보이고, 임시저장은 뒤에 둔다', async () => {
    await renderOverview(ownTrackAccount);
    expect(rowNames()).toEqual(['지원자1 지원서 상세', '지원자2 지원서 상세']);
  });

  it('제출 상태·부문 필터가 보이고 상태 필터로 임시저장만 남길 수 있다', async () => {
    await renderOverview(ownTrackAccount);
    getBySelector(document, 'button[aria-label="부문 필터"]');
    await pick('제출 상태 필터', '임시저장');
    expect(rowNames()).toEqual(['지원자2 지원서 상세']);
  });

  it('부문 필터에는 전체와 본인 부문만 있다', async () => {
    await renderOverview(ownTrackAccount);
    await click(getBySelector(document, 'button[aria-label="부문 필터"]'));
    expect(optionLabels()).toEqual(['전체', '엔지니어링']);
  });

  it('임시저장 상세에도 답변을 보이고 평가 버튼만 없으며, 같은 부문 제출 완료에는 버튼이 있다', async () => {
    fake.answers.set(2, [
      {
        question_id: 1,
        label: null,
        category: 'COMMON',
        type: 'TEXT',
        content: '지원 동기',
        order_num: 1,
        answer: '작성 중인 답변',
      },
    ]);
    await renderOverview(ownTrackAccount);
    await click(getBySelector(document, 'tr[aria-label="지원자2 지원서 상세"]'));
    await waitFor(() => expect(document.body.textContent).toContain('작성 중인 답변'));
    expect(() => getByText(document, 'button', '평가 →')).toThrow();
    await click(getBySelector(document, 'button[aria-label="지원서 상세 닫기"]'));
    await click(getBySelector(document, 'tr[aria-label="지원자1 지원서 상세"]'));
    getByText(document, 'button', '평가 →');
  });
});

describe('#51 차기대표진 전체 지원 현황(회귀 방지)', () => {
  it('부문을 고르지 않은 임시저장까지 전 부문을 그대로 보인다', async () => {
    await renderOverview(nextLeader);
    expect(rowNames()).toHaveLength(5);
  });

  it('부문 필터에 모든 부문이 있다', async () => {
    await renderOverview(nextLeader);
    await click(getBySelector(document, 'button[aria-label="부문 필터"]'));
    expect(optionLabels()).toEqual(['전체', 'AI', '시각화', '엔지니어링']);
  });
});
