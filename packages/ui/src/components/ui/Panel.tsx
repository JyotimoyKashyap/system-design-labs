import * as React from "react"
import {
  panelVariants,
  type PanelVariant,
  type PanelVariantsOptions,
} from "../../variants"

export {
  panelVariants,
  type PanelVariant,
  type PanelVariantsOptions,
};

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: PanelVariant;
}

const Panel = React.forwardRef<HTMLDivElement, PanelProps>(
  ({ className, variant = "default", ...props }, ref) => (
    <div
      ref={ref}
      className={panelVariants({ variant, className })}
      {...props}
    />
  )
);
Panel.displayName = "Panel";

export { Panel };
