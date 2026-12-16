import type { ComponentProps } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
const variants = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors [&_svg]:size-5',
  {
    variants: {
      variant: {
        default: 'bg-accent text-white hover:bg-teal-800',
        outline: 'border border-border bg-white hover:bg-background',
        ghost: 'hover:bg-black/5',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);
export function Button({
  asChild,
  variant,
  className,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(variants({ variant }), className)} {...props} />;
}
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-3xl border border-border bg-white p-6 shadow-sm',
        className,
      )}
      {...props}
    />
  );
}
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'min-h-12 w-full rounded-xl border border-border bg-white px-4 aria-invalid:border-red-700',
        className,
      )}
      {...props}
    />
  );
}
