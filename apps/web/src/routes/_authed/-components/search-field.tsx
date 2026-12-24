import { Search, X } from "lucide-react";
import { useRef } from "react";

export function SearchField({
  className = "search-field",
  label,
  onChange,
  placeholder,
  value,
}: {
  className?: string;
  label: string;
  onChange(value: string): void;
  placeholder: string;
  value: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    // 결과는 입력하는 동안 바뀌므로, 키보드의 검색 버튼은 키보드를 내려 결과를 보여 준다.
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        inputRef.current?.blur();
      }}
    >
      <label className={className}>
        <Search
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-secondary"
        />
        <input
          aria-label={label}
          className="search-input min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-secondary sm:text-sm"
          enterKeyHint="search"
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          ref={inputRef}
          type="search"
          value={value}
        />
        {value ? (
          <button
            aria-label="검색어 지우기"
            className="icon-button -mr-2 shrink-0"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </label>
    </form>
  );
}
