import { CheckCircle, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

export interface FlaggedToolbarProps {
  minFlags: number;
  dateFrom: string;
  dateTo: string;
  onMinFlagsChange: (v: number) => void;
  onDateFromChange: (v: string) => void;
  onDateToChange: (v: string) => void;
  selectedCount: number;
  isBulkPending: boolean;
  onBulkRemove: () => void;
  onBulkReinstate: () => void;
}

export function FlaggedToolbar({
  minFlags,
  dateFrom,
  dateTo,
  onMinFlagsChange,
  onDateFromChange,
  onDateToChange,
  selectedCount,
  isBulkPending,
  onBulkRemove,
  onBulkReinstate,
}: FlaggedToolbarProps): ReactNode {
  const hasSelection = selectedCount > 0;

  return (
    <div
      data-demo-target="flagged-toolbar"
      className="flex min-h-14 flex-wrap items-center gap-3 rounded-xl bg-surface-elevated px-4 py-3"
    >
      {hasSelection ? (
        <>
          <span className="flex-1 text-sm-plus font-semibold text-text-primary">
            {selectedCount} song{selectedCount !== 1 ? "s" : ""} selected
          </span>
          <button
            type="button"
            onClick={onBulkReinstate}
            disabled={isBulkPending}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-green-accent/10 px-3 py-2 text-xs font-semibold text-green-accent hover:bg-green-accent/20 disabled:opacity-50"
          >
            <CheckCircle size={14} />
            Reinstate Selected
          </button>
          <button
            type="button"
            onClick={onBulkRemove}
            disabled={isBulkPending}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-accent/10 px-3 py-2 text-xs font-semibold text-red-accent hover:bg-red-accent/20 disabled:opacity-50"
          >
            <Trash2 size={14} />
            Remove Selected
          </button>
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm-plus text-text-secondary">
            Min flags
            <input
              type="number"
              min={1}
              value={minFlags}
              onChange={(e) => onMinFlagsChange(Math.max(1, Number(e.target.value)))}
              className="w-14 rounded-lg bg-surface px-2 py-1 text-sm-plus text-text-primary outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-sm-plus text-text-secondary">
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="rounded-lg bg-surface px-2 py-1 text-sm-plus text-text-primary outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-sm-plus text-text-secondary">
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onDateToChange(e.target.value)}
              className="rounded-lg bg-surface px-2 py-1 text-sm-plus text-text-primary outline-none"
            />
          </label>
        </>
      )}
    </div>
  );
}
