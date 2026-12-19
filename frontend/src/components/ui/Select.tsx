import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: { label: string; value: string }[];
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  className = '',
  ...props
}) => {
  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs font-mono font-semibold text-accent-purple mb-1.5 uppercase tracking-wider">
          {label}
        </label>
      )}
      <select
        className={`w-full bg-[#040813]/80 border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-primary px-4 py-2.5 ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-background text-foreground">
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};
