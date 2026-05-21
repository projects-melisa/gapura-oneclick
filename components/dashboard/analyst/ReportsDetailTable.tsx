'use client';

import { useState, useMemo, useCallback, memo } from 'react';
import {
  FileText, MapPin, Plane,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  ArrowUp, ArrowDown,
  Loader2, CalendarDays, UserRound, Building2, GitBranch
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

function cleanDisplayValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value).trim();
  if (!text || text === '#N/A' || text === '-' || text.toLowerCase() === 'null') return '';
  return text;
}

function resolveCaseClassification(report: Report): string {
  return cleanDisplayValue((report as Record<string, unknown>).case_classification)
    || cleanDisplayValue((report as Record<string, unknown>)['Case Classification'])
    || cleanDisplayValue(report.category)
    || cleanDisplayValue(report.main_category)
    || 'Unclassified';
}

function resolveSeverityLevel(report: Report): string {
  return cleanDisplayValue((report as Record<string, unknown>).severity_level)
    || cleanDisplayValue((report as Record<string, unknown>)['Severity Level'])
    || cleanDisplayValue((report as Record<string, unknown>)['Severity_Level'])
    || resolveSeverity(report)
    || 'LOW';
}

function getStatusTone(status: ReportStatus) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.OPEN;
  if (status === 'OPEN') {
    return { bg: 'oklch(0.62 0.22 25 / 0.12)', text: 'oklch(0.55 0.22 25)', accent: 'oklch(0.55 0.22 25)' };
  }
  if (status === 'CLOSED') {
    return { bg: 'oklch(0.58 0.18 145 / 0.12)', text: 'oklch(0.45 0.16 145)', accent: 'oklch(0.45 0.16 145)' };
  }
  return { bg: cfg.bgColor, text: cfg.color, accent: cfg.color };
}

const StatusCell = memo(function StatusCell({ status }: { status: ReportStatus }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.OPEN;
  const Icon = cfg.icon;
  const tone = getStatusTone(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide whitespace-nowrap"
      style={{ backgroundColor: tone.bg, color: tone.text }}
    >
      <Icon size={10} strokeWidth={2.5} />
      {cfg.label}
    </span>
  );
});

