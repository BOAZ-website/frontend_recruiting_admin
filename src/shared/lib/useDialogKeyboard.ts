import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 지금 열려 있는 창의 순서. 마지막이 맨 위 창이다. 창이 겹치면 맨 위 창만 키보드를 처리한다. */
const openDialogs: symbol[] = [];

/**
 * 떠 있는 창(aria-modal)의 키보드 처리.
 *   · Escape: 포커스가 창 안 어디에 있든(빈 곳을 눌러 포커스가 body로 가도) onEscape를 부른다.
 *     창 안 드롭다운처럼 먼저 Escape를 처리한 요소가 preventDefault하면 부르지 않는다.
 *   · Tab: 포커스를 창 안에서만 돈다. 마지막 요소에서 Tab이면 처음으로, 처음에서 Shift+Tab이면 마지막으로 간다.
 *   · 창 위에 다른 창이 열려 있으면(예: 권한 창 위의 전달문 창) 위 창만 반응한다.
 */
export function useDialogKeyboard(
  containerRef: RefObject<HTMLElement | null>,
  onEscape: () => void,
): void {
  // 렌더 중에는 ref를 바꾸지 않는다. 화면에 반영된 뒤의 onEscape만 쓴다.
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useEffect(() => {
    const id = Symbol('dialog');
    openDialogs.push(id);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || openDialogs[openDialogs.length - 1] !== id) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;
      const focusable = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      // 포커스가 창 밖이거나 위 목록에 없는 요소(예: tabIndex -1인 제목, 브라우저가 Tab 순서에 넣는 가로 스크롤 상자)에 있으면 index가 -1이다.
      // 창 안 요소면 DOM 위치로 바로 다음(Shift+Tab은 바로 앞) 요소로 보낸다. 없거나 창 밖이면 브라우저 기본 이동에 맡기지 않고
      // 창 안 끝 요소로 보낸다(기본 이동은 Shift+Tab이 창 뒤로 빠진다).
      const active = document.activeElement as HTMLElement | null;
      const index = focusable.indexOf(active as HTMLElement);
      if (index === -1 && active && container.contains(active)) {
        const isAfter = (el: HTMLElement) =>
          Boolean(active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
        const target = event.shiftKey
          ? [...focusable].reverse().find((el) => !isAfter(el))
          : focusable.find(isAfter);
        if (target) {
          event.preventDefault();
          target.focus();
          return;
        }
      }
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (index === -1 || index === focusable.length - 1)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(id), 1);
    };
  }, [containerRef]);
}
