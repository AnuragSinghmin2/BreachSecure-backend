import { useCallback, useMemo, useState } from 'react';

export interface PaginationState {
  page: number;
  limit: number;
}

export function usePagination(initial: PaginationState = { page: 1, limit: 20 }) {
  const [page, setPage] = useState(initial.page);
  const [limit, setLimit] = useState(initial.limit);

  const onChange = useCallback((next: Partial<PaginationState>) => {
    if (typeof next.limit === 'number') {
      setLimit(next.limit);
      setPage(1);
    }
    if (typeof next.page === 'number') {
      setPage(next.page);
    }
  }, []);

  return useMemo(
    () => ({
      page,
      limit,
      setPage,
      setLimit,
      onChange,
    }),
    [page, limit, onChange]
  );
}
