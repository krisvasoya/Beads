import { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'destructive'
  | 'success'
  | 'icon';

export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--shayona-accent)] text-white hover:bg-[var(--shayona-accent-hover)] border border-transparent shadow-xs',
  secondary:
    'bg-[var(--shayona-surface-subtle)] text-[var(--shayona-text)] border border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-elevated)]',
  outline:
    'bg-[var(--shayona-surface)] text-[var(--shayona-text)] border border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-subtle)]',
  ghost:
    'bg-transparent text-[var(--shayona-text-secondary)] border border-transparent hover:bg-[var(--shayona-surface-subtle)] hover:text-[var(--shayona-text)]',
  destructive:
    'bg-[var(--shayona-baki-bg)] text-[var(--shayona-baki)] border border-[var(--shayona-baki-border)] hover:opacity-90',
  success:
    'bg-[var(--shayona-jama)] text-white border border-transparent hover:opacity-95 shadow-xs',
  icon: 'bg-transparent text-[var(--shayona-text-secondary)] border border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-subtle)] hover:text-[var(--shayona-text)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-xl gap-1.5',
  md: 'px-4 py-2 text-xs rounded-xl gap-2',
  lg: 'px-5 py-2.5 text-sm rounded-xl gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  const sizeClass = variant === 'icon' ? 'p-2 rounded-xl' : SIZE_CLASSES[size];

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${VARIANT_CLASSES[variant]} ${sizeClass} ${className}`}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      {children}
    </button>
  );
}
