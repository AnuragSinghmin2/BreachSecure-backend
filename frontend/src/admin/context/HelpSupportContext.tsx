import React, { createContext, useContext, useState, useCallback } from 'react';

export type HelpTab = 'contact' | 'faq' | 'channels';

export interface HelpSupportOpenOptions {
  tab?: HelpTab;
  subject?: string;
  category?: string;
}

interface HelpSupportContextValue {
  isOpen: boolean;
  activeTab: HelpTab;
  prefilledSubject: string;
  prefilledCategory: string;
  openHelp: (options?: HelpSupportOpenOptions) => void;
  closeHelp: () => void;
  setActiveTab: (tab: HelpTab) => void;
}

const HelpSupportContext = createContext<HelpSupportContextValue | undefined>(undefined);

export const HelpSupportProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<HelpTab>('contact');
  const [prefilledSubject, setPrefilledSubject] = useState('');
  const [prefilledCategory, setPrefilledCategory] = useState('');

  const openHelp = useCallback((options?: HelpSupportOpenOptions) => {
    if (options?.tab) {
      setActiveTab(options.tab);
    } else {
      setActiveTab('contact');
    }
    setPrefilledSubject(options?.subject || '');
    setPrefilledCategory(options?.category || 'Account & Access');
    setIsOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    setIsOpen(false);
  }, []);

  return (
    <HelpSupportContext.Provider
      value={{
        isOpen,
        activeTab,
        prefilledSubject,
        prefilledCategory,
        openHelp,
        closeHelp,
        setActiveTab,
      }}
    >
      {children}
    </HelpSupportContext.Provider>
  );
};

export const useHelpSupport = () => {
  const context = useContext(HelpSupportContext);
  if (!context) {
    throw new Error('useHelpSupport must be used within a HelpSupportProvider');
  }
  return context;
};

