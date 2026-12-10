import { Dialog as RadixDialog, Tooltip as RadixTooltip } from 'radix-ui';
import type React from 'react';
import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'icon';
}

/**
 * Accessible button primitive styled with FossFLOW theme tokens.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
          'disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
          variant === 'default' &&
            'bg-[var(--accent)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]',
          variant === 'secondary' &&
            'bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)]',
          variant === 'outline' &&
            'bg-transparent text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] border border-[var(--border-strong)]',
          variant === 'ghost' &&
            'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]',
          variant === 'danger' &&
            'bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 border border-rose-500/25',
          size === 'sm' && 'h-7 px-2.5 text-xs',
          size === 'md' && 'h-8 px-3 text-xs',
          size === 'icon' && 'h-8 w-8 p-0',
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

/**
 * Text input primitive matching FossFLOW floating surface tokens.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        'h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 text-xs',
        'text-[var(--text-primary)] placeholder:text-[var(--text-muted)]',
        'focus:border-[var(--accent)] focus:outline-none transition-colors',
        className
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'accent' | 'neutral' | 'danger' | 'success';
}

/**
 * Compact numeric or status badge (matches the Figma sidebar notification pill).
 */
export const Badge = ({ className, variant = 'accent', ...props }: BadgeProps) => {
  return (
    <span
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-none',
        variant === 'accent' && 'bg-[var(--accent)] text-[var(--accent-foreground)]',
        variant === 'neutral' && 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]',
        variant === 'danger' && 'bg-rose-500/20 text-rose-400',
        variant === 'success' && 'bg-emerald-500/20 text-emerald-400',
        className
      )}
      {...props}
    />
  );
};

export interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: React.ReactNode;
}

/**
 * Radix-backed hover tooltip with optional keyboard shortcut pill.
 */
export const Tooltip = ({ label, shortcut, side = 'right', children }: TooltipProps) => {
  return (
    <RadixTooltip.Root delayDuration={250}>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={8}
          className={cn(
            'z-50 flex items-center gap-2 rounded-lg border border-[var(--border-strong)]',
            'bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg'
          )}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
              {shortcut}
            </kbd>
          )}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
};

export const TooltipProvider = RadixTooltip.Provider;

export interface ModalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Accessible Radix Dialog wrapper for command palette, shortcuts, and confirmations.
 */
export const ModalDialog = ({
  open,
  onOpenChange,
  title,
  description,
  children,
  className
}: ModalDialogProps) => {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <RadixDialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-rail)] p-4 shadow-2xl',
            'text-[var(--text-primary)] focus:outline-none',
            className
          )}
        >
          <RadixDialog.Title className="text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </RadixDialog.Title>
          {description && (
            <RadixDialog.Description className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {description}
            </RadixDialog.Description>
          )}
          <div className="mt-3">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
};

export const Separator = ({ className }: { className?: string }) => (
  <div className={cn('h-px w-full bg-[var(--border-subtle)]', className)} />
);
