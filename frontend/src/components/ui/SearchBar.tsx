import React from 'react';
import { Search } from 'lucide-react';

export interface SearchBarProps {
  placeholder?: string;
  value: string;
  onChange: (val: string) => void;
  onSearch?: () => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  placeholder = 'Search domains, emails, IPs, or indicators...',
  value,
  onChange,
  onSearch,
}) => {
  return (
    <div className="relative flex items-center w-full">
      <Search className="w-4 h-4 text-muted absolute left-3.5" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onSearch && onSearch()}
        placeholder={placeholder}
        className="w-full bg-[#040813]/90 border border-border rounded-xl pl-10 pr-4 py-2.5 text-xs text-foreground placeholder:text-muted/50 focus:outline-none focus:border-primary transition-all"
      />
    </div>
  );
};
