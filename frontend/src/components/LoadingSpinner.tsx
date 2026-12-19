import React from 'react';
import { Shield } from 'lucide-react';

export const LoadingSpinner: React.FC<{ fullScreen?: boolean }> = ({ fullScreen = false }) => {
  const content = (
    <div className="flex flex-col items-center justify-center space-y-3">
      <div className="relative flex items-center justify-center">
        <div className="w-12 h-12 rounded-full border-2 border-primary/20 border-t-accent-purple animate-spin" />
        <Shield className="w-5 h-5 text-accent-cyan absolute" />
      </div>
      <span className="text-xs font-mono text-muted tracking-widest uppercase">Loading BreachRadar...</span>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        {content}
      </div>
    );
  }

  return <div className="p-8 flex justify-center">{content}</div>;
};
