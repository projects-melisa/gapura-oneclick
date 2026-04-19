'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  total: number;
};

type DetailGroup = {
  remarkCase: string;
  rows: DetailRow[];
};

const EXCLUDED_SERVICE_TYPES = ['joumpa service', 'general operational service'];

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

function normalizeLower(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isIncludedServiceType(report: Report) {
  return !EXCLUDED_SERVICE_TYPES.includes(normalizeLower(report.service_business_type));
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
        total: 0,
      };
    }

    rowBuckets[key].total += 1;
  });

  return Object.values(rowBuckets).sort((a, b) => {
    if (a.remarkCase !== b.remarkCase) return a.remarkCase.localeCompare(b.remarkCase);
    return b.total - a.total || a.branch.localeCompare(b.branch);
  });
}

function groupDetailsByRemarkCase(rows: DetailRow[]): DetailGroup[] {
  const groups: DetailGroup[] = [];
  rows.forEach((row) => {
    const current = groups[groups.length - 1];
    if (current && current.remarkCase === row.remarkCase) {
      current.rows.push(row);
      return;
    }
    groups.push({ remarkCase: row.remarkCase, rows: [row] });
  });
  return groups;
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

function DetailGseTable({
  groups,
  onRowClick,
}: {
  groups: DetailGroup[];
  onRowClick?: (row: DetailRow) => void;
}) {
  const [page, setPage] = useState(0);
  const itemsPerPage = 10;
  const allRows = groups.flatMap((g) => g.rows);
  const totalPages = Math.max(1, Math.ceil(allRows.length / itemsPerPage));
  const safePage = Math.min(page, totalPages - 1);
  const startIndex = safePage * itemsPerPage;
  const pagedRows = allRows.slice(startIndex, startIndex + itemsPerPage);
  const start = allRows.length === 0 ? 0 : startIndex + 1;
  const end = allRows.length === 0 ? 0 : startIndex + pagedRows.length;
  const maxValue = Math.max(1, ...allRows.map((r) => r.total));

  return (
    <SummarySectionCard
      title="Detail GSE Report Identification of Root"
      badge="GSE Performance"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-[12px] text-[var(--text-primary)]">
          <thead>
            <tr className="border-b border-[oklch(0.9_0.01_90_/_0.7)]">
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Remarks Case
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Branch
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Airlines
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Category
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                GSE Available &amp; Requirement
              </th>
              <th className="px-2 py-1.5 text-left text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                Identification of Root
              </th>
              <th className="w-[160px] px-2 py-1.5 text-right text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                See Details
              </th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-10 text-center text-xs text-[var(--text-muted)]"
                >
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
                    <td className="px-2 py-2 font-semibold text-[var(--text-secondary)]">
                      {row.remarkCase}
                    </td>
                    <td className="px-2 py-2">{row.branch}</td>
                    <td className="px-2 py-2">{row.airline}</td>
                    <td className="px-2 py-2">{row.category}</td>
                    <td className="px-2 py-2">{row.requirement}</td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        className="w-full text-left text-[12px] font-semibold transition hover:text-[var(--brand-emerald-700)]"
                        onClick={() => onRowClick?.(row)}
                      >
                        {row.root}
                      </button>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-2.5 w-[100px] overflow-hidden rounded-full bg-[oklch(0.95_0.01_90_/_0.6)]">
                          <div
                            className="h-full rounded-full bg-[var(--brand-emerald-500)]"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                        <span className="w-5 text-right text-[11px] font-bold tabular-nums">
                          {row.total}
                        </span>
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
        total={allRows.length}
        onPrev={() => setPage((current) => Math.max(0, current - 1))}
        onNext={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
      />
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
      aggregateMetricRows(motorizedReports, (report) => report.identification_of_root || report.root_caused),
    [motorizedReports]
  );

  const nonMotorizedRootRows = useMemo(
    () =>
      aggregateMetricRows(nonMotorizedReports, (report) => report.identification_of_root || report.root_caused),
    [nonMotorizedReports]
  );

  const detailRows = useMemo(() => aggregateDetailRows(gseReports), [gseReports]);
  const detailGroups = useMemo(() => groupDetailsByRemarkCase(detailRows), [detailRows]);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 xl:grid-cols-3">
        <SummarySectionCard title="Monthly Report" badge="GSE Performance">
          <div className="h-[255px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyRows}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 12, bottom: 4 }}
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
                  onClick={(value: unknown) => {
                    const row = value as MonthMetricRow | undefined;
                    if (!row?.monthKey) return;
                    const filtered = gseReports.filter(
                      (report) => getMonthInfo(report)?.monthKey === row.monthKey
                    );
                    openDrilldown(filtered, `Monthly Report: ${row.displayLabel}`);
                  }}
                />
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
                      stroke="oklch(1 0 0 / 0.8)"
                      strokeWidth={2}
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
        groups={detailGroups}
        onRowClick={(row) => {
          const filtered = gseReports.filter((report) => {
            const remarkCase = normalizeText(report.remarks_case || '', '').trim();
            const branch = normalizeText(report.stations?.code || report.branch || 'Unknown').toUpperCase();
            const airline = normalizeText(report.airlines || report.airline || 'Unknown');
            const category = normalizeText(report.accident_incident || report.category || '-');
            const requirement = normalizeText(getGseRequirement(report), '-');
            const root = normalizeText(report.identification_of_root || report.root_caused || '-', '-');

            return (
              remarkCase === row.remarkCase &&
              branch === row.branch &&
              airline === row.airline &&
              category === row.category &&
              requirement === row.requirement &&
              root === row.root
            );
          });

          openDrilldown(filtered, `${row.remarkCase} - ${row.root}`);
        }}
      />

      {DrilldownRenderer()}
    </div>
  );
}
