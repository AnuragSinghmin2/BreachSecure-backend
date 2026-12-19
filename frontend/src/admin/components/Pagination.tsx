import React from 'react';

interface PaginationProps {
  page: number;
  limit: number;
  total: number;
  onChange: (next: { page?: number; limit?: number }) => void;
  pageSizeOptions?: number[];
}

function pageItems(page: number, totalPages: number): Array<number | '…'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const items: Array<number | '…'> = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) items.push('…');
  for (let n = start; n <= end; n += 1) items.push(n);
  if (end < totalPages - 1) items.push('…');
  items.push(totalPages);
  return items;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  limit,
  total,
  onChange,
  pageSizeOptions = [10, 20, 50, 100],
}) => {
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-[var(--muted)]">
        Showing {from} to {to} of {total}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
          Rows
          <select
            value={limit}
            onChange={(event) => onChange({ limit: Number(event.target.value), page: 1 })}
            className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-xs text-[var(--text)]"
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1">
          {pageItems(page, totalPages).map((item, index) =>
            item === '…' ? (
              <span key={`e-${index}`} className="px-1 text-xs text-[var(--muted-soft)]">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onChange({ page: item })}
                className={`h-8 min-w-8 rounded-md px-2 text-xs font-semibold ${
                  item === page
                    ? 'bg-[var(--active)] border border-[var(--active-border)]'
                    : 'text-[var(--muted)] hover:bg-[var(--panel-soft)]'
                }`}
              >
                {item}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
