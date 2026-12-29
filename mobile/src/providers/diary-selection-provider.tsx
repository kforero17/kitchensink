import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { currentSelection, resumeSelection, type DiarySelection } from '@/domain/diary-selection';

type SelectionContextValue = {
  selection: DiarySelection;
  select: (change: Partial<DiarySelection>) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function DiarySelectionProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState(() => currentSelection(new Date()));
  const leftAt = useRef<Date | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = new Date();
      if (state === 'active' && leftAt.current) {
        const left = leftAt.current;
        leftAt.current = null;
        setSelection((current) => resumeSelection(current, left, new Date()));
      }
    });
    return () => subscription.remove();
  }, []);

  const select = (change: Partial<DiarySelection>) => setSelection((current) => ({ ...current, ...change }));
  return <SelectionContext value={{ selection, select }}>{children}</SelectionContext>;
}

export function useDiarySelection(): SelectionContextValue {
  const value = use(SelectionContext);
  if (!value) throw new Error('useDiarySelection must be used inside DiarySelectionProvider');
  return value;
}
