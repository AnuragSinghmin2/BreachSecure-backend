import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  disabled,
  ...props
}) => {
  let baseStyles = 'inline-flex items-center justify-center font-semibold rounded-xl transition-all duration-200 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed';

  let variantStyles = 'btn-primary-reference';
  if (variant === 'outline') {
    variantStyles = 'btn-outline-reference';
  } else if (variant === 'secondary') {
    variantStyles = 'bg-secondary hover:bg-secondary-hover text-white shadow-lg shadow-secondary/30';
  } else if (variant === 'ghost') {
    variantStyles = 'bg-transparent text-muted hover:text-white hover:bg-white/5 border border-transparent';
  } else if (variant === 'danger') {
    variantStyles = 'bg-danger/10 hover:bg-danger/20 text-danger border border-danger/30';
  }

  let sizeStyles = 'px-4 py-2 text-sm';
  if (size === 'sm') sizeStyles = 'px-3 py-1.5 text-xs';
  if (size === 'lg') sizeStyles = 'px-6 py-3 text-base';

  return (
    <button
      className={`${baseStyles} ${variantStyles} ${sizeStyles} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
      {icon && <span className="ml-2 shrink-0">{icon}</span>}
    </button>
  );
};
