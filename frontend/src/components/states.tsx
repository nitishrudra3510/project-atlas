import { AlertTriangle, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "../api/client";

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}…</p>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state">
      <SearchX size={26} aria-hidden="true" />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title, error, onRetry, action }: { title: string; error: unknown; onRetry?: () => void; action?: ReactNode }) {
  return (
    <div className="state state-error" role="alert">
      <AlertTriangle size={26} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{errorMessage(error)}</p>
      <div className="button-row">
        {onRetry && <button type="button" className="button button-secondary" onClick={onRetry}>Try again</button>}
        {action}
      </div>
    </div>
  );
}
