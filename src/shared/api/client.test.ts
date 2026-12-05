import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, setAccessToken } from './client';

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://api.test');
  setAccessToken(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('응답 본문 읽기', () => {
  it('본문을 읽다 연결이 끊기거나 시간이 지나면 NETWORK_ERROR(일시 장애)로 바꿔 던진다', async () => {
    for (const reason of [
      new TypeError('network error'),
      new DOMException('timeout', 'TimeoutError'),
    ]) {
      const response = new Response('{}', { status: 200 });
      vi.spyOn(response, 'text').mockRejectedValue(reason);
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
      await expect(api.get('/x')).rejects.toMatchObject({
        status: 0,
        code: 'NETWORK_ERROR',
      });
      await expect(api.get('/x')).rejects.toBeInstanceOf(ApiError);
    }
  });
});

describe('시간 초과 다시 보내기', () => {
  // 브라우저 기본 창(confirm·alert)이 10초 넘게 떠 있으면 화면이 멈춘 사이 요청이 시간 초과로 끊긴다.
  const timeout = () => new DOMException('timeout', 'TimeoutError');
  const ok = () => new Response(JSON.stringify({ status: 200, data: 'ok' }), { status: 200 });

  it('GET이 시간 초과로 끊기면 한 번 다시 보내 결과를 돌려준다', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(timeout()).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('GET 본문을 읽다 시간 초과로 끊겨도 한 번 다시 보낸다', async () => {
    const stalled = new Response('{}', { status: 200 });
    vi.spyOn(stalled, 'text').mockRejectedValue(timeout());
    const fetchMock = vi.fn().mockResolvedValueOnce(stalled).mockResolvedValueOnce(ok());
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('두 번째도 시간 초과면 NETWORK_ERROR를 던지고 더 보내지 않는다', async () => {
    const fetchMock = vi.fn().mockRejectedValue(timeout());
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('기다리는 사이 로그아웃·다른 계정 로그인이 있었으면 다시 보내지 않는다', async () => {
    setAccessToken('token-a');
    const fetchMock = vi.fn().mockImplementationOnce(() => {
      // 첫 요청을 기다리는 사이 같은 탭에서 다른 계정으로 로그인했다.
      setAccessToken('token-b');
      return Promise.reject(timeout());
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('연결 끊김(TypeError)은 다시 보내지 않는다', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('network error'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('저장(PUT)은 시간 초과여도 다시 보내지 않는다', async () => {
    const fetchMock = vi.fn().mockRejectedValue(timeout());
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.put('/x', {})).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
