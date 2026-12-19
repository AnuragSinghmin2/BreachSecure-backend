import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useQueryParams() {
  const [params, setParams] = useSearchParams();

  const get = useCallback((key: string, fallback = '') => params.get(key) ?? fallback, [params]);

  const set = useCallback(
    (updates: Record<string, string | number | null | undefined>, replace = true) => {
      const next = new URLSearchParams(params);
      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      });
      setParams(next, { replace });
    },
    [params, setParams]
  );

  return useMemo(() => ({ params, get, set }), [params, get, set]);
}
