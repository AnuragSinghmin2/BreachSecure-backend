import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({ open, title, onClose, children, footer }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="admin-modal-title" className="admin-card w-full max-w-lg">
        <header className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
          <h2 id="admin-modal-title" className="text-base font-bold">
            {title}
          </h2>
          <button type="button" className="admin-icon-btn" aria-label="Close modal" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="p-5">{children}</div>
        {footer ? <footer className="border-t border-[var(--line)] p-4">{footer}</footer> : null}
      </div>
    </div>
  );
};
