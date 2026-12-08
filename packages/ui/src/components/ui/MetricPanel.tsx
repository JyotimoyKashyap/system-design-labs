import * as React from "react";
import { metricPanelVariants, textVariants } from "../../variants";
import { cn } from "../../lib/utils";

export interface MetricPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string;
  value: React.ReactNode;
  hint?: string;
  accent?: boolean;
}

export function MetricPanel({
  label,
  value,
  hint,
  accent = false,
  className,
  ...props
}: MetricPanelProps) {
  return (
    <div className={cn(metricPanelVariants(), className)} {...props}>
      <span className={textVariants({ type: "label", size: "sm", tone: "muted" })}>
        {label}
      </span>
      <div
        className={textVariants({
          type: "code",
          size: "lg",
          tone: accent ? "accent" : "primary",
          className: "font-medium sm:text-lg leading-tight",
        })}
      >
        {value}
      </div>
      {hint && (
        <span className={textVariants({ type: "small", size: "sm", tone: "subtle", className: "truncate" })}>
          {hint}
        </span>
      )}
    </div>
  );
}
