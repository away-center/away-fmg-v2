import clsx from "clsx";
import type { DealDecision } from "@/types";

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("bg-white rounded-xl border border-border shadow-card", className)}>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneClasses = {
    default: "text-ink",
    good: "text-good",
    warn: "text-warn",
    bad: "text-bad",
  }[tone];
  return (
    <div className="bg-white rounded-xl border border-border p-5 shadow-card">
      <div className="text-[11px] uppercase tracking-[0.15em] text-muted mb-2">{label}</div>
      <div className={clsx("font-display text-2xl font-medium tabular", toneClasses)}>{value}</div>
      {hint && <div className="text-xs text-muted mt-1">{hint}</div>}
    </div>
  );
}

export function DecisionBadge({ decision }: { decision: DealDecision }) {
  const config: Record<DealDecision, { label: string; bg: string; text: string }> = {
    proceed: { label: "Proceed", bg: "bg-good/10", text: "text-good" },
    proceed_if_renegotiated: { label: "Renegotiate", bg: "bg-warn/10", text: "text-warn" },
    reject: { label: "Reject", bg: "bg-bad/10", text: "text-bad" },
    pending: { label: "Pending", bg: "bg-cream", text: "text-muted" },
  };
  const c = config[decision];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium", c.bg, c.text)}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {c.label}
    </span>
  );
}

export function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-display text-xl font-medium">{children}</h2>
      {hint && <div className="text-sm text-muted mt-1">{hint}</div>}
    </div>
  );
}

export function FormField({
  label,
  hint,
  children,
  required,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block">
      <div className="text-xs font-medium text-ink mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-signal">*</span>}
      </div>
      {children}
      {hint && <div className="text-[11px] text-muted mt-1">{hint}</div>}
    </label>
  );
}

export function NumberInput({
  value,
  onChange,
  placeholder,
  step,
  min,
  max,
}: {
  value: number;
  onChange: (n: number) => void;
  placeholder?: string;
  step?: number;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      placeholder={placeholder}
      step={step}
      min={min}
      max={max}
      className="w-full px-3 py-2 bg-white border border-border rounded-lg text-sm tabular focus:border-teal transition-colors"
    />
  );
}

/**
 * CurrencyInput — for INR amounts. Type a raw number, see live "= ₹X L" / "₹X Cr" hint
 * underneath. Catches "I typed an extra zero" errors that NumberInput silently lets through.
 */
export function CurrencyInput({
  value,
  onChange,
  placeholder,
}: {
  value: number;
  onChange: (n: number) => void;
  placeholder?: string;
}) {
  const fmtPretty = (n: number) => {
    if (!Number.isFinite(n) || n === 0) return "";
    if (Math.abs(n) >= 1e7) return `= ₹${(n / 1e7).toFixed(2)} Cr`;
    if (Math.abs(n) >= 1e5) return `= ₹${(n / 1e5).toFixed(2)} L`;
    if (Math.abs(n) >= 1000) return `= ₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;
    return "";
  };
  return (
    <div>
      <input
        type="number"
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        placeholder={placeholder ?? "₹"}
        className="w-full px-3 py-2 bg-white border border-border rounded-lg text-sm tabular focus:border-teal transition-colors"
        inputMode="decimal"
      />
      {fmtPretty(value) && (
        <div className="text-[11px] text-muted mt-1 tabular">{fmtPretty(value)}</div>
      )}
    </div>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full px-3 py-2 bg-white border border-border rounded-lg text-sm focus:border-teal transition-colors"
    />
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="w-full px-3 py-2 bg-white border border-border rounded-lg text-sm focus:border-teal transition-colors"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={clsx(
          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
          checked ? "bg-teal" : "bg-border"
        )}
      >
        <span
          className={clsx(
            "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
            checked ? "translate-x-6" : "translate-x-1"
          )}
        />
      </button>
      {label && <span className="text-sm">{label}</span>}
    </label>
  );
}

export function Button({
  children,
  variant = "primary",
  onClick,
  disabled,
  type = "button",
  className,
}: {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  const variants = {
    primary: "bg-ink text-paper hover:bg-teal",
    secondary: "bg-white border border-border text-ink hover:border-ink",
    ghost: "text-ink hover:bg-cream",
    danger: "bg-bad/10 text-bad hover:bg-bad hover:text-white",
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
}
