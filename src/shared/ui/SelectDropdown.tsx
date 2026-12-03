import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

import { isScrolledOut } from '@/shared/lib/isScrolledOut';

import { useListboxKeyboard } from './useListboxKeyboard';

export interface SelectDropdownOption<T extends string> {
  value: T;
  label: string;
}

interface SelectDropdownProps<T extends string> {
  /** 버튼과 목록의 접근성 이름. 예: '김서하 3주차 출결'. */
  ariaLabel: string;
  value: T;
  options: readonly SelectDropdownOption<T>[];
  onChange: (value: T) => void;
  /** 버튼 크기·정렬(예: 'h-[30px] w-full text-center'). 모양(테두리·글씨·그림자)은 공용이다. */
  buttonClassName?: string;
  /** 저장 중처럼 고를 수 없을 때 버튼을 잠근다. */
  disabled?: boolean;
}

/** 목록 자리. 버튼 아래로 열면 top, 위로 열면 bottom(화면 아래에서의 거리)을 쓴다. */
interface ListPosition {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  /** 여는 쪽에 남은 화면 높이에 맞춘 목록 최대 높이. 넘치면 목록 안에서 스크롤한다. */
  maxHeight: number;
}

const LIST_MAX_HEIGHT = 256;
/** 항목 한 줄 높이(py-2.5 + 글씨 + 구분선)와 목록 위아래 여백. 목록이 뜨기 전에 높이를 어림할 때 쓴다. */
const OPTION_HEIGHT = 42;
const LIST_PADDING = 8;
const LIST_GAP = 6;
const VIEWPORT_MARGIN = 8;

/**
 * 선택 드롭다운. 행사 출결의 필터 드롭다운(FilterDropdown)과 모양이 같지만, 고른 항목은 굵은 글씨와 배경으로만 보이고 체크 표시는 없다.
 * 목록은 화면 맨 위층(document.body)에 띄워, 표처럼 스크롤되는 영역 안에서도 잘리지 않는다.
 * 바깥을 누르거나 Escape를 누르면 닫힌다. 화면이나 표를 스크롤하면 닫지 않고 버튼을 따라 움직인다.
 */
export function SelectDropdown<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  buttonClassName = '',
  disabled = false,
}: SelectDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<ListPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;

  // 버튼 위치를 재어 목록 자리를 정한다. 보통은 버튼 아래로 열고, 아래 공간이 모자라고 위가 더 넓으면 위로 연다.
  // 위로 열 때는 transform으로 끌어올리지 않고 bottom으로 자리를 잡는다. transform을 쓰면 나타나는 애니메이션이
  // transform을 덮어써, 목록이 버튼 아래에서 위로 올라가는 것처럼 보인다.
  // 열려 있는 동안 화면·표가 스크롤되거나 창 크기가 바뀌면 다시 재어 버튼을 따라간다.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      if (!buttonRef.current) return;
      // 버튼이 스크롤 영역 밖으로 완전히 나가면 목록만 떠 있지 않게 닫는다(V-14).
      if (isScrolledOut(buttonRef.current)) {
        setIsOpen(false);
        return;
      }
      const rect = buttonRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - LIST_GAP - VIEWPORT_MARGIN;
      const spaceAbove = rect.top - LIST_GAP - VIEWPORT_MARGIN;
      // 목록 실제 높이로 방향을 정한다. 처음 잴 때는 목록이 아직 없어 항목 수로 어림하고, 스크롤·크기 변경으로 다시 잴 때는 실제 높이를 쓴다.
      const needed = Math.min(
        LIST_MAX_HEIGHT,
        listRef.current?.scrollHeight ?? options.length * OPTION_HEIGHT + LIST_PADDING,
      );
      const isAbove = spaceBelow < needed && spaceAbove > spaceBelow;
      const space = isAbove ? spaceAbove : spaceBelow;
      setPosition({
        ...(isAbove
          ? { bottom: window.innerHeight - rect.top + LIST_GAP }
          : { top: rect.bottom + LIST_GAP }),
        left: rect.left,
        minWidth: rect.width,
        // 공간이 거의 없거나 음수여도 한 줄은 보이게 한다(음수 max-height는 무시돼 목록이 통째로 넘친다). 나머지는 목록 안 스크롤로 닿는다.
        maxHeight: Math.max(OPTION_HEIGHT + LIST_PADDING, Math.min(LIST_MAX_HEIGHT, space)),
      });
    };
    measure();
    let frame = 0;
    const scheduleMeasure = (event: Event) => {
      // 목록 자체를 스크롤할 때는 자리가 바뀌지 않는다.
      if (event.target instanceof Node && listRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', scheduleMeasure, true);
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleMeasure, true);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [isOpen, options.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !listRef.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  const select = (next: T) => {
    onChange(next);
    setIsOpen(false);
    buttonRef.current?.focus();
  };
  // 키보드 조작은 포커스가 있는 버튼에서 받는다. 표 행처럼 바깥에서 키 전파를 막아도 Esc·방향키가 동작한다(C-02).
  const keyboard = useListboxKeyboard({ options, value, isOpen, setIsOpen, onSelect: select });

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        {...keyboard.buttonProps}
        disabled={disabled}
        onClick={keyboard.onClick}
        onKeyDown={keyboard.onKeyDown}
        className={`relative cursor-pointer rounded-sm disabled:cursor-not-allowed disabled:opacity-50 border border-slate-200 bg-white pl-2.5 pr-7 text-xs font-semibold text-slate-800 shadow-2xs outline-none transition-colors hover:border-slate-300 focus:border-slate-400 ${buttonClassName}`}
      >
        {selectedLabel}
        <ChevronDown
          size={12}
          aria-hidden="true"
          className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen &&
        position &&
        createPortal(
          <div
            ref={listRef}
            id={keyboard.listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              minWidth: position.minWidth,
              maxHeight: position.maxHeight,
            }}
            className="fixed z-[9999] w-max overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-[0_12px_32px_-14px_rgba(15,23,42,0.28)] animate-in fade-in duration-150"
          >
            {options.map((option, index) => (
              // 항목은 포커스를 받지 않는다. 누를 때 포커스가 버튼에 남아 키보드 조작이 이어진다.
              <div
                key={option.value}
                id={keyboard.optionId(index)}
                role="option"
                aria-selected={option.value === value}
                data-active={index === keyboard.activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => keyboard.setActiveIndex(index)}
                onClick={() => select(option.value)}
                className={`flex w-full items-center border-b border-slate-100 px-4 py-2.5 text-left text-[14px] whitespace-nowrap transition-colors duration-150 last:border-b-0 cursor-pointer ${
                  index === keyboard.activeIndex
                    ? 'bg-slate-200 outline-2 -outline-offset-2 outline-slate-600'
                    : option.value === value
                      ? 'bg-slate-100'
                      : ''
                } ${option.value === value ? 'font-semibold text-slate-950' : 'text-slate-700'}`}
              >
                {option.label}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
