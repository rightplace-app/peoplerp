// Small confirmation modal shared by the People applet's destructive actions
// (delete person, bulk delete, remove from list, delete list). Mirrors the
// original inline delete-confirm styling from PeoplePage.

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Loader2 } from "lucide-react";
import { Button } from "@rightplace/ui";

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Lucide icon rendered inside the confirm button (when not busy). */
  confirmIcon?: ReactNode;
  busy?: boolean;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmDialog({
  title, message, confirmLabel, confirmIcon, busy, destructive = true, onCancel, onConfirm,
}: ConfirmDialogProps) {
  return createPortal(
    <div className="comp-people-confirm fixed inset-0 z-[101] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={busy ? undefined : onCancel}
      />
      <div
        className="relative w-full max-w-[400px] rounded-xl border border-border/40 bg-background shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-foreground/5"
          >
            <X size={14} className="opacity-70" />
          </button>
        </div>
        <div className="px-5 pb-1">
          <p className="opacity-70">{message}</p>
        </div>
        <div className="flex gap-2 px-5 py-4">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onCancel}
            disabled={busy}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            size="lg"
            onClick={onConfirm}
            disabled={busy}
            className="flex-1"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : confirmIcon}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
