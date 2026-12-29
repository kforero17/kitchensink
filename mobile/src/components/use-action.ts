import { useRef, useState } from 'react';

import { toMessage } from '@/services/errors';

/** Runs one action at a time, ignoring double taps and keeping any failure to show. */
export function useAction() {
  const isRunning = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsBusy(true);
    setError(null);
    await action().catch((cause) => setError(toMessage(cause)));
    isRunning.current = false;
    setIsBusy(false);
  };

  return { isBusy, error, run };
}
