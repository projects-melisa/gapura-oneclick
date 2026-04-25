'use client';

import { useState, useMemo, useCallback, memo, useRef } from 'react';
import {
  FileText, MapPin, Plane,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  ArrowUpDown, ArrowUp, ArrowDown,
  Loader2
} from 'lucide-react';
import {
  STATUS_CONFIG,
  type ReportStatus,
  getSeverityConfig,
  normalizeSeverityLevel
} from '@/lib/constants/report-status';
import { Report } from '@/types';
import { cn } from '@/lib/utils';

type SortField = 'created_at' | 'status' | 'severity' | 'report' | 'location' | 'station';
type SortDir = 'asc' | 'desc';

interface Column<T> {
  key: string;
  header: string;
  width?: string;
  sortable?: boolean;
  render: (row: T, index: number) => React.ReactNode;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200];

function resolveSeverity(report: Report): string {
  const raw = (report as Record<string, unknown>)['severity_level']
    || (report as Record<string, unknown>)['Severity Level']
    || (report as Record<string, unknown>)['Severity_Level']
    || report.severity;
  return normalizeSeverityLevel(raw);
}

const severityOrder: Record<string, number> = {
  'TOP RISK': 0,
  'CRITICAL': 0,
  'HIGH RISK': 1,
  'HIGH': 1,
  'MEDIUM': 2,
  'LOW': 3,
};

const statusOrder: Record<string, number> = {
  'OPEN': 0,
  'ON PROGRESS': 1,
  'CLOSED': 2,
};

const StatusCell = memo(function StatusCell({ status }: { status: ReportStatus }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.OPEN;
  const Icon = cfg.icon;
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide whitespace-nowrap"
      style={{ backgroundColor: cfg.bgColor, color: cfg.color }}
    >
      <Icon size={10} strokeWidth={2.5} />
      {cfg.label}
    </span>
  );
});

const SeverityCell = memo(function SeverityCell({ report }: { report: Report }) {
  const level = resolveSeverity(report);
  const config = getSeverityConfig(level);
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold tracking-wide whitespace-nowrap"
      style={{ backgroundColor: config.bg, color: config.color }}
    >
      {level || 'LOW'}
    </span>
  );
});

const ReportCell = memo(function ReportCell({ report }: { report: Report }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <div className="flex items-center gap-1.5">
        {report.primary_tag === 'CGO' ? (
          <span className="text-[8px] font-extrabold px-1 py-px rounded bg-[var(--brand-emerald-50,#ecfdf5)] text-[var(--brand-emerald-700,#047857)] border border-[var(--brand-emerald-100,#d1fae5)] uppercase tracking-wider shrink-0">
            CGO
          </span>
        ) : (
          <span className="text-[8px] font-extrabold px-1 py-px rounded bg-[var(--brand-blue-50,#eff6ff)] text-[var(--brand-blue-700,#1d4ed8)] border border-[var(--brand-blue-200,#bfdbfe)] uppercase tracking-wider shrink-0">
            L&amp;A
          </span>
        )}
        {report.flight_number && report.flight_number !== '#N/A' && (
          <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-blue-500 shrink-0">
            <Plane size={8} strokeWidth={2.5} />
            {report.flight_number}
          </span>
        )}
      </div>
      <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate leading-tight" title={report.report || report.title || ''}>
        {report.report || report.title || '(Tanpa Judul)'}
      </p>
      {report.location && (
        <p className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] truncate leading-tight">
          <MapPin size={8} className="shrink-0 text-[var(--brand-emerald-500)]" />
          <span className="truncate">{report.location}</span>
        </p>
      )}
    </div>
  );
});

interface ReportsDetailTableProps {
  reports: Report[];
  onReportClick: (report: Report) => void;
  loading?: boolean;
  pageSize?: number;
  emptyTitle?: string;
  emptySubtitle?: string;
}

function SortIcon({ field, sortField, sortDir }: { field: string; sortField: string; sortDir: SortDir }) {
  if (field !== sortField) return <ArrowUpDown size={10} className="opacity-20" />;
  return sortDir === 'asc' ? <ArrowUp size={10} className="text-[var(--brand-emerald-600,#059669)]" /> : <ArrowDown size={10} className="text-[var(--brand-emerald-600,#059669)]" />;
}

