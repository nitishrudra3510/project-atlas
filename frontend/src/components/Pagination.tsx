import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Pagination as PaginationInfo } from "../api/types";

/** First, last and the pages around the current one; null marks a gap. */
export function pageList(page: number, total: number): (number | null)[] {
  const pages = [...new Set([1, page - 1, page, page + 1, total])].filter((value) => value >= 1 && value <= total).sort((a, b) => a - b);
  return pages.flatMap((value, index) => {
    const gap = index > 0 ? value - pages[index - 1]! : 1;
    return gap === 2 ? [value - 1, value] : gap > 2 ? [null, value] : [value];
  });
}

export function Pagination({ info, onPage }: { info: PaginationInfo; onPage: (page: number) => void }) {
  if (info.total_pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pages">
      <button type="button" className="button button-secondary" disabled={info.page <= 1} onClick={() => onPage(info.page - 1)}>
        <ChevronLeft size={16} aria-hidden="true" /> Previous
      </button>
      <div className="page-numbers">
        {pageList(info.page, info.total_pages).map((page, index) =>
          page === null
            ? <span key={`gap-${index}`} aria-hidden="true">…</span>
            : (
              <button key={page} type="button" className="page-number" aria-label={`Page ${page}`} aria-current={page === info.page ? "page" : undefined} onClick={() => onPage(page)}>
                {page}
              </button>
            ))}
      </div>
      <button type="button" className="button button-secondary" disabled={info.page >= info.total_pages} onClick={() => onPage(info.page + 1)}>
        Next <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
