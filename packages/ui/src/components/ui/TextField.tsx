import * as React from "react";
import { textVariants, type TextSize, type TextTone, type TextType } from "../../variants";

export type TextElement =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "p"
  | "span"
  | "div"
  | "code"
  | "label"
  | "time";

export interface TextFieldProps extends React.HTMLAttributes<HTMLElement> {
  type?: TextType;
  size?: TextSize;
  tone?: TextTone;
  as?: TextElement;
}

function getDefaultElement(type: TextType, size?: TextSize): TextElement {
  switch (type) {
    case "heading":
      return size === "hero" ? "h1" : "h2";
    case "subheading":
      return "h3";
    case "body":
      return "p";
    case "code":
      return "code";
    case "label":
    case "small":
    default:
      return "span";
  }
}

export function TextField({
  type = "body",
  size,
  tone,
  as,
  className,
  children,
  ...props
}: TextFieldProps) {
  const Component = as ?? getDefaultElement(type, size);
  return React.createElement(
    Component,
    {
      className: textVariants({ type, size, tone, className }),
      ...props,
    },
    children
  );
}

export const Text = TextField;
