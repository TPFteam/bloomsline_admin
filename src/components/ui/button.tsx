import { forwardRef } from 'react'
import { clsx } from 'clsx'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'outline' | 'destructive'
  size?: 'default' | 'sm' | 'lg'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={clsx(
          'inline-flex items-center justify-center rounded-lg font-medium transition-colors focus:outline-none disabled:opacity-50 disabled:pointer-events-none',
          variant === 'default' && 'bg-gray-900 text-white hover:bg-gray-800',
          variant === 'outline' && 'border border-gray-200 bg-white hover:bg-gray-50 text-gray-700',
          variant === 'destructive' && 'bg-red-600 text-white hover:bg-red-700',
          size === 'default' && 'px-4 py-2 text-sm',
          size === 'sm' && 'px-3 py-1.5 text-xs',
          size === 'lg' && 'px-6 py-3 text-base',
          className
        )}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'
