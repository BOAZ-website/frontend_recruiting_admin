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
