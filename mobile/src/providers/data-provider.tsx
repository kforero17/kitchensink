import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import type { Database } from '@/db/database';
import type { LocalDate } from '@/domain/dates';
import { importWeights, syncDayToHealth } from '@/services/health';
import { toMessage } from '@/services/errors';
import { openDatabases, type Databases } from './open-databases';

type WriteOptions<T> = {
  /** The diary day this write changes. */
  diaryDate?: LocalDate;
  /** For writes that only know which diary days changed once they finish. */
  getDiaryDates?: (result: T) => LocalDate[];
};

type DataContextValue = Databases & {
  /** Changes after every write, so queries know to reload. */
  revision: number;
  /** Runs writes one at a time, since they share one SQLite connection. */
  write: <T>(task: (db: Database) => Promise<T>, options?: WriteOptions<T>) => Promise<T>;
  healthError: string | null;
};

const DataContext = createContext<DataContextValue | null>(null);

type DataProviderProps = {
  children: ReactNode;
  loading: ReactNode;
  renderError: (message: string, retry: () => void) => ReactNode;
};

export function DataProvider({ children, loading, renderError }: DataProviderProps) {
  const [databases, setDatabases] = useState<Databases | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    openDatabases().then(
      (opened) => isCurrent && setDatabases(opened),
      (cause) => isCurrent && setError(toMessage(cause)),
    );
    return () => {
      isCurrent = false;
    };
  }, [attempt]);

  const retry = () => {
    setError(null);
    setAttempt((value) => value + 1);
  };

  if (error !== null) return renderError(error, retry);
  if (!databases) return loading;
  return <OpenDataProvider databases={databases}>{children}</OpenDataProvider>;
}

function OpenDataProvider({ databases, children }: { databases: Databases; children: ReactNode }) {
  const { db, usda } = databases;
  const [revision, setRevision] = useState(0);
  const [healthError, setHealthError] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const reportHealth = useCallback((work: Promise<void>) => {
    work.then(() => setHealthError(null), (cause) => setHealthError(toMessage(cause)));
  }, []);

  const write = useCallback<DataContextValue['write']>((task, options) => {
    const result = queue.current.then(() => task(db));
    queue.current = result.catch(() => undefined);
    return result.then((value) => {
      setRevision((current) => current + 1);
      const dates = options?.diaryDate ? [options.diaryDate] : (options?.getDiaryDates?.(value) ?? []);
      if (dates.length > 0) {
        reportHealth(Promise.all(dates.map((date) => syncDayToHealth(db, date))).then(() => undefined));
      }
      return value;
    });
  }, [db, reportHealth]);

  useEffect(() => {
    const refreshWeights = () => reportHealth(write(importWeights));
    refreshWeights();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshWeights();
    });
    return () => subscription.remove();
  }, [reportHealth, write]);

  return <DataContext value={{ db, usda, revision, write, healthError }}>{children}</DataContext>;
}

export function useData(): DataContextValue {
  const value = use(DataContext);
  if (!value) throw new Error('useData must be used inside DataProvider');
  return value;
}

export type QueryState<T> = { data: T | undefined; error: string | null };

/** Runs `load` again after every write. Pass a memoized function. The last result stays visible while reloading. */
export function useQuery<T>(load: (databases: Databases) => Promise<T>): QueryState<T> {
  const { db, usda, revision } = useData();
  const [state, setState] = useState<QueryState<T>>({ data: undefined, error: null });
  useEffect(() => {
    let isCurrent = true;
    load({ db, usda }).then(
      (data) => isCurrent && setState({ data, error: null }),
      (cause) => isCurrent && setState((previous) => ({ ...previous, error: toMessage(cause) })),
    );
    return () => {
      isCurrent = false;
    };
  }, [db, usda, revision, load]);
  return state;
}
