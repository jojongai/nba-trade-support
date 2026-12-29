"use client";

import { forwardRef, useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Button                                                                      */
/* -------------------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent font-semibold text-accent-ink hover:bg-accent-hover",
  secondary: "border border-line-strong bg-raised text-ink hover:border-ink-ghost hover:bg-[#1e1e23]",
  ghost: "text-ink-muted hover:bg-white/[0.05] hover:text-ink",
  danger: "text-ink-muted hover:bg-loss/10 hover:text-loss-text",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-9 px-3.5 text-[13px]",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md") {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size]);
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
>(function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }, ref) {
  return <button ref={ref} type={type} className={cx(buttonClass(variant, size), className)} {...rest} />;
});

/* -------------------------------------------------------------------------- */
/* Segmented control                                                           */
/* -------------------------------------------------------------------------- */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[];
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx(
        "inline-flex items-center rounded border border-line bg-canvas p-0.5",
        size === "sm" ? "h-8" : "h-9"
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={opt.disabled}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            className={cx(
              "h-full rounded-[4px] px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              active ? "bg-raised text-ink shadow-[inset_0_0_0_1px_#33333b]" : "text-ink-faint hover:text-ink-muted"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Layout helpers                                                              */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="label mb-2">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[13px] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PanelHeader({
  title,
  meta,
  actions,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex min-h-[44px] items-center justify-between gap-3 border-b border-line px-4 py-2", className)}>
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="truncate text-[13px] font-semibold text-ink">{title}</h2>
        {meta && <span className="truncate text-xs text-ink-faint">{meta}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

/* -------------------------------------------------------------------------- */
/* Small data atoms                                                            */
/* -------------------------------------------------------------------------- */

/** Signed number with win/loss tint. `invert` for stats where lower is better (TOV). */
export function Delta({
  value,
  digits = 1,
  suffix = "",
  invert = false,
  className,
}: {
  value: number;
  digits?: number;
  suffix?: string;
  invert?: boolean;
  className?: string;
}) {
  const rounded = Number(value.toFixed(digits));
  const good = invert ? rounded < 0 : rounded > 0;
  const bad = invert ? rounded > 0 : rounded < 0;
  return (
    <span className={cx("num", good ? "text-win-text" : bad ? "text-loss-text" : "text-ink-faint", className)}>
      {rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}
      {Math.abs(rounded).toFixed(digits)}
      {suffix}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[3px] border border-line-strong bg-raised px-1 font-mono text-[10px] text-ink-faint">
      {children}
    </kbd>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("inline-block h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-ink-ghost border-t-ink", className)}
    />
  );
}

export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <p className="text-[13px] font-medium text-ink-muted">{title}</p>
      {children && <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-faint">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({
  tone = "neutral",
  children,
  onDismiss,
  className,
}: {
  tone?: "neutral" | "error" | "warn" | "success";
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const tones = {
    neutral: "border-line bg-surface text-ink-muted",
    error: "border-loss/30 bg-loss/[0.06] text-loss-text",
    warn: "border-even/30 bg-even/[0.06] text-even-text",
    success: "border-win/30 bg-win/[0.06] text-win-text",
  } as const;
  return (
    <div className={cx("flex items-start gap-3 rounded border px-3 py-2 text-[13px]", tones[tone], className)} role={tone === "error" ? "alert" : "status"}>
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="mt-0.5 shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Modal                                                                       */
/* -------------------------------------------------------------------------- */

export function Modal({
  open,
  onClose,
  labelledBy,
  children,
  width = "max-w-md",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
  width?: string;
  dismissible?: boolean;
}) {
  useEffect(() => {
    if (!open || !dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[200] flex animate-fade-in items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={() => dismissible && onClose()}
    >
      <div
        className={cx(
          "w-full animate-slide-up overflow-hidden rounded-md border border-line-strong bg-surface shadow-[0_24px_64px_-12px_rgba(0,0,0,0.7)]",
          width
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
