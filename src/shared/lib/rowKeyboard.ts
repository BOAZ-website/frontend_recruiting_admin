import type { FocusEvent, KeyboardEvent } from 'react';

/**
 * 누르면 열리는 표 행의 키보드 처리(R-14). 행에 포커스가 있을 때 Enter와 Space로 연다.
 * 행 안의 드롭다운·버튼에서 누른 키는 그 요소가 처리하도록 건드리지 않는다. Space로 화면이 스크롤되지 않게 막는다.
 */
export const openRowOnKey =
  (open: () => void) =>
  (event: KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    open();
  };

/**
 * 키보드(Tab)로 행에 포커스가 오면 그 행을 표 스크롤 상자의 가운데로 옮긴다. 브라우저 기본 이동은 행이 겨우 보일 만큼만
 * 스크롤해서, 행 높이가 다르거나 스크롤 상자가 겹치면 포커스된 행이 위·아래로 튄다. 마우스로 누른 행은 옮기지 않는다.
 */
export const centerRowOnKeyboardFocus = (event: FocusEvent<HTMLElement>): void => {
  const row = event.currentTarget;
  if (event.target !== row || !row.matches(':focus-visible')) return;
  row.scrollIntoView?.({ block: 'center' });
};
