import type { FocusEvent, KeyboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { centerRowOnKeyboardFocus, openRowOnKey } from './rowKeyboard';

const eventOf = (key: string, onRow = true) => {
  const row = {};
  return {
    key,
    target: onRow ? row : {},
    currentTarget: row,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent<HTMLElement>;
};

describe('R-14 행 열기 키', () => {
  it('행에 포커스가 있으면 Enter와 Space로 연다', () => {
    const open = vi.fn();
    const space = eventOf(' ');
    openRowOnKey(open)(eventOf('Enter'));
    openRowOnKey(open)(space);
    expect(open).toHaveBeenCalledTimes(2);
    expect(space.preventDefault).toHaveBeenCalled();
  });

  it('행 안의 드롭다운·버튼에서 누른 키나 다른 키로는 열지 않는다', () => {
    const open = vi.fn();
    openRowOnKey(open)(eventOf('Enter', false));
    openRowOnKey(open)(eventOf(' ', false));
    openRowOnKey(open)(eventOf('a'));
    expect(open).not.toHaveBeenCalled();
  });
});

describe('키보드로 옮긴 행을 가운데로', () => {
  const focusOf = (isKeyboard: boolean, onRow = true) => {
    const row = { matches: () => isKeyboard, scrollIntoView: vi.fn() };
    const event = {
      target: onRow ? row : {},
      currentTarget: row,
    } as unknown as FocusEvent<HTMLElement>;
    return { event, row };
  };

  it('Tab으로 행에 포커스가 오면 표 가운데로 스크롤한다', () => {
    const { event, row } = focusOf(true);
    centerRowOnKeyboardFocus(event);
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  });

  it('마우스로 누른 행이나 행 안 요소의 포커스는 스크롤하지 않는다', () => {
    const mouse = focusOf(false);
    const inner = focusOf(true, false);
    centerRowOnKeyboardFocus(mouse.event);
    centerRowOnKeyboardFocus(inner.event);
    expect(mouse.row.scrollIntoView).not.toHaveBeenCalled();
    expect(inner.row.scrollIntoView).not.toHaveBeenCalled();
  });
});
