'use client';

import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ExternalLink } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Report } from '@/types';
import { normalizeText } from './summary/summary-utils';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { SummarySectionCard } from './summary/SummarySectionCard';
import { renderPieLabel, PIE_LABEL_LINE_PROPS } from './shared/chart-ui';

interface GsePerformanceTabProps {
  reports: Report[];
}

type MetricRow = {
  id: string;
  label: string;
  total: number;
};

type MonthMetricRow = MetricRow & {
  monthKey: string;
  timestamp: number;
  displayLabel: string;
};

type DetailRow = {
  id: string;
  remarkCase: string;
  branch: string;
  airline: string;
  category: string;
  requirement: string;
  root: string;
  detailRoot: string;
  action: string;
  preventive: string;
  status: string;
  evidenceLinks: string[];
  rawReports: Report[];
};

function isIncludedServiceType(report: Report) {
  return normalizeLower(report.service_business_type) === 'gse service performance';
}

const EXCLUDED_REMARKS_CASES_MOTORIZE = [
  'safety & security',
  'passenger issue',
  'lack of service',
  'lack of procedure',
  'lack of gse non-motorized',
  'compliment best of process',
  'compliment best of service',
  'joumpa lack of procedure',
  'joumpa lack of service',
  'kontraproduktif procedure',
];

const EXCLUDED_REMARKS_CASES_NON_MOTORIZE = [
  'safety & security',
  'passenger issue',
  'lack of service',
  'lack of procedure',
  'lack of gse motorized',
  'compliment best of process',
  'compliment best of service',
  'joumpa lack of procedure',
  'joumpa lack of service',
  'kontraproduktif procedure',
];

const PIE_COLORS = ['#ff9800', '#1488b5', '#e53935', '#43a047', '#8e24aa', '#00897b'];

const EXCLUDED_ROOT_LABELS = new Set(['unknown', '#n/a', '-']);

function normalizeLower(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isExcludedRoot(value: unknown) {
  const normalized = normalizeLower(value);
  return !normalized || EXCLUDED_ROOT_LABELS.has(normalized);
}

function getGseRequirement(report: Report) {
  return normalizeText(
    report.gse_available_requirement || report.gse_requirement || report.gse_name || '',
    ''
  ).trim();
}

function getMonthInfo(report: Report) {
  const raw = report.date_of_event || report.event_date || report.incident_date || report.created_at;
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  const utc = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), 1));
  const monthKey = `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}`;
  const monthName = utc.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const displayLabel = `${monthName} ${utc.getUTCFullYear()}`;

  return {
    monthKey,
    displayLabel,
    timestamp: utc.getTime(),
  };
}

