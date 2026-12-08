import * as React from "react"
import { inputVariants, type InputVariant, type InputSize } from "../../variants"

export { inputVariants, type InputVariant, type InputSize };

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  variant?: InputVariant;
  inputSize?: InputSize;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, variant = "default", inputSize = "default", type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={inputVariants({ variant, size: inputSize, className })}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
