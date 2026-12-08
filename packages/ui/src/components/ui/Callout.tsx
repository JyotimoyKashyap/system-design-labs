import * as React from "react";
import { calloutVariants, textVariants, type CalloutTone } from "../../variants";
import { cn } from "../../lib/utils";

export interface CalloutProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CalloutTone;
  eyebrow?: string;
}

const Callout = React.forwardRef<HTMLDivElement, CalloutProps>(
  ({ className, tone = "note", eyebrow, children, ...props }, ref) => (
    <aside
      ref={ref}
      className={cn(calloutVariants(tone), className)}
      {...props}
    >
      {eyebrow && (
        <div className={textVariants({ type: "label", size: "sm", tone: "muted", className: "mb-1.5" })}>
          {eyebrow}
        </div>
      )}
      <div className="text-sm leading-relaxed">{children}</div>
    </aside>
  )
);
Callout.displayName = "Callout";

export { Callout };
