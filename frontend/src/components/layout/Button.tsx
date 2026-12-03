import type { CSSProperties, ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { extendedColor } from "@/utils/extendedColor";
import { cn } from "@/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-xl border font-inter-regular transition-colors hover:cursor-pointer has-[>svg]:gap-2 focus-visible:outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        primary:
          "border-[var(--button-border)] bg-[var(--button-bg)] text-[var(--button-fg)] hover:bg-[var(--button-hover)] active:bg-[var(--button-active)] focus-visible:ring-[var(--button-ring)]",
        secondary:
          "border-[var(--button-border)] bg-[var(--button-bg)] text-[var(--button-fg)] hover:bg-[var(--button-hover)] active:bg-[var(--button-active)] focus-visible:ring-[var(--button-ring)]",
        outline:
          "border-[var(--button-border)] bg-[var(--button-bg)] text-[var(--button-fg)] hover:bg-[var(--button-hover)] active:bg-[var(--button-active)] focus-visible:ring-[var(--button-ring)]",
        auth:
          "w-[255px] border-[var(--button-border)] bg-[var(--button-bg)] font-iosevka-charon-mono-bold text-[var(--button-fg)] hover:bg-[var(--button-hover)] active:bg-[var(--button-active)] focus-visible:ring-[var(--button-ring)]",
      },
      size: {
        sm: "h-10 px-[15px] text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-[18px] text-base",
        smIcon: "size-10 p-2",
        mdIcon: "size-10 p-[10px]",
        lgIcon: "size-12 p-3",
        auth: "h-[51px] rounded-2xl text-[28px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "sm",
    },
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

type ButtonColorVariables = CSSProperties & {
  "--button-bg": string;
  "--button-hover": string;
  "--button-active": string;
  "--button-fg": string;
  "--button-border": string;
  "--button-ring": string;
};

const buttonColors: Record<ButtonVariant, ButtonColorVariables> = {
  primary: {
    "--button-bg": extendedColor.action.primary,
    "--button-hover": extendedColor.brand.deep,
    "--button-active": extendedColor.brand.deep,
    "--button-fg": extendedColor.auth.ivory,
    "--button-border": extendedColor.action.primary,
    "--button-ring": extendedColor.status["info-surface"],
  },
  secondary: {
    "--button-bg": extendedColor.surface.subtle,
    "--button-hover": `color-mix(in srgb, ${extendedColor.surface.subtle} 88%, ${extendedColor.action.primary})`,
    "--button-active": `color-mix(in srgb, ${extendedColor.surface.subtle} 78%, ${extendedColor.action.primary})`,
    "--button-fg": extendedColor.action.primary,
    "--button-border": extendedColor.action.primary,
    "--button-ring": extendedColor.border.default,
  },
  outline: {
    "--button-bg": extendedColor.surface.default,
    "--button-hover": extendedColor.surface.subtle,
    "--button-active": `color-mix(in srgb, ${extendedColor.surface.subtle} 82%, ${extendedColor.action.primary})`,
    "--button-fg": extendedColor.action.primary,
    "--button-border": extendedColor.border.default,
    "--button-ring": extendedColor.status["info-surface"],
  },
  auth: {
    "--button-bg": extendedColor.surface.accent,
    "--button-hover": `color-mix(in srgb, ${extendedColor.surface.accent} 86%, black)`,
    "--button-active": `color-mix(in srgb, ${extendedColor.surface.accent} 76%, black)`,
    "--button-fg": extendedColor.auth.ivory,
    "--button-border": extendedColor.surface.accent,
    "--button-ring": extendedColor.status["info-surface"],
  },
};

export type ButtonProps = Omit<ComponentProps<"button">, "className"> &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    variant?: ButtonVariant;
    size?: ButtonSize;
  };

export function Button({
  className,
  variant = "primary",
  size = "sm",
  style,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      style={{ ...buttonColors[variant], ...style }}
      type={type}
      {...props}
    />
  );
}

export { buttonColors, buttonVariants };
