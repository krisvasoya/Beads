import { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  className?: string;
  elevated?: boolean;
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PAD_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({
  children,
  className = '',
  elevated = false,
  interactive = false,
  padding = 'md',
  ...rest
}: CardProps) {
  return (
    <section
      {...rest}
      className={`rounded-2xl border border-[var(--shayona-border)] ${
        elevated
          ? 'bg-[var(--shayona-surface-elevated)] shadow-[var(--shayona-shadow-elevated)]'
          : 'bg-[var(--shayona-surface)] shadow-[var(--shayona-shadow-card)]'
      } ${
        interactive
          ? 'cursor-pointer transition-all duration-150 hover:-translate-y-[1px] hover:border-[var(--shayona-accent)]/50'
          : ''
      } ${PAD_CLASSES[padding]} ${className}`}
    >
      {children}
    </section>
  );
}
