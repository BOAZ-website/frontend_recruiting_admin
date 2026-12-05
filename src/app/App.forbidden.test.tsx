// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthSession } from '@/entities/auth/model/types';
import { FORBIDDEN_MESSAGE } from '@/pages/recruiting-evaluation/model/applicantResponse';
import { render, type Rendered, waitFor } from '@/test/dom';

import App from './App';

const restored = vi.hoisted(() => ({ session: null as AuthSession | null }));
// 목록을 403으로 거절할 메뉴. 'applicants' 또는 부문 이름.
const denied = vi.hoisted(() => ({ menus: new Set<string>() }));

vi.mock('@/entities/auth/api/authApi', () => ({
  INVALID_ACCOUNT_MESSAGE: '계정 정보를 확인할 수 없습니다.',
  login: vi.fn(),
  logout: vi.fn(() => Promise.resolve()),
  restoreSession: vi.fn(() =>
    Promise.resolve(
      restored.session ? { status: 'ok', session: restored.session } : { status: 'signedOut' },
    ),
  ),
}));
vi.mock('@/entities/recruitment/api/recruitmentApi', () => ({
  fetchRecruitments: vi.fn(() =>
    Promise.resolve([
      {
        recruitment_id: 3,
        term: 27,
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        is_active: true,
      },
    ]),
  ),
}));
// 화면은 보는 메뉴만 적고, 거절할 메뉴면 그린 뒤 onForbidden을 부른다(목록 403과 같다).
vi.mock('@/pages/recruiting-evaluation/ui/EvaluationManagePage', async () => {
  const { useEffect, useRef, useState } = await import('react');
  return {
    EvaluationManagePage: ({
      initialTab,
      track,
      onForbidden,
    }: {
      initialTab: 'applicants' | 'my';
      track: string;
      onForbidden?: () => boolean;
    }) => {
      const key = initialTab === 'my' ? track : 'applicants';
      // 실제 목록처럼 메뉴마다(다시 읽을 때마다) 한 번만 부른다.
      const onForbiddenRef = useRef(onForbidden);
      useEffect(() => {
        onForbiddenRef.current = onForbidden;
      });
      // true(옮길 곳 없음)면 실제 목록처럼 같은 메뉴를 다시 읽는다.
      const [attempt, setAttempt] = useState(0);
      useEffect(() => {
        if (denied.menus.has(key) && onForbiddenRef.current?.()) setAttempt((value) => value + 1);
      }, [key, attempt]);
      return <p data-testid="page">{key}</p>;
    },
  };
});

const account = (overrides: Partial<AuthSession>): AuthSession => ({
  adminId: 2,
  username: 'me',
  name: '나',
  role: 'TEAM',
  teamName: '엔지니어링팀',
  track: 'ENGINEERING',
  ...overrides,
});

let screen: Rendered;
const page = () => document.querySelector('[data-testid="page"]')?.textContent ?? null;

beforeEach(() => {
  sessionStorage.clear();
  restored.session = account({});
});

afterEach(() => {
  screen?.unmount();
  vi.restoreAllMocks();
});

describe('목록이 403으로 거절될 때', () => {
  it('알림창을 한 번 띄우고 거절되지 않은 메뉴로 옮긴다', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    denied.menus = new Set(['applicants']);

    screen = await render(<App />);

    await waitFor(() => expect(page()).toBe('ENGINEERING'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(FORBIDDEN_MESSAGE);
  });

  it('옮길 메뉴가 없으면 알림창의 확인을 누를 때마다 지금 메뉴를 다시 읽고, 권한이 생기면 그 메뉴를 연다', async () => {
    denied.menus = new Set(['applicants', 'ENGINEERING']);
    // 알림창을 세 번 닫은 뒤에 권한이 생긴다.
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {
      if (alert.mock.calls.length >= 3) denied.menus = new Set();
    });

    screen = await render(<App />);

    await waitFor(() => expect(page()).toBe('ENGINEERING'));
    // 처음 거절(옮김) 한 번 + 옮길 곳이 없어 다시 읽을 때마다 한 번.
    expect(alert).toHaveBeenCalledTimes(3);
    expect(alert).toHaveBeenCalledWith(FORBIDDEN_MESSAGE);
  });
});
