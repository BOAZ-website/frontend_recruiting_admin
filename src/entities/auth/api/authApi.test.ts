// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/shared/api/apiError';
import {
  adminIdOfToken,
  api,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '@/shared/api/client';

import { login, logout, restoreSession, sessionOf } from './authApi';

vi.mock('@/shared/api/client', async () => {
  const { ApiError: Error } = await import('@/shared/api/apiError');
  return {
    ApiError: Error,
    adminIdOfToken: vi.fn(() => 7),
    getAccessToken: vi.fn(() => 'token'),
    setAccessToken: vi.fn(),
    refreshAccessToken: vi.fn(),
    api: { get: vi.fn(), post: vi.fn() },
  };
});

const account = {
  id: 7,
  username: 'qa',
  role: 'SUPER',
  name: '나',
  track: 'ENGINEERING',
  team_name: '대표진',
};

beforeEach(() => {
  vi.mocked(refreshAccessToken).mockReset();
  vi.mocked(api.get).mockReset();
  vi.mocked(api.post).mockReset();
  vi.mocked(setAccessToken).mockClear();
  vi.mocked(adminIdOfToken).mockReturnValue(7);
  vi.mocked(getAccessToken).mockReturnValue('token');
  localStorage.clear();
});

describe('초기 세션 복원', () => {
  it('재발급이 일시적으로 실패하면 로그아웃이 아니라 확인 실패로 본다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('failed');
    await expect(restoreSession()).resolves.toEqual({ status: 'failed' });
  });

  it('쿠키가 거절되면 로그아웃으로 본다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('rejected');
    await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
  });

  it('계정 조회가 연결 끊김·서버 오류면 확인 실패, 4xx면 로그아웃이다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(restoreSession()).resolves.toEqual({ status: 'failed' });
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', ''));
    await expect(restoreSession()).resolves.toEqual({ status: 'failed' });
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError(403, 'ACCESS_DENIED', ''));
    await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
  });

  it('계정 응답 본문 읽기 실패(client가 NETWORK_ERROR로 바꿈)는 로그아웃이 아니라 확인 실패다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', ''));
    await expect(restoreSession()).resolves.toEqual({ status: 'failed' });
  });

  it('연결 끊김이 아닌 TypeError(코드 오류)는 확인 실패가 아니라 로그아웃으로 본다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.get).mockRejectedValueOnce(new TypeError('Cannot read properties of undefined'));
    await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
  });

  it('정상이면 세션을 돌려준다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.get).mockResolvedValue(account);
    await expect(restoreSession()).resolves.toMatchObject({
      status: 'ok',
      session: { adminId: 7, role: 'SUPER', teamName: '대표진', track: 'ENGINEERING' },
    });
  });
});

