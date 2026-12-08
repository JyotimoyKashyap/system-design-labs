import * as React from "react";
import { filterTabVariants, segmentedGroupVariants, textVariants, type ButtonSize } from "../../variants";
import { cn } from "../../lib/utils";

export interface SegmentedOption<T extends string = string> {
  id: T;
  label: string;
}

export interface SegmentedControlProps<T extends string = string> {
  label?: string;
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: ButtonSize;
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  label,
  options,
  value,
  onChange,
  size = "xs",
  className,
}: SegmentedControlProps<T>) {
  return (
    <div className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      {label && (
        <span className={textVariants({ type: "label", tone: "muted" })}>
          {label}
        </span>
      )}
      <div role="group" aria-label={label || "Options"} className={segmentedGroupVariants()}>
        {options.map((option) => {
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              data-active={active ? "true" : "false"}
              aria-pressed={active}
              className={filterTabVariants({ size, className: "border-0 data-[active=true]:border-0" })}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
