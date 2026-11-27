import { VOCAB_PALETTE_GRID } from "../lib/vocab.js";

interface ColorGridProps {
  value: string;
  onPick: (color: string) => void;
}

/**
 * Hue×shade swatch grid — one column per hue, darkest at top lightening down.
 * Shared by AddVocabModal and the settings color swatch popover.
 */
export default function ColorGrid({ value, onPick }: ColorGridProps) {
  return (
    <div className="comp-color-grid flex gap-1.5">
      {VOCAB_PALETTE_GRID.map((col, ci) => (
        <div key={ci} className="comp-color-grid__col flex flex-col gap-1.5">
          {col.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              onClick={() => onPick(c)}
              className={`comp-color-grid__swatch h-5 w-5 rounded-full ${
                c.toLowerCase() === value.toLowerCase()
                  ? "ring-2 ring-offset-2 ring-offset-background ring-foreground/60"
                  : ""
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