describe('계정 응답 검증', () => {
  it('모르는 역할(HOST 등)은 TEAM으로 바꾸지 않고 잘못된 계정으로 본다', () => {
    expect(() => sessionOf({ ...account, role: 'HOST' })).toThrow(
      '계정 정보를 확인할 수 없습니다.',
    );
    expect(() => sessionOf({ ...account, role: undefined })).toThrow();
    expect(() => sessionOf({ ...account, team_name: null })).toThrow();
  });

  it('이름이 비었으면 로그인을 막지 않고 아이디로 대신 보인다', () => {
    expect(sessionOf({ ...account, name: null }).name).toBe('qa');
    expect(sessionOf({ ...account, name: ' ' }).name).toBe('qa');
    expect(sessionOf(account).name).toBe('나');
  });

  it('지원하는 역할은 그대로 둔다', () => {
    for (const role of ['SUPER', 'MASTER', 'TEAM']) {
      expect(sessionOf({ ...account, role }).role).toBe(role);
    }
  });

  it('부문이 비었거나 모르는 값이면 null, 알려진 부문과 ALL은 그대로다', () => {
    expect(sessionOf({ ...account, track: null }).track).toBeNull();
    expect(sessionOf({ ...account, track: 'MARKETING' }).track).toBeNull();
    expect(sessionOf({ ...account, track: 'ALL' }).track).toBe('ALL');
    expect(sessionOf(account).track).toBe('ENGINEERING');
  });

  it('응답 본문이 비면 TypeError가 아니라 잘못된 계정으로 본다', () => {
    expect(() => sessionOf(undefined)).toThrow('계정 정보를 확인할 수 없습니다.');
    expect(() => sessionOf(null)).toThrow('계정 정보를 확인할 수 없습니다.');
  });

  it('로그인 뒤 계정 검사에 실패하면 서버 로그인(쿠키)도 끊는다', async () => {
    vi.mocked(api.post).mockResolvedValue({ access_token: 'token' });
    vi.mocked(api.get).mockResolvedValue({ ...account, role: 'HOST' });
    await expect(login({ username: 'qa', password: 'pw' })).rejects.toThrow(
      '계정 정보를 확인할 수 없습니다.',
    );
    expect(api.post).toHaveBeenCalledWith('/api/v1/auth/admin/logout');
    // 받은 토큰을 비우기 전에 로그아웃을 보내야 요청에 토큰이 실린다.
    const logoutOrder = vi.mocked(api.post).mock.invocationCallOrder[1];
    const clearOrder = vi.mocked(setAccessToken).mock.calls.findIndex(([token]) => token === null);
    expect(logoutOrder).toBeLessThan(
      vi.mocked(setAccessToken).mock.invocationCallOrder[clearOrder],
    );
  });

  it('계정 조회가 403·5xx로 실패해도 서버 로그인을 끊고 원래 오류를 그대로 던진다', async () => {
    for (const status of [403, 500]) {
      vi.mocked(api.post).mockReset();
      vi.mocked(api.post).mockResolvedValue({ access_token: 'token' });
      vi.mocked(api.get).mockRejectedValue(new ApiError(status, 'HTTP_ERROR', ''));
      await expect(login({ username: 'qa', password: 'pw' })).rejects.toMatchObject({ status });
      expect(api.post).toHaveBeenCalledWith('/api/v1/auth/admin/logout');
    }
  });

  it('로그아웃 요청까지 실패해도 원래 오류를 던지고 토큰을 비운다', async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce({ access_token: 'token' })
      .mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    vi.mocked(api.get).mockResolvedValue({ ...account, role: 'HOST' });
    await expect(login({ username: 'qa', password: 'pw' })).rejects.toThrow(
      '계정 정보를 확인할 수 없습니다.',
    );
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
  });

  it('세션 복원에서 잘못된 계정이면 안내 화면용 결과를 돌려준다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.get).mockResolvedValue({ ...account, role: 'HOST' });
    await expect(restoreSession()).resolves.toEqual({ status: 'invalidAccount', adminId: 7 });
    // 토큰을 비우기 전에 읽은 계정 id를 돌려줘야 뒤이은 로그아웃이 다른 탭 계정과 구분할 수 있다(#64).
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
  });

  it('세션 복원에서 잘못된 계정인데 토큰의 계정 id를 읽지 못하면 adminId는 null이다', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    // 호출 순서가 아니라 토큰 값으로 정한다. 조회할 때의 토큰은 읽을 수 있고, 조회 뒤 토큰은 읽지 못하는 상태를 만든다.
    vi.mocked(adminIdOfToken).mockImplementation((token) => (token === 'token' ? 7 : null));
    vi.mocked(api.get).mockImplementation(async () => {
      vi.mocked(getAccessToken).mockReturnValue('unreadable');
      return { ...account, role: 'HOST' };
    });
    await expect(restoreSession()).resolves.toEqual({ status: 'invalidAccount', adminId: null });
  });
});

describe('로그아웃 401(Access Token 만료) 처리', () => {
  const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', '');
  const pending = () => localStorage.getItem('boaz_recruit_logout_pending');

  it('200이면 바로 로그아웃하고 토큰과 표시를 비운다', async () => {
    vi.mocked(api.post).mockResolvedValue(undefined);
    await expect(logout()).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
    expect(pending()).toBeNull();
  });

  it('401이면 재발급 뒤 한 번 더 보내 로그아웃한다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce(undefined);
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    await expect(logout()).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
    expect(pending()).toBeNull();
  });

  it('401이고 재발급도 거절되면(쿠키 만료) 이미 로그아웃된 것으로 보고 성공한다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(unauthorized());
    vi.mocked(refreshAccessToken).mockResolvedValue('rejected');
    await expect(logout()).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
    expect(pending()).toBeNull();
  });

  it('401이고 재발급된 토큰이 다른 계정이면 그 계정을 끊지 않고 이 탭만 로그아웃한다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(unauthorized());
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    // 요청 전 토큰은 7번, 재발급된 토큰은 다른 탭에서 로그인한 9번 계정.
    vi.mocked(adminIdOfToken).mockReturnValueOnce(7).mockReturnValueOnce(9);
    await expect(logout()).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
    expect(pending()).toBeNull();
  });

  it('401 뒤 다시 보낸 로그아웃이 실패하면 실패로 남긴다', async () => {
    vi.mocked(api.post)
      .mockRejectedValueOnce(unauthorized())
      .mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    await expect(logout()).rejects.toMatchObject({ status: 503 });
    expect(setAccessToken).not.toHaveBeenCalled();
    expect(pending()).toBe('7');
  });
});

