import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastProps {
  message: string;
  type?: 'success' | 'danger' | 'info';
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, type = 'info', onClose }) => {
  let icon = <Info className="w-4 h-4 text-info" />;
  let border = 'border-info/30 bg-info/10';

  if (type === 'success') {
    icon = <CheckCircle2 className="w-4 h-4 text-success" />;
    border = 'border-success/30 bg-success/10';
  } else if (type === 'danger') {
    icon = <AlertCircle className="w-4 h-4 text-danger" />;
    border = 'border-danger/30 bg-danger/10';
  }

  return (
    <div className={`fixed bottom-5 right-5 z-50 flex items-center space-x-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-2xl text-xs font-semibold text-foreground ${border}`}>
      {icon}
      <span>{message}</span>
      <button onClick={onClose} className="p-0.5 rounded hover:bg-white/10 text-muted hover:text-foreground">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
