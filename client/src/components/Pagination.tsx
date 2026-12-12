import type { PageInfo } from '../graphql/common';
import { formatInt } from '../format';

interface PaginationProps {
  pageInfo: PageInfo;
  onPageChange: (page: number) => void;
  pageSize?: number;
  onPageSizeChange?: (pageSize: number) => void;
  compact?: boolean;
}

function pageWindow(current: number, total: number): (number | '…')[] {
  const pages = new Set([1, total, current - 1, current, current + 1].filter((page) => page >= 1 && page <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const result: (number | '…')[] = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) result.push('…');
    result.push(page);
  });
  return result;
}

export function Pagination({ pageInfo, onPageChange, pageSize, onPageSizeChange, compact }: PaginationProps) {
  const { page, totalPages, totalCount, hasNextPage, hasPreviousPage } = pageInfo;
  return (
    <nav className={`pagination${compact ? ' compact' : ''}`}>
      <span className="muted">Найдено: {formatInt(totalCount)}</span>
      <div className="pages">
        <button type="button" disabled={!hasPreviousPage} onClick={() => onPageChange(page - 1)}>
          ‹
        </button>
        {pageWindow(page, totalPages).map((item, index) =>
          item === '…' ? (
            <span key={`gap-${index}`} className="muted">
              …
            </span>
          ) : (
            <button
              type="button"
              key={item}
              className={item === page ? 'active' : undefined}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ),
        )}
        <button type="button" disabled={!hasNextPage} onClick={() => onPageChange(page + 1)}>
          ›
        </button>
      </div>
      {onPageSizeChange && (
        <label className="inline">
          На странице
          <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      )}
    </nav>
  );
}
