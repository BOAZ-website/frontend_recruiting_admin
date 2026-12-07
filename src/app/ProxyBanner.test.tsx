// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { render } from '@/test/dom';

import { ProxyBanner } from './ProxyBanner';

describe('ProxyBanner', () => {
  it('운영 데이터 연결 문구를 보인다', async () => {
    const view = await render(<ProxyBanner />);
    expect(view.container.textContent).toContain('운영 데이터에 연결됨');
    view.unmount();
  });
});
