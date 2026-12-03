// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { click, getBySelector, keyDown, type Rendered, render, waitFor } from '@/test/dom';

import { FilterDropdown } from './FilterDropdown';
import { SelectDropdown } from './SelectDropdown';

const OPTIONS = [
  { value: 'PENDING', label: '미정' },
  { value: 'PASS', label: '합격' },
  { value: 'HOLD', label: '보류' },
] as const;
type Value = (typeof OPTIONS)[number]['value'];

let screen: Rendered;
afterEach(() => screen?.unmount());

/** 최종 평가 칸처럼 바깥에서 키 전파를 막는 행 안에 드롭다운을 둔다(C-02의 원인 재현). */
function SelectInRow({ Dropdown }: { Dropdown: 'select' | 'filter' }) {
  const [value, setValue] = useState<Value>('PENDING');
  return (
    <div onKeyDown={(event) => event.stopPropagation()}>
      {Dropdown === 'select' ? (
        <SelectDropdown ariaLabel="최종 평가" value={value} options={OPTIONS} onChange={setValue} />
      ) : (
        <FilterDropdown
          ariaLabel="최종 평가"
          title="최종 평가"
          value={value}
          options={OPTIONS}
          onChange={setValue}
        />
      )}
      <output>{value}</output>
    </div>
  );
}

const button = () => getBySelector<HTMLButtonElement>(document, 'button[aria-label="최종 평가"]');
const listbox = () => document.querySelector('[role="listbox"]');
const value = () => getBySelector(document, 'output').textContent;

