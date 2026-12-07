import { describe, expect, it } from 'vitest';

import { isProxyApiBaseUrl } from './proxyPath';

describe('isProxyApiBaseUrl', () => {
  it.each([
    '/api-proxy',
    '/api-proxy/',
    '/api-proxy//',
    '/api-proxy/v1',
    // 브라우저가 앞 공백을 지우고 상대 경로를 루트 기준으로 풀어 요청이 프록시로 간다
    ' /api-proxy',
    './api-proxy',
    'http://localhost:5173/api-proxy',
    // 요청 경로는 /api-proxy?x=1/... 가 되어 개발 서버 프록시 규칙(/api-proxy)에 걸린다
    '/api-proxy?x=1',
  ])('%s는 프록시다', (value) => {
    expect(isProxyApiBaseUrl(value)).toBe(true);
  });

  it.each([
    '/api-proxyfoo',
    '/api-proxy-x',
    '/API-PROXY',
    'https://api.bigdataboaz.com',
    '',
    undefined,
  ])('%s는 프록시가 아니다', (value) => {
    expect(isProxyApiBaseUrl(value)).toBe(false);
  });
});