describe('토큰을 비운 뒤의 로그아웃(#64 계정 확인 실패 경로)', () => {
  const pending = () => localStorage.getItem('boaz_recruit_logout_pending');

  beforeEach(() => {
    // restoreSession이 잘못된 계정이라 토큰을 이미 비운 상태.
    vi.mocked(getAccessToken).mockReturnValue(null);
    vi.mocked(adminIdOfToken).mockImplementation((token) => (token === 'b-token' ? 9 : 7));
  });

  it('401 뒤 재발급된 토큰이 다른 탭에서 로그인한 계정이면 그 계정을 끊지 않는다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', ''));
    vi.mocked(refreshAccessToken).mockImplementation(async () => {
      vi.mocked(getAccessToken).mockReturnValue('b-token');
      return 'ok';
    });
    await expect(logout(7)).resolves.toBeUndefined();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(pending()).toBeNull();
  });

  it('로그아웃 요청이 실패하면 넘겨받은 계정 id로 표시를 남긴다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(logout(7)).rejects.toMatchObject({ status: 503 });
    expect(pending()).toBe('7');
  });

  it('계정 id를 모르면(null) 지금처럼 표시를 unknown으로 남긴다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(logout(null)).rejects.toMatchObject({ status: 503 });
    expect(pending()).toBe('unknown');
  });
});

describe('로그아웃 실패 표시', () => {
  it('401이고 재발급이 일시 실패하면 토큰과 재시도 표시를 유지한다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(401, 'UNAUTHORIZED', ''));
    vi.mocked(refreshAccessToken).mockResolvedValueOnce('failed');
    await expect(logout()).rejects.toMatchObject({ status: 401 });
    expect(setAccessToken).not.toHaveBeenCalled();
    expect(localStorage.getItem('boaz_recruit_logout_pending')).toBe('7');

    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.post).mockResolvedValue(undefined);
    await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('boaz_recruit_logout_pending')).toBeNull();
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
  });

  it('로그아웃 요청이 실패하면 다음 시작 때 로그아웃을 다시 시도해 되살리지 않는다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(logout()).rejects.toMatchObject({ status: 503 });

    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.post).mockResolvedValue(undefined);
    await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
    expect(api.post).toHaveBeenLastCalledWith('/api/v1/auth/admin/logout');
    expect(api.get).not.toHaveBeenCalled();

    // 성공했으니 표시가 지워져 다음 시작은 평소대로 되살린다.
    vi.mocked(api.get).mockResolvedValue(account);
    await expect(restoreSession()).resolves.toMatchObject({ status: 'ok' });
  });

  it('다시 시도한 로그아웃이 어떤 오류로 실패해도 토큰을 비우고 로그아웃으로 보며 표시는 남긴다', async () => {
    for (const error of [
      new ApiError(0, 'NETWORK_ERROR', ''),
      new ApiError(403, 'ACCESS_DENIED', ''),
    ]) {
      vi.mocked(api.post).mockReset();
      vi.mocked(api.post).mockRejectedValue(error);
      vi.mocked(setAccessToken).mockClear();
      await expect(logout()).rejects.toBeDefined();
      vi.mocked(refreshAccessToken).mockResolvedValue('ok');
      await expect(restoreSession()).resolves.toEqual({ status: 'signedOut' });
      expect(setAccessToken).toHaveBeenLastCalledWith(null);
      expect(localStorage.getItem('boaz_recruit_logout_pending')).toBe('7');
    }
  });

  it('표시를 남긴 계정과 다른 계정의 토큰을 받으면 로그아웃하지 않고 되살리며 표시를 지운다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(logout()).rejects.toBeDefined();
    expect(localStorage.getItem('boaz_recruit_logout_pending')).toBe('7');

    // 다른 탭에서 B 계정으로 로그인해 재발급이 B 토큰을 준다.
    vi.mocked(adminIdOfToken).mockReturnValue(8);
    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    vi.mocked(api.post).mockClear();
    vi.mocked(api.get).mockResolvedValue({ ...account, id: 8 });
    await expect(restoreSession()).resolves.toMatchObject({ status: 'ok' });
    expect(api.post).not.toHaveBeenCalled();
    expect(localStorage.getItem('boaz_recruit_logout_pending')).toBeNull();
  });

  it('새로 로그인하면 표시를 지운다', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError(503, 'HTTP_ERROR', ''));
    await expect(logout()).rejects.toBeDefined();
    vi.mocked(api.post).mockResolvedValue({ access_token: 'token' });
    vi.mocked(api.get).mockResolvedValue(account);
    await login({ username: 'qa', password: 'pw' });

    vi.mocked(refreshAccessToken).mockResolvedValue('ok');
    await expect(restoreSession()).resolves.toMatchObject({ status: 'ok' });
  });
});