describe.each(['select', 'filter'] as const)('%s 드롭다운 키보드(C-02, N2)', (kind) => {
  it('↓로 열고 ↓·↑로 옮긴 뒤 Enter로 고른다', async () => {
    screen = await render(<SelectInRow Dropdown={kind} />);
    button().focus();
    await keyDown(button(), 'ArrowDown');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(button().getAttribute('aria-activedescendant')).toMatch(/option-0$/);

    await keyDown(button(), 'ArrowDown');
    await keyDown(button(), 'ArrowDown');
    await keyDown(button(), 'ArrowUp');
    expect(button().getAttribute('aria-activedescendant')).toMatch(/option-1$/);
    await keyDown(button(), 'Enter');

    expect(value()).toBe('PASS');
    expect(listbox()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('Esc는 고른 값을 바꾸지 않고 닫으며 포커스는 버튼에 남는다', async () => {
    screen = await render(<SelectInRow Dropdown={kind} />);
    button().focus();
    await keyDown(button(), 'ArrowDown');
    await keyDown(button(), 'ArrowDown');
    const escape = await keyDown(button(), 'Escape');

    expect(listbox()).toBeNull();
    expect(value()).toBe('PENDING');
    expect(document.activeElement).toBe(button());
    // 모달의 Esc 닫기로 넘어가지 않는다.
    expect(escape.defaultPrevented).toBe(true);
  });

  it('버튼은 combobox 역할이고, 마우스로 열면 포커스를 받아 Esc로 닫힌다(Safari 클릭 포커스)', async () => {
    screen = await render(<SelectInRow Dropdown={kind} />);
    expect(button().getAttribute('role')).toBe('combobox');
    // jsdom의 click()은 Safari처럼 버튼에 포커스를 주지 않는다.
    await click(button());
    expect(listbox()).not.toBeNull();
    expect(document.activeElement).toBe(button());
    await keyDown(button(), 'Escape');
    expect(listbox()).toBeNull();
  });

  it('마우스로 항목을 눌러도 고르고 닫힌다', async () => {
    screen = await render(<SelectInRow Dropdown={kind} />);
    await click(button());
    const option = [...document.querySelectorAll('[role="option"]')].find(
      (element) => element.textContent === '보류',
    )!;
    await click(option);
    expect(value()).toBe('HOLD');
    expect(listbox()).toBeNull();
  });

  it('선택한 항목에만 체크 표시가 보이고, 가리킨 항목에는 윤곽선 클래스가 붙는다(portal 목록 포함)', async () => {
    screen = await render(<SelectInRow Dropdown={kind} />);
    button().focus();
    await keyDown(button(), 'ArrowDown');
    await keyDown(button(), 'ArrowDown');

    const options = [...document.querySelectorAll('[role="option"]')];
    // 선택(미정)은 0번, 가리킨 항목은 1번(합격).
    // FilterDropdown은 체크가 있고, SelectDropdown은 체크 없이 aria-selected로만 구분한다.
    expect(
      options.map((option) => option.querySelector('svg')?.classList.contains('invisible')),
    ).toEqual(kind === 'select' ? [undefined, undefined, undefined] : [false, true, true]);
    expect(options.map((option) => option.classList.contains('outline-slate-600'))).toEqual([
      false,
      true,
      false,
    ]);
    expect(options[1]?.className).toContain('outline-2');
    expect(options[1]?.className).toContain('-outline-offset-2');
    if (kind === 'select') expect(screen.container.contains(options[1] ?? null)).toBe(false);
  });
});

describe('SelectDropdown 모양과 열리는 방향', () => {
  const rect = (top: number, bottom: number) =>
    ({ top, bottom, left: 10, width: 80, height: bottom - top }) as DOMRect;

  function mockLayout(buttonTop: number, innerHeight: number) {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      rect(buttonTop, buttonTop + 30),
    );
  }
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });

  it('항목에 체크 아이콘이 없고, 고른 항목만 aria-selected=true다', async () => {
    mockLayout(10, 800);
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    const options = [...document.querySelectorAll('[role="option"]')];
    expect(options).toHaveLength(3);
    expect(document.querySelector('[role="option"] svg')).toBeNull();
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  });

  it('아래가 목록 높이보다 좁고 위가 더 넓으면 위로 연다', async () => {
    // 항목 3개 ≈ 134px. 아래 남은 공간 100 - 6 - 8 = 약 56px, 위는 약 450px.
    mockLayout(460, 560);
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    const list = getBySelector(document, '[role="listbox"]');
    expect(list.style.bottom).not.toBe('');
    expect(list.style.top).toBe('');
  });

  it('아래 공간이 목록 높이 이상이면 아래로 열고, 최대 높이는 남은 공간을 넘지 않는다', async () => {
    mockLayout(10, 800);
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    const list = getBySelector(document, '[role="listbox"]');
    expect(list.style.top).not.toBe('');
    expect(list.style.maxHeight).toBe('256px');
  });

  it('공간이 아주 좁으면 최대 높이를 한 줄(50px)로 두어 목록 안 스크롤로 닿게 한다', async () => {
    // 위·아래 모두 좁다: 아래 = 100 - 40 - 14 = 46, 위 = 10 - 14 < 0 → 아래로 열고 한 줄 높이 50px.
    mockLayout(10, 100);
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    expect(getBySelector(document, '[role="listbox"]').style.maxHeight).toBe('50px');
  });

  it('남은 공간이 음수여도 최대 높이가 음수가 되지 않는다', async () => {
    // 아래 = 50 - 40 - 14 < 0, 위 = 10 - 14 < 0. 음수 max-height는 무시돼 목록이 통째로 넘치므로 한 줄 높이로 막는다.
    mockLayout(10, 50);
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    expect(getBySelector(document, '[role="listbox"]').style.maxHeight).toBe('50px');
  });

  it('다시 잴 때는 목록 실제 높이(scrollHeight)로 방향을 정한다', async () => {
    mockLayout(320, 600); // 아래 236, 위 306. 어림 134px면 아래, 실제 256px면 위
    screen = await render(<SelectInRow Dropdown="select" />);
    await click(button());
    expect(getBySelector(document, '[role="listbox"]').style.top).not.toBe('');
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(400);
    window.dispatchEvent(new Event('resize'));
    await waitFor(() =>
      expect(getBySelector(document, '[role="listbox"]').style.bottom).not.toBe(''),
    );
  });
});
