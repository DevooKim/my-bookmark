import { CloudOff, RefreshCcw } from "lucide-react";

export function LoadError({
  title,
  onRetry,
}: {
  title: string;
  onRetry: () => void;
}) {
  return (
    <div className="empty-state" role="alert">
      <CloudOff
        aria-hidden="true"
        className="mx-auto h-10 w-10 text-secondary"
      />
      <p className="mt-4 text-lg font-semibold">{title}</p>
      <p className="mt-1 text-sm text-secondary">
        연결 상태를 확인하고 다시 시도해 주세요.
      </p>
      <button className="btn-primary mt-4" onClick={onRetry} type="button">
        <RefreshCcw aria-hidden="true" className="h-4 w-4" /> 다시 시도
      </button>
    </div>
  );
}
