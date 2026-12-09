// Compact month-calendar popover (no DatePicker exists in @rightplace/ui).
// Values are LOCAL-MIDNIGHT epoch ms. Used by the person’s Tasks tab.

import { useState, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { startOfToday, localMidnight } from "../lib/tasks.js";

interface DatePopoverProps {
  value: number | null;
  onChange: (next: number | null) => void;
  onClose: () => void;
  /** Panel opens below (default) or above the anchor. */
  anchor?: "down" | "up";
  /**
   * Horizontal edge to align to. "left" (default) aligns the popover's left
   * edge to the anchor and opens rightward; "right" aligns the right edge and
   * opens leftward (use near a container's right edge to stay in bounds).
   */
  align?: "left" | "right";
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function DatePopover({
  value, onChange, onClose, anchor = "down", align = "left",
}: DatePopoverProps) {
  const today = startOfToday();
  const [view, setView] = useState(() => {
    const d = new Date(value ?? today);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [focused, setFocused] = useState<number>(value ?? today);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  // 7×6 grid starting the Sunday on/before the 1st.
  const first = new Date(view.y, view.m, 1);
  const gridStart = localMidnight(first.getTime()) - first.getDay() * 86400000;
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    return localMidnight(d.getTime());
  });

  const pick = (ms: number) => {
    onChange(ms);
    onClose();
  };
  const move = (deltaDays: number) => {
    const d = new Date(focused);
    d.setDate(d.getDate() + deltaDays);
    const next = localMidnight(d.getTime());
    setFocused(next);
    const nd = new Date(next);
    if (nd.getMonth() !== view.m || nd.getFullYear() !== view.y) setView({ y: nd.getFullYear(), m: nd.getMonth() });
  };
  const shiftMonth = (n: number) => {
    const d = new Date(view.y, view.m + n, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  const quick = (label: string, ms: number) => (
    <button
      key={label}
      type="button"
      onClick={() => pick(ms)}
      className="comp-date-popover__quick rounded px-1.5 py-0.5 hover:bg-foreground/10"
    >
      {label}
    </button>
  );

  return (
    <div
      ref={rootRef}
      role="dialog"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          move(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          move(1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          move(-7);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          move(7);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          shiftMonth(-1);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          shiftMonth(1);
        } else if (e.key === "Enter") {
          e.preventDefault();
          pick(focused);
        }
      }}
      className={`comp-date-popover absolute z-[210] w-[248px] rounded-lg border border-border p-2 shadow-md ${
        align === "right" ? "right-0" : "left-0"
      } ${anchor === "up" ? "bottom-full mb-1" : "top-full mt-1"}`}
      style={{ backgroundColor: "var(--popover)", color: "var(--popover-foreground)" }}
    >
      <div className="mb-1 flex items-center gap-1 px-1">
        {quick("Today", today)}
        {quick("Tomorrow", today + 86400000)}
        {quick("Next week", today + 7 * 86400000)}
      </div>
      <div className="flex items-center justify-between px-1 py-1">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-foreground/10"
        >
          <ChevronLeft size={14} className="opacity-70" />
        </button>
        <span className="font-medium">
          {new Date(view.y, view.m).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-foreground/10"
        >
          <ChevronRight size={14} className="opacity-70" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-0.5 text-center opacity-70">
            {w}
          </div>
        ))}
        {days.map((ms) => {
          const inMonth = new Date(ms).getMonth() === view.m;
          const selected = value != null && ms === value;
          const isToday = ms === today;
          const isFocused = ms === focused;
          return (
            <button
              key={ms}
              type="button"
              onClick={() => pick(ms)}
              className={`comp-date-popover__day flex h-7 w-7 items-center justify-center rounded
                ${selected ? "bg-primary/20" : "hover:bg-foreground/10"}
                ${isFocused && !selected ? "bg-foreground/10" : ""}
                ${isToday ? "ring-1 ring-primary/50" : ""}
                ${inMonth ? "" : "opacity-70"}`}
            >
              {new Date(ms).getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-end gap-1 px-1">
        <button
          type="button"
          onClick={() => {
            onChange(null);
            onClose();
          }}
          className="rounded px-1.5 py-0.5 opacity-70 hover:bg-foreground/10 hover:opacity-100"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
