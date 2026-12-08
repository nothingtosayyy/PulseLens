import { useEffect, useId, type ComponentProps, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { IconButton } from './icon-button';

const spring = { type: 'spring', stiffness: 420, damping: 34 } as const;

export interface CardProps extends ComponentProps<'div'> {
  variant?: 'elevated' | 'subtle' | 'outline';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const CARD_VARIANTS: Record<NonNullable<CardProps['variant']>, string> = {
  elevated: 'bg-surface shadow-[var(--shadow-card)]',
  subtle: 'bg-subtle ring-1 ring-inset ring-[var(--border)]',
  outline: 'bg-surface ring-1 ring-inset ring-[var(--border)]',
};

const CARD_PADDING: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

/** UI Stacks surface card: 20px radius, token-backed surface and hairline card shadow. */
export function Card({
  variant = 'elevated',
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-[20px] text-fg ${CARD_VARIANTS[variant]} ${CARD_PADDING[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface DividerProps extends ComponentProps<'hr'> {
  orientation?: 'horizontal' | 'vertical';
}

export function Divider({
  orientation = 'horizontal',
  className = '',
  ...rest
}: DividerProps) {
  if (orientation === 'vertical') {
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        className={`inline-block h-4 w-px shrink-0 bg-border ${className}`}
      />
    );
  }
  return (
    <hr
      className={`my-0 h-px w-full border-0 bg-border ${className}`}
      {...rest}
    />
  );
}

export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  ariaLabel?: string;
  children: ReactNode;
  className?: string;
}

const DIALOG_SIZES: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
};

/** UI Stacks modal dialog using --scrim, --surface, and --shadow-overlay tokens. */
export function Dialog({
  open,
  onClose,
  size = 'md',
  closeOnBackdrop = true,
  ariaLabel,
  children,
  className = '',
}: DialogProps) {
  const reduce = useReducedMotion();
  const titleId = useId();

  useEffect(() => {
    if (!open || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="us-dialog-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduce ? { duration: 0 } : { duration: 0.16 }}
          onClick={() => {
            if (closeOnBackdrop && onClose) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4"
        >
          <motion.div
            key="us-dialog-panel"
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabel ? undefined : titleId}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 4 }}
            transition={reduce ? { duration: 0 } : spring}
            onClick={(e) => e.stopPropagation()}
            className={`max-h-[88vh] w-full overflow-y-auto rounded-[20px] bg-surface p-6 text-fg shadow-[var(--shadow-overlay)] ${DIALOG_SIZES[size]} ${className}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export interface DialogHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
}

export function DialogHeader({
  title,
  description,
  onClose,
  closeLabel = '关闭弹窗',
  className = '',
}: DialogHeaderProps) {
  return (
    <div className={`flex items-start justify-between gap-4 pb-4 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.015em] text-fg">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-[13px] leading-5 text-fg-muted">{description}</p>
        )}
      </div>
      {onClose && (
        <IconButton
          variant="ghost"
          size="sm"
          onClick={onClose}
          aria-label={closeLabel}
        >
          <X />
        </IconButton>
      )}
    </div>
  );
}