function aggregateMetricRows(
  reports: Report[],
  selector: (report: Report) => string | null | undefined
): MetricRow[] {
  const buckets: Record<string, number> = {};

  reports.forEach((report) => {
    const label = normalizeText(selector(report) || '', '').trim();
    if (!label) return;
    buckets[label] = (buckets[label] || 0) + 1;
  });

  return Object.entries(buckets)
    .map(([label, total]) => ({ id: label, label, total }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

function aggregateDetailRows(reports: Report[]): DetailRow[] {
  const rowBuckets: Record<string, DetailRow> = {};

  reports.forEach((report) => {
    const remarkCase = normalizeText(report.remarks_case || '', '').trim();
    const branch = normalizeText(report.stations?.code || report.branch || 'Unknown').toUpperCase();
    const airline = normalizeText(report.airlines || report.airline || 'Unknown');
    const category = normalizeText(report.accident_incident || report.category || '-');
    const requirement = normalizeText(getGseRequirement(report), '-');
    const root = normalizeText(report.identification_of_root || report.root_caused || '-', '-');

    if (!remarkCase || requirement === '-' || root === '-') return;

    const key = [remarkCase, branch, airline, category, requirement, root].join('::');
    if (!rowBuckets[key]) {
      rowBuckets[key] = {
        id: key,
        remarkCase,
        branch,
        airline,
        category,
        requirement,
        root,
        detailRoot: normalizeText(report.root_caused || report.detail_root || '-', '-'),
        action: normalizeText(report.action_taken || '-', '-'),
        preventive: normalizeText(report.preventive_action || '-', '-'),
        status: normalizeText(report.status || '-', '-'),
        evidenceLinks: [] as string[],
        rawReports: [],
      };
    }

    rowBuckets[key].rawReports.push(report);

    const evidenceUrls = report.evidence_urls || report.evidence_url;
    if (Array.isArray(evidenceUrls)) {
      evidenceUrls.forEach((url: unknown) => {
        if (typeof url === 'string' && url.trim()) {
          rowBuckets[key].evidenceLinks.push(url.trim());
        }
      });
    } else if (typeof evidenceUrls === 'string' && evidenceUrls.trim()) {
      rowBuckets[key].evidenceLinks.push(evidenceUrls.trim());
    }
  });

  return Object.values(rowBuckets).sort((a, b) => {
    if (a.remarkCase !== b.remarkCase) return a.remarkCase.localeCompare(b.remarkCase);
    return b.rawReports.length - a.rawReports.length || a.branch.localeCompare(b.branch);
  });
}

function Pager({
  page,
  totalPages,
  start,
  end,
  total,
  onPrev,
  onNext,
}: {
  page: number;
  totalPages: number;
  start: number;
  end: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-[oklch(0.9_0.01_90_/_0.7)] bg-[oklch(0.995_0.006_90_/_0.5)] px-3 py-2 text-xs text-[var(--text-muted)]">
      <span className="tabular-nums">
        {start} - {end} / {total}
      </span>
      <button
        type="button"
        className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-[oklch(0.95_0.01_90_/_0.6)] disabled:cursor-not-allowed disabled:opacity-40"
        disabled={page === 0}
        onClick={onPrev}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-[oklch(0.95_0.01_90_/_0.6)] disabled:cursor-not-allowed disabled:opacity-40"
        disabled={page >= totalPages - 1}
        onClick={onNext}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function MetricTable({
  title,
  firstColumnLabel,
  rows,
  itemsPerPage,
  onRowClick,
}: {
  title: string;
  firstColumnLabel: string;
  rows: MetricRow[];
  itemsPerPage: number;
  onRowClick?: (label: string) => void;
}) {
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(rows.length / itemsPerPage));
  const safePage = Math.min(page, totalPages - 1);
  const startIndex = safePage * itemsPerPage;
  const pagedRows = rows.slice(startIndex, startIndex + itemsPerPage);
  const maxValue = Math.max(1, ...rows.map((row) => row.total));
  const start = rows.length === 0 ? 0 : startIndex + 1;
  const end = rows.length === 0 ? 0 : startIndex + pagedRows.length;

  return (
    <SummarySectionCard title={title} badge="GSE Performance">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[450px] text-[12px] text-[var(--text-primary)]">
          <thead>
            <tr className="border-b border-[oklch(0.9_0.01_90_/_0.7)]">
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                {firstColumnLabel}
              </th>
              <th className="w-[180px] px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={2} className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
                  No data available
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => {
                const width = Math.max(8, Math.round((row.total / maxValue) * 100));
                return (
                  <tr
                    key={row.id}
                    className="border-b border-[oklch(0.9_0.01_90_/_0.5)] transition hover:bg-[oklch(0.97_0.01_145_/_0.4)]"
                  >
                    <td className="px-2 py-1.5 align-middle">
                      <button
                        type="button"
                        className="w-full text-left text-[12px] font-semibold transition hover:text-[var(--brand-emerald-700)]"
                        onClick={() => onRowClick?.(row.label)}
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="w-5 text-right text-[11px] font-bold tabular-nums">
                          {row.total}
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[oklch(0.95_0.01_90_/_0.6)]">
                          <div
                            className="h-full rounded-full bg-[var(--brand-emerald-500)]"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager
        page={safePage}
        totalPages={totalPages}
        start={start}
        end={end}
        total={rows.length}
        onPrev={() => setPage((current) => Math.max(0, current - 1))}
        onNext={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
      />
    </SummarySectionCard>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
        {label}
      </p>
      <p className="text-sm leading-7 text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

function DetailGseTable({
  rows,
  onOpenDetail,
}: {
  rows: DetailRow[];
  onOpenDetail: (reports: Report[], context: string) => void;
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const startIdx = rows.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endIdx = Math.min(rows.length, safePage * PAGE_SIZE + pageRows.length);

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  const groups = useMemo(() => {
    const result: { remarkCase: string; rows: DetailRow[] }[] = [];
    pageRows.forEach((row) => {
      const current = result[result.length - 1];
      if (current && current.remarkCase === row.remarkCase) {
        current.rows.push(row);
        return;
      }
      result.push({ remarkCase: row.remarkCase, rows: [row] });
    });
    return result;
  }, [pageRows]);

  return (
    <SummarySectionCard
      title="Detail GSE Report Identification of Root"
      badge="GSE Performance"
    >
      <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
        <div className="overflow-auto">
          <table className="min-w-full border-separate border-spacing-0 text-[11px]">
            <thead className="sticky top-0 z-20 bg-white">
              <tr>
                {[
                  'Remarks Case',
                  'Branch',
                  'Airlines',
                  'Category',
                  'GSE Available & Requirement',
                  'Identification of Root',
                  'See Details',
                ].map((label, index) => (
                  <th
                    key={label}
                    className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${
                      index === 6 ? 'text-right' : ''
                    }`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada data
                  </td>
                </tr>
              ) : (
                groups.map((group) =>
                  group.rows.map((row, index) => {
                    const isExpanded = Boolean(expandedIds[row.id]);
                    const isGroupLast = index === group.rows.length - 1 && !isExpanded;
                    const borderColor = !isGroupLast
                      ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]'
                      : '';

                    return (
                      <Fragment key={row.id}>
                        <tr className="hover:bg-[var(--surface-2)]/60">
                          {index === 0 ? (
                            <td
                              rowSpan={group.rows.length}
                              className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-2 py-2 align-top font-bold text-[var(--text-primary)]"
                            >
                              {group.remarkCase}
                            </td>
                          ) : null}
                          <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${borderColor}`}>
                            {row.branch}
                          </td>
                          <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${borderColor}`}>
                            {row.airline}
                          </td>
                          <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${borderColor}`}>
                            {row.category}
                          </td>
                          <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${borderColor}`}>
                            {row.requirement}
                          </td>
                          <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${borderColor}`}>
                            {row.root}
                          </td>
                          <td className={`px-2 py-2 text-right align-top ${borderColor}`}>
                            <button
                              type="button"
                              onClick={() => toggleRow(row.id)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition-all ${
                                isExpanded
                                  ? 'border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)]'
                                  : 'border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] text-white'
                              }`}
                            >
                              {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              {isExpanded ? 'Hide' : 'See Details'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded ? (
                          <tr className="bg-[var(--surface-0)]/80">
                            <td colSpan={7} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                              <div className="grid gap-4 lg:grid-cols-2">
                                <DetailBlock label="Detail Root Caused" value={row.detailRoot} />
                                <DetailBlock label="Action Taken" value={row.action} />
                                <DetailBlock label="Preventive Action" value={row.preventive} />
                                <DetailBlock label="Status" value={row.status} />
                                <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
                                  <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
                                    Evidence Links
                                  </p>
                                  <div className="space-y-2">
                                    {row.evidenceLinks.length === 0 ? (
                                      <p className="text-sm text-[var(--text-muted)]">No evidence link.</p>
                                    ) : (
                                      row.evidenceLinks.map((link, linkIndex) => (
                                        <a
                                          key={`${row.id}-evidence-${linkIndex}`}
                                          href={link}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline"
                                        >
                                          {link}
                                        </a>
                                      ))
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center justify-between rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 px-4 py-3">
                                  <div>
                                    <p className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
                                      Total Reports
                                    </p>
                                    <p className="text-lg font-black text-[var(--text-primary)]">
                                      {row.rawReports.length}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div className="mt-4 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenDetail(row.rawReports, `${row.remarkCase}: ${row.root}`)
                                  }
                                  className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] px-3 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-white"
                                >
                                  <ExternalLink size={12} />
                                  Open Detail
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })
                )
              )}
            </tbody>
          </table>
        </div>
        {rows.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <span>
              {startIdx}-{endIdx} of {rows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={safePage === 0}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)] disabled:opacity-35"
              >
                <ChevronLeft size={12} />
              </button>
              <span className="min-w-[4rem] text-center">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                disabled={safePage >= totalPages - 1}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)] disabled:opacity-35"
              >
                <ChevronRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    </SummarySectionCard>
  );
}

export function GsePerformanceTab({ reports }: GsePerformanceTabProps) {
  const deferredReports = useDeferredValue(reports);
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  const gseReports = useMemo(
    () => deferredReports.filter((report) => isIncludedServiceType(report)),
    [deferredReports]
  );

  const monthlyRows = useMemo<MonthMetricRow[]>(() => {
    const buckets: Record<string, MonthMetricRow> = {};

    gseReports.forEach((report) => {
      const month = getMonthInfo(report);
      if (!month) return;

      if (!buckets[month.monthKey]) {
        buckets[month.monthKey] = {
          id: month.monthKey,
          monthKey: month.monthKey,
          label: month.displayLabel,
          displayLabel: month.displayLabel,
          total: 0,
          timestamp: month.timestamp,
        };
      }

      buckets[month.monthKey].total += 1;
    });

    return Object.values(buckets).sort((a, b) => b.timestamp - a.timestamp);
  }, [gseReports]);

  const pieReports = useMemo(
    () =>
      gseReports.filter((report) => {
        const req = getGseRequirement(report).toLowerCase();
        return req !== 'non gse report' && req !== '';
      }),
    [gseReports]
  );

  const reportCategoryRows = useMemo(
    () => aggregateMetricRows(pieReports, (report) => report.remarks_case),
    [pieReports]
  );

  const rootClassificationRows = useMemo(
    () => aggregateMetricRows(gseReports, (report) => report.case_classification),
    [gseReports]
  );

  const motorizeExcludedRemarksSet = useMemo(
    () => new Set(EXCLUDED_REMARKS_CASES_MOTORIZE),
    []
  );

  const nonMotorizeExcludedRemarksSet = useMemo(
    () => new Set(EXCLUDED_REMARKS_CASES_NON_MOTORIZE),
    []
  );

  const motorizedReports = useMemo(
    () =>
      gseReports.filter((report) => {
        const remarks = normalizeLower(report.remarks_case);
        return !motorizeExcludedRemarksSet.has(remarks);
      }),
    [gseReports, motorizeExcludedRemarksSet]
  );

  const nonMotorizedReports = useMemo(
    () =>
      gseReports.filter((report) => {
        const remarks = normalizeLower(report.remarks_case);
        return !nonMotorizeExcludedRemarksSet.has(remarks);
      }),
    [gseReports, nonMotorizeExcludedRemarksSet]
  );

  const motorizedRootRows = useMemo(
    () =>
      aggregateMetricRows(
        motorizedReports.filter((r) => !isExcludedRoot(r.identification_of_root || r.root_caused)),
        (report) => report.identification_of_root || report.root_caused
      ),
    [motorizedReports]
  );

  const nonMotorizedRootRows = useMemo(
    () =>
      aggregateMetricRows(
        nonMotorizedReports.filter((r) => !isExcludedRoot(r.identification_of_root || r.root_caused)),
        (report) => report.identification_of_root || report.root_caused
      ),
    [nonMotorizedReports]
  );

  const detailRows = useMemo(() => aggregateDetailRows(gseReports), [gseReports]);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 xl:grid-cols-3">
        <SummarySectionCard title="Monthly Report" badge="GSE Performance">
          <div className="h-[255px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyRows}
                layout="vertical"
                margin={{ top: 4, right: 40, left: 12, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="oklch(0.9 0.01 90 / 0.7)"
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                  axisLine={{ stroke: 'oklch(0.9 0.01 90 / 0.5)' }}
                />
                <YAxis
                  type="category"
                  dataKey="displayLabel"
                  width={90}
                  tick={{ fontSize: 10, fontWeight: 700, fill: 'var(--text-primary)' }}
                  axisLine={{ stroke: 'oklch(0.9 0.01 90 / 0.5)' }}
                />
                <Tooltip
                  contentStyle={{
                    background: 'oklch(1 0 0 / 0.9)',
                    border: '1px solid oklch(0.9 0.01 90 / 0.7)',
                    borderRadius: '12px',
                    fontSize: '11px',
                    backdropFilter: 'blur(12px)',
                  }}
                />
                <Bar
                  dataKey="total"
                  fill="oklch(0.65 0.18 160)"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={32}
                  className="cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={(value: unknown) => {
                    const row = value as MonthMetricRow | undefined;
                    if (!row?.monthKey) return;
                    const filtered = gseReports.filter(
                      (report) => getMonthInfo(report)?.monthKey === row.monthKey
                    );
                    openDrilldown(filtered, `Monthly Report: ${row.displayLabel}`);
                  }}
                >
                  <LabelList dataKey="total" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SummarySectionCard>

        <SummarySectionCard title="Report Category" badge="GSE Performance">
          <div className="h-[255px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={reportCategoryRows}
                  dataKey="total"
                  nameKey="label"
                  outerRadius={75}
                  innerRadius={40}
                  strokeWidth={0}
                  paddingAngle={2}
                  label={renderPieLabel}
                  labelLine={PIE_LABEL_LINE_PROPS}
                  className="cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={(value: unknown) => {
                    const row = (value as { payload?: MetricRow } | undefined)?.payload;
                    if (!row?.label) return;
                    const filtered = pieReports.filter(
                      (report) => normalizeText(report.remarks_case) === row.label
                    );
                    openDrilldown(filtered, `Report Category: ${row.label}`);
                  }}
                >
                  {reportCategoryRows.map((row, index) => (
                    <Cell
                      key={row.id}
                      fill={PIE_COLORS[index % PIE_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: 'oklch(1 0 0 / 0.9)',
                    border: '1px solid oklch(0.9 0.01 90 / 0.7)',
                    borderRadius: '12px',
                    fontSize: '11px',
                    backdropFilter: 'blur(12px)',
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  align="center"
                  iconType="circle"
                  iconSize={8}
                  formatter={(value) => (
                    <span className="text-[10px] font-bold text-[var(--text-primary)]">
                      {String(value)}
                    </span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SummarySectionCard>

        <MetricTable
          title="Report GSE Root Cause Classification"
          firstColumnLabel="Case Classification"
          rows={rootClassificationRows}
          itemsPerPage={5}
          onRowClick={(label) => {
            const filtered = gseReports.filter(
              (report) => normalizeText(report.case_classification) === label
            );
            openDrilldown(filtered, `Root Cause Classification: ${label}`);
          }}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <MetricTable
          title="GSE MOTORIZE - GSE Root Cause Report"
          firstColumnLabel="Identification of Root"
          rows={motorizedRootRows}
          itemsPerPage={5}
          onRowClick={(label) => {
            const filtered = motorizedReports.filter(
              (report) => normalizeText(report.identification_of_root || report.root_caused) === label
            );
            openDrilldown(filtered, `Motorized Root Cause: ${label}`);
          }}
        />

        <MetricTable
          title="GSE NON-MOTORIZE - GSE Root Cause Report"
          firstColumnLabel="Identification of Root"
          rows={nonMotorizedRootRows}
          itemsPerPage={5}
          onRowClick={(label) => {
            const filtered = nonMotorizedReports.filter(
              (report) => normalizeText(report.identification_of_root || report.root_caused) === label
            );
            openDrilldown(filtered, `Non-Motorized Root Cause: ${label}`);
          }}
        />
      </div>

      <DetailGseTable
        rows={detailRows}
        onOpenDetail={(reports, context) => openDrilldown(reports, context)}
      />

      {DrilldownRenderer()}
    </div>
  );
}
