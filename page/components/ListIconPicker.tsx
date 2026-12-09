// Icon + color picker for People lists — mirrors the New Project modal's
// icon-button + popover pattern (`comp-new-project-modal__icon-btn` /
// `__icon-picker`): a color-swatch row above a scrollable icon grid, with a
// "Remove icon" footer. Sized h-9 to sit next to a default `Input`.

import { useState, useCallback } from "react";
import { List } from "lucide-react";
import { LIST_ICON_MAP, LIST_ICON_NAMES, COLOR_PRESETS } from "../lib/listIconData.js";

interface ListIconPickerProps {
  icon: string | null;
  color: string | null;
  onChange: (icon: string | null, color: string | null) => void;
}

export default function ListIconPicker({ icon, color, onChange }: ListIconPickerProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const activeColor = color ?? COLOR_PRESETS[0];
  const Current = icon ? LIST_ICON_MAP[icon] : null;

  return (
    <div className="comp-list-icon-picker relative shrink-0">
      <button
        type="button"
        title="List icon & color"
        onClick={() => setOpen((o) => !o)}
        className="comp-list-icon-picker__btn flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-input/10 hover:bg-input/20"
      >
        {Current ? (
          <Current className="h-[18px] w-[18px]" style={{ color: activeColor }} />
        ) : color ? (
          <List size={16} style={{ color }} />
        ) : (
          <List size={16} className="opacity-70" />
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[205]" onMouseDown={close} />
          <div className="comp-list-icon-picker__popover absolute left-0 top-full z-[210] mt-2 w-[320px] rounded-lg border border-border bg-card p-3 shadow-sm">
            {/* Color switcher */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChange(icon, c)}
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:scale-110 active:scale-95"
                  style={{
                    backgroundColor: c,
                    boxShadow:
                      activeColor === c ? `0 0 0 2px var(--card), 0 0 0 3.5px ${c}` : "none",
                  }}
                />
              ))}
            </div>

            <div className="mb-2 h-px bg-border/80" />

            {/* Icon grid */}
            <div className="grid max-h-[240px] grid-cols-10 gap-1 overflow-y-auto overflow-x-hidden">
              {LIST_ICON_NAMES.map((n) => {
                const Icon = LIST_ICON_MAP[n];
                const isSelected = icon === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      onChange(n, activeColor);
                      setOpen(false);
                    }}
                    className={`flex aspect-square w-full items-center justify-center rounded ${
                      isSelected ? "bg-primary/20" : "hover:bg-foreground/10"
                    }`}
                  >
                    <Icon
                      className="h-[18px] w-[18px]"
                      style={{
                        color: isSelected ? activeColor : "var(--foreground)",
                        opacity: isSelected ? 1 : 0.7,
                      }}
                    />
                  </button>
                );
              })}
            </div>

            {icon && (
              <>
                <div className="mt-2 h-px bg-border/80" />
                <button
                  type="button"
                  onClick={() => {
                    onChange(null, color);
                    setOpen(false);
                  }}
                  className="mt-2 w-full rounded px-2 py-1.5 text-center font-medium hover:bg-foreground/5"
                >
                  Remove icon
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