export const ReportsDetailTable = memo(function ReportsDetailTable({
  reports,
  onReportClick,
  loading,
  pageSize: initialPageSize,
  emptyTitle = 'Tidak ada laporan ditemukan',
  emptySubtitle = 'Coba sesuaikan filter Anda untuk melihat hasil lain.',
}: ReportsDetailTableProps) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(initialPageSize ?? 50);
  const [sortField, setSortField] = useState<SortField>('created_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const tableRef = useRef<HTMLDivElement>(null);

  const handleSort = useCallback((field: SortField) => {
    setPage(0);
    setSortField(prev => {
      if (prev === field) {
        setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        return field;
      }
      setSortDir('asc');
      return field;
    });
  }, []);

  const sortedReports = useMemo(() => {
    const copy = [...reports];
    const dir = sortDir === 'asc' ? 1 : -1;

    copy.sort((a, b) => {
      switch (sortField) {
        case 'created_at':
          return dir * (new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        case 'status':
          return dir * ((statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));
        case 'severity': {
          const sa = severityOrder[resolveSeverity(a)] ?? 9;
          const sb = severityOrder[resolveSeverity(b)] ?? 9;
          return dir * (sa - sb);
        }
        case 'report':
          return dir * ((a.report || a.title || '').localeCompare(b.report || b.title || ''));
        case 'location':
          return dir * ((a.location || '').localeCompare(b.location || ''));
        case 'station':
          return dir * ((a.stations?.code || a.branch || '').localeCompare(b.stations?.code || b.branch || ''));
        default:
          return 0;
      }
    });
    return copy;
  }, [reports, sortField, sortDir]);

  const totalPages = Math.ceil(sortedReports.length / pageSize);
  const pageItems = useMemo(
    () => sortedReports.slice(page * pageSize, (page + 1) * pageSize),
    [sortedReports, page, pageSize]
  );
  const startIdx = page * pageSize + 1;
  const endIdx = Math.min((page + 1) * pageSize, sortedReports.length);

  const columns: Column<Report>[] = useMemo(() => [
    {
      key: 'index',
      header: '#',
      width: '40px',
      render: (_r, i) => (
        <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
          {page * pageSize + i + 1}
        </span>
      ),
    },
    {
      key: 'report',
      header: 'Laporan',
      width: '35%',
      sortable: true,
      render: (r) => <ReportCell report={r} />,
    },
    {
      key: 'station',
      header: 'Bandara',
      width: '90px',
      sortable: true,
      render: (r) => (
        <span className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
          {r.stations?.code && r.stations.code !== '#N/A'
            ? r.stations.code
            : r.branch && r.branch !== '#N/A'
              ? r.branch
              : '-'}
        </span>
      ),
    },
    {
      key: 'reporter',
      header: 'Pelapor',
      width: '120px',
      render: (r) => (
        <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate block max-w-[120px]" title={r.users?.full_name || r.reporter_name || ''}>
          {r.users?.full_name || r.reporter_name || '-'}
        </span>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      width: '95px',
      sortable: true,
      render: (r) => <SeverityCell report={r} />,
    },
    {
      key: 'status',
      header: 'Status',
      width: '120px',
      sortable: true,
      render: (r) => <StatusCell status={r.status as ReportStatus} />,
    },
    {
      key: 'date',
      header: 'Tanggal',
      width: '110px',
      sortable: true,
      render: (r) => (
        <div className="text-right">
          <p className="text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
            {new Date(r.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' })}
          </p>
          <p className="text-[9px] text-[var(--text-muted)] tabular-nums">
            {new Date(r.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      ),
    },
  ], [page, pageSize]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--surface-4)] bg-[var(--surface-1)] overflow-hidden">
        <div className="p-8 flex flex-col items-center justify-center gap-3">
          <Loader2 size={24} className="animate-spin text-[var(--brand-emerald-500,#10b981)]" />
          <p className="text-sm font-medium text-[var(--text-muted)]">Memuat laporan...</p>
        </div>
        <div className="border-t border-[var(--surface-3)]">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-3 border-b border-[var(--surface-3)] last:border-b-0">
              <div className="w-6 h-3 rounded bg-[var(--surface-2)] animate-pulse" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-3/4 rounded bg-[var(--surface-2)] animate-pulse" />
                <div className="h-2 w-1/2 rounded bg-[var(--surface-2)] animate-pulse" />
              </div>
              <div className="w-16 h-5 rounded-full bg-[var(--surface-2)] animate-pulse" />
              <div className="w-20 h-5 rounded-full bg-[var(--surface-2)] animate-pulse" />
              <div className="w-14 h-3 rounded bg-[var(--surface-2)] animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--surface-4)] bg-[var(--surface-1)] py-20 flex flex-col items-center justify-center gap-4">
        <div className="p-5 rounded-full bg-[var(--surface-2)]">
          <FileText size={32} className="text-[var(--text-muted)] opacity-30" />
        </div>
        <p className="text-base font-display font-bold text-[var(--text-secondary)]">{emptyTitle}</p>
        <p className="text-sm text-[var(--text-muted)]">{emptySubtitle}</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--surface-4)] bg-[var(--surface-1)] overflow-hidden">
      <div ref={tableRef} className="overflow-x-auto">
        <div className="max-h-[calc(100vh-320px)] min-h-[300px] overflow-y-auto">
          <table className="w-full text-xs" style={{ minWidth: '860px' }}>
            <thead className="sticky top-0 z-10 bg-[var(--surface-1)]">
              <tr className="border-b-2 border-[var(--surface-4)]">
                {columns.map(col => (
                  <th
                    key={col.key}
                    className={cn(
                      "py-3 px-3 font-bold text-[10px] uppercase tracking-wider text-[var(--text-muted)] whitespace-nowrap select-none",
                      col.sortable && "cursor-pointer hover:text-[var(--text-secondary)] transition-colors",
                      col.key === 'date' && "text-right",
                      col.key === 'index' && "text-center",
                    )}
                    style={{ width: col.width, minWidth: col.width }}
                    onClick={col.sortable ? () => handleSort(col.key as SortField) : undefined}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.header}
                      {col.sortable && <SortIcon field={col.key} sortField={sortField} sortDir={sortDir} />}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageItems.map((report, idx) => {
                const severity = resolveSeverity(report);
                const severityCfg = getSeverityConfig(severity);
                return (
                  <tr
                    key={report.id}
                    onClick={() => onReportClick(report)}
                    className={cn(
                      "group cursor-pointer transition-colors duration-100",
                      "border-b border-[var(--surface-3)]",
                      "hover:bg-[oklch(0.55_0.18_160_/_0.03)]",
                    )}
                    style={{ borderLeft: `3px solid ${severityCfg.color}` }}
                  >
                    {columns.map(col => (
                      <td
                        key={col.key}
                        className={cn(
                          "py-2.5 px-3 align-middle",
                          col.key === 'date' && "text-right",
                          col.key === 'index' && "text-center",
                        )}
                      >
                        {col.render(report, idx)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-[var(--surface-4)] bg-[var(--surface-0)]">
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-medium text-[var(--text-muted)]">
            {startIdx}&ndash;{endIdx} / {sortedReports.length} records
          </span>
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-[var(--text-muted)]">Per halaman:</span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}
              className="text-[10px] font-bold bg-[var(--surface-2)] border border-[var(--surface-3)] rounded px-1.5 py-0.5 outline-none"
            >
              {PAGE_SIZE_OPTIONS.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-25 transition-colors"
            disabled={page === 0}
            onClick={() => setPage(0)}
          >
            <ChevronsLeft size={14} className="text-[var(--text-muted)]" />
          </button>
          <button
            className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-25 transition-colors"
            disabled={page === 0}
            onClick={() => setPage(p => p - 1)}
          >
            <ChevronLeft size={14} className="text-[var(--text-muted)]" />
          </button>
          <span className="text-[10px] font-bold text-[var(--text-secondary)] tabular-nums px-2">
            {page + 1} / {totalPages}
          </span>
          <button
            className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-25 transition-colors"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(p => p + 1)}
          >
            <ChevronRight size={14} className="text-[var(--text-muted)]" />
          </button>
          <button
            className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] disabled:opacity-25 transition-colors"
            disabled={page >= totalPages - 1}
            onClick={() => setPage(totalPages - 1)}
          >
            <ChevronsRight size={14} className="text-[var(--text-muted)]" />
          </button>
        </div>
      </div>
    </div>
  );
});
