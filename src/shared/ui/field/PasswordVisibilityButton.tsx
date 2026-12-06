import { Eye } from 'lucide-react';

interface PasswordVisibilityButtonProps {
  /** 지금 비밀번호가 글자로 보이는지. */
  isVisible: boolean;
  onToggle: () => void;
  /** 보이고 가릴 입력칸의 id. */
  controls: string;
}

/**
 * 비밀번호 칸 오른쪽 끝의 보기·숨기기 버튼. 로그인 화면(LoginForm)이 쓴다.
 * 네이버처럼 가려져 있을 때 눈 위에 사선을 긋는다. lucide의 EyeOff는 눈 모양이 끊겨 보여 쓰지 않는다.
 */
export function PasswordVisibilityButton({
  isVisible,
  onToggle,
  controls,
}: PasswordVisibilityButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      // 이름은 그대로 두고 보이는지는 눌림 상태(aria-pressed)로만 알린다. 이름까지 바꾸면 "비밀번호 숨기기, 눌림"처럼 두 번 읽힌다.
      aria-label="비밀번호 보기"
      aria-pressed={isVisible}
      aria-controls={controls}
      // 전역 규칙(index.css)이 outline을 지우므로, 로그아웃 버튼처럼 Tab으로 왔을 때 연한 배경과 1px 선(ring)으로 보인다.
      className="cursor-pointer rounded-sm p-1.5 text-slate-400 transition-colors hover:text-slate-600 focus-visible:bg-slate-100/70 focus-visible:ring-1 focus-visible:ring-slate-400"
    >
      <span aria-hidden="true" className="relative block">
        <Eye size={16} strokeWidth={1.5} />
        {!isVisible && (
          <span className="absolute top-1/2 left-1/2 h-px w-[19px] -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-full bg-current" />
        )}
      </span>
    </button>
  );
}
