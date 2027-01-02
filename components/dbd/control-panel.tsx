import type { ReactNode } from "react";

export function ControlPanel({ children }: { children: ReactNode }) {
  return <div className="setup-row">{children}</div>;
}

export function ControlGroup({ field, label, children }: { field: string; label: string; children: ReactNode }) {
  return (
    <div className="setup-field" data-field={field}>
      <span className="setup-label">{label}</span>
      <div className="setup-options">{children}</div>
    </div>
  );
}
