import { describe, expect, it } from 'vitest';

import { ApiError } from '@/shared/api/apiError';

import { loadAfterSaves, settleBoth } from './useEvaluationData';

describe('늦은 목록 응답', () => {
  it('읽는 사이에 저장이 끝나면 저장 전 응답을 버리고 다시 읽는다', async () => {
    let generation = 0;
    const responses = ['저장 전 목록', '저장 후 목록'];
    const load = async () => {
      const value = responses.shift()!;
      // 첫 조회가 도착하기 전에 저장이 끝난다.
      if (value === '저장 전 목록') generation += 1;
      return value;
    };
    await expect(loadAfterSaves(load, () => generation)).resolves.toBe('저장 후 목록');
  });

  it('저장이 없으면 한 번만 읽고 서버 값을 그대로 따른다', async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return '목록';
    };
    await expect(loadAfterSaves(load, () => 0)).resolves.toBe('목록');
    expect(calls).toBe(1);
  });
});

describe('저장 뒤 재조회 상한', () => {
  it('저장이 계속 이어져 4번 모두 겹치면 응답을 쓰지 않고 null을 돌려준다', async () => {
    let generation = 0;
    let calls = 0;
    const load = async () => {
      calls += 1;
      generation += 1;
      return `저장 전 판정 응답${calls}`;
    };
    await expect(loadAfterSaves(load, () => generation)).resolves.toBeNull();
    expect(calls).toBe(4);
  });

  it('상한 안에서 겹치지 않은 응답이 오면 그 응답을 쓴다', async () => {
    let generation = 0;
    let calls = 0;
    const load = async () => {
      calls += 1;
      if (calls < 4) generation += 1;
      return `응답${calls}`;
    };
    await expect(loadAfterSaves(load, () => generation)).resolves.toBe('응답4');
  });
});

describe('목록 두 요청의 실패', () => {
  it('한쪽이 일시 오류로 먼저 실패해도 다른 쪽 403을 먼저 알린다', async () => {
    const transient = Promise.reject(new ApiError(503, 'HTTP_ERROR', ''));
    const denied = new Promise((_, reject) =>
      setTimeout(() => reject(new ApiError(403, 'ACCESS_DENIED', '')), 10),
    );
    await expect(settleBoth(transient, denied)).rejects.toMatchObject({ status: 403 });
  });

  it('403이 없으면 첫 오류를, 둘 다 성공하면 두 결과를 돌려준다', async () => {
    await expect(
      settleBoth(Promise.reject(new Error('첫 오류')), Promise.resolve(1)),
    ).rejects.toThrow('첫 오류');
    await expect(settleBoth(Promise.resolve('a'), Promise.resolve(2))).resolves.toEqual(['a', 2]);
  });
});
