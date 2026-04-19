'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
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
const EXCLUDED_REQUIREMENTS = ['non gse report'];

const MOTORIZE_LABEL = 'Lack Of GSE Motorized';
const NON_MOTORIZE_LABEL = 'Lack Of GSE Non-Motorized';

const TOP_BAR_COLOR = '#7cbc7d';
const PIE_COLORS = ['#ff9800', '#1488b5'];
const TABLE_HEADER_BG = '#8bc98c';
const TABLE_BORDER = '#b7d9b7';
const TABLE_BAR = '#4caf50';
const TABLE_BAR_BG = '#e7f5e7';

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

function hasIncludedRequirement(report: Report) {
  const requirement = getGseRequirement(report);
  if (!requirement) return false;
  return !EXCLUDED_REQUIREMENTS.includes(requirement.toLowerCase());
}

function getReportType(report: Report) {
  const remarks = normalizeLower(report.remarks_case);
  if (remarks === 'lack of gse motorized') {
    return MOTORIZE_LABEL;
  }
  if (remarks === 'lack of gse non-motorized' || remarks === 'lack of gse non motorized') {
    return NON_MOTORIZE_LABEL;
  }
  return null;
}

function getMonthInfo(report: Report) {
  const raw = report.date_of_event || report.event_date || report.incident_date || report.created_at;
  if (!raw) return null;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  const utc = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), 1));
  const monthKey = `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}`;
  const label = utc.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });

  return {
    monthKey,
    label,
    timestamp: utc.getTime(),
  };
}