const ClassificationSeverityCell = memo(function ClassificationSeverityCell({ report }: { report: Report }) {
  const classification = resolveCaseClassification(report);
  const level = resolveSeverityLevel(report);
  const config = getSeverityConfig(level);
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70 xl:bg-transparent xl:px-0 xl:py-0 xl:ring-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className="whitespace-normal break-words text-[10px] font-black uppercase leading-snug tracking-wide text-slate-800" title={classification}>
          {classification}
        </span>
        <span className="text-[10px] font-black text-slate-400">-</span>
        <span
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-black tracking-wide whitespace-nowrap"
          style={{ backgroundColor: config.bg, color: config.color }}
        >
          {level}
        </span>
      </div>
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

  const sortOptions: Array<{ field: SortField; label: string }> = [
    { field: 'created_at', label: 'Tanggal' },
    { field: 'severity', label: 'Severity' },
    { field: 'status', label: 'Status' },
    { field: 'station', label: 'Bandara' },
    { field: 'report', label: 'Laporan' },
  ];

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
    <div className="overflow-hidden rounded-2xl border border-[var(--surface-4)] bg-[var(--surface-1)]">
      <div className="flex flex-col gap-3 border-b border-[var(--surface-4)] bg-[var(--surface-0)] px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Urutkan
          </span>
          <div className="flex flex-wrap gap-1.5">
            {sortOptions.map((option) => {
              const active = sortField === option.field;
              return (
                <button
                  key={option.field}
                  type="button"
                  onClick={() => handleSort(option.field)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[10px] font-bold uppercase tracking-wide transition',
                    active
                      ? 'border-[var(--brand-emerald-200,#a7f3d0)] bg-[var(--brand-emerald-50,#ecfdf5)] text-[var(--brand-emerald-700,#047857)]'
                      : 'border-[var(--surface-3)] bg-[var(--surface-1)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  )}
                >
                  {option.label}
                  {active && (sortDir === 'asc'
                    ? <ArrowUp size={10} strokeWidth={2.5} />
                    : <ArrowDown size={10} strokeWidth={2.5} />)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-h-[calc(100vh-320px)] min-h-[300px] space-y-2 overflow-y-auto p-3">
        {pageItems.map((report, idx) => {
          const station = cleanDisplayValue(report.stations?.code)
            || cleanDisplayValue(report.branch)
            || cleanDisplayValue(report.reporting_branch)
            || '-';
          const reporter = cleanDisplayValue(report.users?.full_name) || cleanDisplayValue(report.reporter_name) || '-';
          const title = report.report || report.title || '(Tanpa Judul)';
          const createdAt = new Date(report.created_at);
          const sourceTag = report.primary_tag === 'CGO' ? 'CGO' : 'L&A';
          const flightNumber = cleanDisplayValue(report.flight_number);
          const route = cleanDisplayValue(report.route);
          const statusTone = getStatusTone(report.status as ReportStatus);

          return (
            <button
              key={report.id}
              type="button"
              onClick={() => onReportClick(report)}
              className="group grid w-full grid-cols-[44px_minmax(0,1fr)] gap-3 rounded-xl border border-[var(--surface-3)] bg-white px-3.5 py-3 text-left shadow-[0_1px_0_rgba(15,23,42,0.03)] transition duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-[0_12px_28px_-22px_rgba(15,23,42,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 sm:grid-cols-[52px_minmax(0,1fr)]"
              style={{ borderLeft: `4px solid ${statusTone.accent}` }}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f8f2df] text-[12px] font-black tabular-nums text-slate-900 ring-1 ring-black/[0.03] sm:h-12 sm:w-12">
                {page * pageSize + idx + 1}
              </div>

              <div className="min-w-0">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn(
                      'rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wide',
                      sourceTag === 'CGO'
                        ? 'bg-[var(--brand-emerald-50,#ecfdf5)] text-[var(--brand-emerald-700,#047857)]'
                        : 'bg-[var(--brand-blue-50,#eff6ff)] text-[var(--brand-blue-700,#1d4ed8)]'
                    )}>
                      {sourceTag}
                    </span>
                    {flightNumber && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-blue-500">
                        <Plane size={10} strokeWidth={2.5} />
                        {flightNumber}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-[14px] font-black leading-tight text-slate-950 sm:line-clamp-1" title={title}>
                    {title}
                  </p>
                  {route ? (
                    <p className="flex items-center gap-1.5 text-[11px] font-black text-slate-700">
                      <GitBranch size={11} className="shrink-0 text-slate-700" />
                      <span className="min-w-0 break-words">{route}</span>
                    </p>
                  ) : cleanDisplayValue(report.location) && cleanDisplayValue(report.location) !== station && (
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <MapPin size={10} className="shrink-0 text-[var(--brand-emerald-500)]" />
                      <span className="min-w-0 break-words">{cleanDisplayValue(report.location)}</span>
                    </p>
                  )}
                </div>

                <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[minmax(76px,0.75fr)_minmax(128px,1fr)] xl:grid-cols-[88px_148px_minmax(280px,1fr)_104px_132px] xl:items-center">
                  <div className="flex min-w-0 items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5 text-[12px] text-black ring-1 ring-slate-100 xl:bg-transparent xl:px-0 xl:py-0 xl:ring-0">
                    <Building2 size={14} className="shrink-0 text-black" />
                    <span className="truncate font-black tabular-nums">{station}</span>
                  </div>

                  <div className="flex min-w-0 items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5 text-[12px] text-slate-700 ring-1 ring-slate-100 xl:bg-transparent xl:px-0 xl:py-0 xl:ring-0">
                    <UserRound size={14} className="shrink-0 text-slate-600" />
                    <span className="truncate font-semibold" title={reporter}>{reporter}</span>
                  </div>

                  <div className="min-w-0 sm:col-span-2 xl:col-span-1">
                    <ClassificationSeverityCell report={report} />
                  </div>

                  <div className="flex items-center xl:justify-end">
                    <StatusCell status={report.status as ReportStatus} />
                  </div>

                  <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600 xl:justify-end xl:text-right">
                    <CalendarDays size={13} className="shrink-0" />
                    <span className="tabular-nums">
                      {createdAt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' })}
                    </span>
                    <span className="hidden tabular-nums text-[10px] font-semibold text-slate-500 sm:inline">
                      {createdAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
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
