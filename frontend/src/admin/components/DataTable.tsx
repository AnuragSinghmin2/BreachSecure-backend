import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { TableSkeleton } from './Skeleton';
import { Pagination } from './Pagination';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  sortable?: boolean;
  sticky?: boolean;
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyMessage?: string;
  sortId?: string;
  sortDir?: 'asc' | 'desc';
  onSortChange?: (id: string, dir: 'asc' | 'desc') => void;
  selectable?: boolean;
  selectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  bulkActions?: React.ReactNode;
  page?: number;
  limit?: number;
  total?: number;
  onPageChange?: (next: { page?: number; limit?: number }) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyMessage,
  sortId,
  sortDir = 'asc',
  onSortChange,
  selectable,
  selectedIds = [],
  onSelectedIdsChange,
  bulkActions,
  page,
  limit,
  total,
  onPageChange,
}: DataTableProps<T>) {
  const [localSort, setLocalSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(null);
  const activeSortId = sortId ?? localSort?.id;
  const activeSortDir = sortId ? sortDir : localSort?.dir ?? 'asc';

  const allIds = useMemo(() => rows.map(rowKey), [rows, rowKey]);
  const allSelected = selectable && allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));

  const toggleSort = (id: string) => {
    const nextDir = activeSortId === id && activeSortDir === 'asc' ? 'desc' : 'asc';
    onSortChange?.(id, nextDir);
    if (!onSortChange) setLocalSort({ id, dir: nextDir });
  };

  const toggleAll = () => {
    if (!onSelectedIdsChange) return;
    onSelectedIdsChange(allSelected ? [] : allIds);
  };

  const toggleOne = (id: string) => {
    if (!onSelectedIdsChange) return;
    onSelectedIdsChange(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  };

  return (
    <div className="admin-card overflow-hidden">
      {selectable && selectedIds.length > 0 ? (
        <div className="admin-bulk-bar">
          <span className="text-xs font-semibold">{selectedIds.length} selected</span>
          {bulkActions}
        </div>
      ) : null}

      {error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : loading ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState title={emptyTitle} message={emptyMessage} />
      ) : (
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                {selectable ? (
                  <th scope="col" className="sticky-col w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all rows"
                    />
                  </th>
                ) : null}
                {columns.map((column, index) => {
                  const sticky = column.sticky || (!selectable && index === 0);
                  return (
                    <th key={column.id} scope="col" className={`${sticky ? 'sticky-col' : ''} ${column.className ?? ''}`}>
                      {column.sortable ? (
                        <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleSort(column.id)}>
                          {column.header}
                          {activeSortId === column.id ? (
                            activeSortDir === 'asc' ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )
                          ) : (
                            <ChevronDown className="h-3 w-3 opacity-30" />
                          )}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const id = rowKey(row);
                return (
                  <tr key={id} className="hover:bg-[var(--panel-soft)]">
                    {selectable ? (
                      <td className="sticky-col">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(id)}
                          onChange={() => toggleOne(id)}
                          aria-label={`Select row ${id}`}
                        />
                      </td>
                    ) : null}
                    {columns.map((column, index) => {
                      const sticky = column.sticky || (!selectable && index === 0);
                      return (
                        <td key={column.id} className={`${sticky ? 'sticky-col' : ''} ${column.className ?? ''}`}>
                          {column.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {typeof page === 'number' && typeof limit === 'number' && typeof total === 'number' && onPageChange ? (
        <Pagination page={page} limit={limit} total={total} onChange={onPageChange} />
      ) : null}
    </div>
  );
}
