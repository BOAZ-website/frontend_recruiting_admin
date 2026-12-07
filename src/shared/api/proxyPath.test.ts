import { describe, expect, it } from 'vitest';

import { isProxyApiBaseUrl } from './proxyPath';

describe('isProxyApiBaseUrl', () => {
  it.each(['/api-proxy', '/api-proxy/', '/api-proxy//', '/api-proxy/v1'])(
    '%s는 프록시다',
    (value) => {
      expect(isProxyApiBaseUrl(value)).toBe(true);
    },
  );

  it.each([
    '/api-proxyfoo',
    '/api-proxy-x',
    '/API-PROXY',
    ' /api-proxy',
    '/api-proxy?x=1',
    'https://api.bigdataboaz.com',
    '',
    undefined,
  ])('%s는 프록시가 아니다', (value) => {
    expect(isProxyApiBaseUrl(value)).toBe(false);
  });
});
