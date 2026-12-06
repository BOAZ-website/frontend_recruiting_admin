import { CircleX } from 'lucide-react';

interface ClearFieldButtonProps {
  /** 화면 읽기 프로그램이 읽을 이름. 예: "아이디 지우기". */
  label: string;
  onClear: () => void;
}

/** 입력칸 오른쪽 끝에 두는, 칸의 글자를 한 번에 지우는 버튼. 로그인 화면(LoginForm)이 쓴다. */
export function ClearFieldButton({ label, onClear }: ClearFieldButtonProps) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={label}
      // 전역 규칙(index.css)이 outline을 지우므로, 로그아웃 버튼처럼 Tab으로 왔을 때 연한 배경과 1px 선(ring)으로 보인다.
      className="cursor-pointer rounded-sm p-1.5 text-slate-400 transition-colors hover:text-slate-600 focus-visible:bg-slate-100/70 focus-visible:ring-1 focus-visible:ring-slate-400"
    >
      <CircleX size={14} strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
