import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { displayValue } from '../lib/values';
import type { ColumnInfo, QueryRow } from '../types';

export function DataTable({
  rows,
  columns,
  totalRows,
}: {
  rows: QueryRow[];
  columns: ColumnInfo[];
  totalRows: number | null;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 38,
    overscan: 8,
  });

  if (columns.length === 0) {
    return <div className="empty-inline">No columns to preview.</div>;
  }

  return (
    <div
      className="data-grid"
      ref={scrollRef}
      role="table"
      aria-label={
        totalRows == null
          ? `Data preview. Total rows not scanned, ${columns.length} columns.`
          : `Data preview. ${totalRows.toLocaleString()} total rows, ${columns.length} columns.`
      }
      aria-rowcount={totalRows == null ? undefined : Math.min(totalRows, Number.MAX_SAFE_INTEGER)}
      aria-colcount={columns.length}
      tabIndex={0}
    >
      <div className="data-grid-header" role="row">
        {columns.map((column) => (
          <div role="columnheader" key={column.name} title={column.name}>
            {column.name}
          </div>
        ))}
      </div>
      <div className="data-grid-body" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const row = rows[virtualRow.index];
          if (!row) {
            return null;
          }
          return (
            <div
              className="data-grid-row"
              role="row"
              aria-rowindex={virtualRow.index + 2}
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              style={{ transform: `translateY(${virtualRow.start}px)` }}
            >
              {columns.map((column) => (
                <div role="cell" key={column.name} title={displayValue(row[column.name])}>
                  {displayValue(row[column.name])}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