function aggregateMetricRows(reports: Report[], selector: (report: Report) => string | null | undefined): MetricRow[] {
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

function aggregateDetailGroups(reports: Report[]): DetailGroup[] {
  const rowBuckets: Record<string, DetailRow> = {};

  reports.forEach((report) => {
    const reportType = getReportType(report);
    if (!reportType) return;

    const branch = normalizeText(report.stations?.code || report.branch || 'Unknown').toUpperCase();
    const airline = normalizeText(report.airlines || report.airline || 'Unknown');
    const category = normalizeText(report.accident_incident || report.category || '-');
    const requirement = normalizeText(getGseRequirement(report), '-');
    const root = normalizeText(report.identification_of_root || report.root_caused || '-', '-');

    if (requirement === '-' || root === '-') {
      return;
    }

    const key = [reportType, branch, airline, category, requirement, root].join('::');
    if (!rowBuckets[key]) {
      rowBuckets[key] = {
        id: key,
        remarkCase: reportType,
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

  const rows = Object.values(rowBuckets).sort((a, b) => {
    if (a.remarkCase !== b.remarkCase) {
      if (a.remarkCase === MOTORIZE_LABEL) return -1;
      if (b.remarkCase === MOTORIZE_LABEL) return 1;
      return a.remarkCase.localeCompare(b.remarkCase);
    }
    return b.total - a.total || a.branch.localeCompare(b.branch) || a.airline.localeCompare(b.airline);
  });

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

function CardShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-sm border border-[#d3d3d3] bg-white shadow-sm">
      <div className="px-4 pt-3">
        <h3 className="text-[30px] font-bold leading-tight text-[#2a2a2a] md:text-xl">{title}</h3>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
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
    <div className="flex items-center justify-end gap-2 border-t border-[#e2e2e2] px-3 py-2 text-xs text-[#5f5f5f]">
      <span className="tabular-nums">
        {start} - {end} / {total}
      </span>
      <button
        type="button"
        className="rounded p-1 text-[#7a7a7a] transition hover:bg-[#efefef] disabled:cursor-not-allowed disabled:opacity-40"
        disabled={page === 0}
        onClick={onPrev}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="rounded p-1 text-[#7a7a7a] transition hover:bg-[#efefef] disabled:cursor-not-allowed disabled:opacity-40"
        disabled={page >= totalPages - 1}
        onClick={onNext}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function RootCauseTableCard({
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
    <CardShell title={title}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[450px] border border-[#d8d8d8] text-[12px] text-[#2c2c2c]">
          <thead>
            <tr className="border-b" style={{ backgroundColor: TABLE_HEADER_BG, borderColor: TABLE_BORDER }}>
              <th className="px-2 py-1.5 text-left text-sm font-bold">{firstColumnLabel}</th>
              <th className="w-[180px] px-2 py-1.5 text-left text-sm font-bold">Total</th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={2} className="px-3 py-8 text-center text-xs text-[#888888]">
                  No data available
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => {
                const width = Math.max(8, Math.round((row.total / maxValue) * 100));
                return (
                  <tr key={row.id} className="border-b border-[#e8e8e8]">
                    <td className="px-2 py-1.5 align-middle">
                      <button
                        type="button"
                        className="w-full text-left transition hover:text-[#1f6b1f]"
                        onClick={() => onRowClick?.(row.label)}
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="px-2 py-1.5 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="w-5 text-right text-xs font-semibold tabular-nums">{row.total}</span>
                        <div className="h-3 flex-1 overflow-hidden rounded-sm" style={{ backgroundColor: TABLE_BAR_BG }}>
                          <div className="h-full rounded-sm" style={{ width: `${width}%`, backgroundColor: TABLE_BAR }} />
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
    </CardShell>
  );
}

function DetailIdentificationTable({
  groups,
  onRowClick,
}: {
  groups: DetailGroup[];
  onRowClick?: (row: DetailRow) => void;
}) {
  const maxValue = Math.max(1, ...groups.flatMap((group) => group.rows.map((row) => row.total)));

  return (
    <CardShell title="Detail GSE Report Identification Of Root">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1200px] border border-[#d8d8d8] text-[12px] text-[#2c2c2c]">
          <thead>
            <tr className="border-b" style={{ backgroundColor: '#f2f2f2', borderColor: TABLE_BORDER }}>
              <th className="px-2 py-1.5 text-left text-xs font-bold">Remarks Case</th>
              <th className="px-2 py-1.5 text-left text-xs font-bold">Branch</th>
              <th className="px-2 py-1.5 text-left text-xs font-bold">Airlines</th>
              <th className="px-2 py-1.5 text-left text-xs font-bold">Category</th>
              <th className="px-2 py-1.5 text-left text-xs font-bold">GSE Available & Requirement</th>
              <th className="px-2 py-1.5 text-left text-xs font-bold">Identification of Root</th>
              <th className="w-[210px] px-2 py-1.5 text-right text-xs font-bold">See Details</th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-xs text-[#888888]">
                  No data available
                </td>
              </tr>
            ) : (
              groups.map((group) =>
                group.rows.map((row, index) => {
                  const width = Math.max(8, Math.round((row.total / maxValue) * 100));
                  return (
                    <tr key={row.id} className="border-b" style={{ borderColor: TABLE_BORDER }}>
                      {index === 0 ? (
                        <td rowSpan={group.rows.length} className="px-2 py-2 align-top font-semibold text-[#4a4a4a]">
                          {group.remarkCase}
                        </td>
                      ) : null}
                      <td className="px-2 py-2">{row.branch}</td>
                      <td className="px-2 py-2">{row.airline}</td>
                      <td className="px-2 py-2">{row.category}</td>
                      <td className="px-2 py-2">{row.requirement}</td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          className="w-full text-left transition hover:text-[#1f6b1f]"
                          onClick={() => onRowClick?.(row)}
                        >
                          {row.root}
                        </button>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-3 w-[150px] overflow-hidden rounded-sm" style={{ backgroundColor: TABLE_BAR_BG }}>
                            <div className="h-full rounded-sm" style={{ width: `${width}%`, backgroundColor: TABLE_BAR }} />
                          </div>
                          <span className="w-4 text-right text-xs font-semibold tabular-nums">{row.total}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )
            )}
          </tbody>
        </table>
      </div>
    </CardShell>
  );
}

export function GsePerformanceTab({ reports }: GsePerformanceTabProps) {
  const deferredReports = useDeferredValue(reports);
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  const gseReports = useMemo(
    () =>
      deferredReports.filter((report) => {
        if (!isIncludedServiceType(report)) return false;
        if (!hasIncludedRequirement(report)) return false;
        return Boolean(getReportType(report));
      }),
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
          label: month.label,
          total: 0,
          timestamp: month.timestamp,
        };
      }

      buckets[month.monthKey].total += 1;
    });

    return Object.values(buckets).sort((a, b) => b.timestamp - a.timestamp);
  }, [gseReports]);

  const reportCategoryRows = useMemo(
    () => aggregateMetricRows(gseReports, (report) => getReportType(report)),
    [gseReports]
  );

  const rootClassificationRows = useMemo(
    () => aggregateMetricRows(gseReports, (report) => report.case_classification),
    [gseReports]
  );

  const motorizedReports = useMemo(
    () => gseReports.filter((report) => getReportType(report) === MOTORIZE_LABEL),
    [gseReports]
  );

  const nonMotorizedReports = useMemo(
    () => gseReports.filter((report) => getReportType(report) === NON_MOTORIZE_LABEL),
    [gseReports]
  );

  const motorizedRootRows = useMemo(
    () => aggregateMetricRows(motorizedReports, (report) => report.identification_of_root || report.root_caused),
    [motorizedReports]
  );

  const nonMotorizedRootRows = useMemo(
    () => aggregateMetricRows(nonMotorizedReports, (report) => report.identification_of_root || report.root_caused),
    [nonMotorizedReports]
  );

  const detailGroups = useMemo(() => aggregateDetailGroups(gseReports), [gseReports]);

  const totalCategory = reportCategoryRows.reduce((sum, row) => sum + row.total, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 xl:grid-cols-3">
        <CardShell title="Monthly Report">
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyRows} layout="vertical" margin={{ top: 4, right: 12, left: 12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e8e8e8" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="label" width={56} tick={{ fontSize: 14 }} />
                <Tooltip />
                <Bar
                  dataKey="total"
                  fill={TOP_BAR_COLOR}
                  radius={[0, 0, 0, 0]}
                  maxBarSize={40}
                  onClick={(value: unknown) => {
                    const row = value as MonthMetricRow | undefined;
                    if (!row?.monthKey) return;
                    const filtered = gseReports.filter((report) => getMonthInfo(report)?.monthKey === row.monthKey);
                    openDrilldown(filtered, `Monthly Report: ${row.label}`);
                  }}
                >
                  <LabelList dataKey="total" position="right" style={{ fontSize: 11, fontWeight: 600 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardShell>

        <CardShell title="Report Category">
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={reportCategoryRows}
                  dataKey="total"
                  nameKey="label"
                  outerRadius={78}
                  label={({ value }) => value}
                  onClick={(value: unknown) => {
                    const row = (value as { payload?: MetricRow } | undefined)?.payload;
                    if (!row?.label) return;
                    const filtered = gseReports.filter((report) => getReportType(report) === row.label);
                    openDrilldown(filtered, `Report Category: ${row.label}`);
                  }}
                >
                  {reportCategoryRows.map((row, index) => (
                    <Cell key={row.id} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-4 px-2 text-[11px] text-[#3d3d3d]">
            {reportCategoryRows.map((row, index) => {
              const percentage = totalCategory > 0 ? Math.round((row.total / totalCategory) * 100) : 0;
              return (
                <div key={row.id} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                  <span>{row.label}</span>
                  <span className="text-[#777777]">({percentage}%)</span>
                </div>
              );
            })}
          </div>
        </CardShell>

        <RootCauseTableCard
          title="Report GSE Root cause Classification"
          firstColumnLabel="Case Classification"
          rows={rootClassificationRows}
          itemsPerPage={3}
          onRowClick={(label) => {
            const filtered = gseReports.filter((report) => normalizeText(report.case_classification) === label);
            openDrilldown(filtered, `Root Cause Classification: ${label}`);
          }}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <RootCauseTableCard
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

        <RootCauseTableCard
          title="GSE NON MOTORIZE - GSE Root Cause Report"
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

      <DetailIdentificationTable
        groups={detailGroups}
        onRowClick={(row) => {
          const filtered = gseReports.filter((report) => {
            const reportType = getReportType(report);
            if (reportType !== row.remarkCase) return false;

            const branch = normalizeText(report.stations?.code || report.branch || 'Unknown').toUpperCase();
            const airline = normalizeText(report.airlines || report.airline || 'Unknown');
            const category = normalizeText(report.accident_incident || report.category || '-');
            const requirement = normalizeText(getGseRequirement(report), '-');
            const root = normalizeText(report.identification_of_root || report.root_caused || '-', '-');

            return (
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
