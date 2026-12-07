// @vitest-environment jsdom
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { getBySelector, keyDown, render, type Rendered } from '@/test/dom';

import { useDialogKeyboard } from './useDialogKeyboard';

let screen: Rendered;
afterEach(() => screen?.unmount());

// 가로 스크롤 상자처럼 브라우저는 Tab 순서에 넣지만 훅의 목록에는 없는 요소를 tabIndex -1로 흉내 낸다(jsdom은 스크롤 상자를 포커스하지 않음).
function Dialog() {
  const ref = useRef<HTMLDivElement>(null);
  useDialogKeyboard(ref, () => {});
  return (
    <div ref={ref} role="dialog" aria-modal="true">
      <button type="button" id="first">
        처음
      </button>
      <div id="middle" tabIndex={-1} />
      <button type="button" id="next">
        다음
      </button>
      <div id="end" tabIndex={-1} />
    </div>
  );
}

describe('창 안 Tab 이동', () => {
  it('목록에 없는 창 중간 요소에서 Tab은 DOM상 다음 요소로, Shift+Tab은 앞 요소로 간다', async () => {
    screen = await render(<Dialog />);
    const middle = getBySelector<HTMLElement>(document, '#middle');

    middle.focus();
    expect((await keyDown(middle, 'Tab')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(getBySelector(document, '#next'));

    middle.focus();
    await keyDown(middle, 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(getBySelector(document, '#first'));
  });

  it('목록에 없는 마지막 요소에서 Tab은 창 안 첫 요소로 돈다', async () => {
    screen = await render(<Dialog />);
    const end = getBySelector<HTMLElement>(document, '#end');
    end.focus();
    await keyDown(end, 'Tab');
    expect(document.activeElement).toBe(getBySelector(document, '#first'));
  });
});
