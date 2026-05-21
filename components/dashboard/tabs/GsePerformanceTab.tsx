'use client';

import { Fragment, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ExternalLink } from 'lucide-react';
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
import { ChartAiAnalysisButton, type ChartAiContext } from '@/components/dashboard/ai/ChartAiAnalysisButton';
import { SectionAiSummaryInsightButton } from '@/components/dashboard/ai/SectionAiSummaryInsightButton';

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

type AiFeatureHint =
  | 'forecasting'
  | 'seasonality'
  | 'subcategory'
  | 'rootCause'
  | 'riskScoring'
  | 'summarization'
  | 'similaritySearch'
  | 'actionRecommendation';

function gseFeatureHints(title: string): AiFeatureHint[] {
  const normalized = title.toLowerCase();
  if (normalized.includes('monthly')) return ['forecasting', 'seasonality', 'summarization'];
  if (normalized.includes('root cause classification')) return ['subcategory', 'riskScoring', 'actionRecommendation'];
  if (normalized.includes('category')) return ['riskScoring', 'summarization', 'actionRecommendation'];
  if (normalized.includes('detail')) return ['rootCause', 'riskScoring', 'similaritySearch', 'actionRecommendation'];
  if (normalized.includes('root') || normalized.includes('motorize')) return ['rootCause', 'riskScoring', 'actionRecommendation'];
  return ['summarization'];
}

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
const GSE_PANEL_FRAME =
  'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const GSE_TEXT = '#1f2b2e';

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

function GseSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[#d6ddd4] pt-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-11 w-1.5 bg-[var(--brand-emerald-700)]" aria-hidden="true" />
        <span className="h-11 w-1.5 bg-[#e49418]" aria-hidden="true" />
        <h2 className="min-w-0 text-[26px] font-black leading-tight tracking-[-0.035em] text-[#006b70] md:text-[32px]">
          {title}
        </h2>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function GsePanel({
  title,
  children,
  className = '',
  bodyClassName = '',
  aiContext,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  aiContext?: ChartAiContext;
}) {
  return (
    <div className={`${GSE_PANEL_FRAME} ${className}`}>
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#d7dfd4] bg-white px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-6 w-1 bg-[#e49418]" aria-hidden="true" />
          <h3 className="min-w-0 truncate text-[17px] font-black leading-none tracking-[-0.02em] text-[#20282b]">
            {title}
          </h3>
        </div>
        {aiContext ? <ChartAiAnalysisButton context={aiContext} /> : null}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </div>
  );
}

function createInsidePieLabel(total: number) {
  const InsidePieLabel = (props: {
    cx?: number | string;
    cy?: number | string;
    midAngle?: number;
    innerRadius?: number | string;
    outerRadius?: number | string;
    value?: number | string;
  }) => {
    const cx = Number(props.cx || 0);
    const cy = Number(props.cy || 0);
    const midAngle = Number(props.midAngle || 0);
    const innerRadius = Number(props.innerRadius || 0);
    const outerRadius = Number(props.outerRadius || 0);
    const value = Number(props.value || 0);
    if (!value || !total || !outerRadius) return null;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.62;
    const x = cx + radius * Math.cos(-midAngle * Math.PI / 180);
    const y = cy + radius * Math.sin(-midAngle * Math.PI / 180);
    return (
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#102a2d"
        paintOrder="stroke"
        stroke="white"
        strokeWidth={3}
        style={{ fontSize: 11, fontWeight: 900, pointerEvents: 'none' }}
      >
        {value}
      </text>
    );
  };
  InsidePieLabel.displayName = 'InsidePieLabel';
  return InsidePieLabel;
}

function GseMonthlyPanel({
  rows,
  reports,
  onOpenDetail,
}: {
  rows: MonthMetricRow[];
  reports: Report[];
  onOpenDetail: (reports: Report[], context: string) => void;
}) {
  const chartHeight = Math.max(170, rows.length * 34);

  return (
    <GsePanel
      title="Monthly Report"
      className="h-[19rem]"
      bodyClassName="overflow-auto px-2 py-3"
      aiContext={{
        section: 'GSE Performance',
        chartTitle: 'Monthly Report',
        chartType: 'monthly_bar',
        chartData: rows.map((row) => ({ month: row.displayLabel, total: row.total })),
        featureHints: gseFeatureHints('Monthly Report'),
      }}
    >
      {rows.length === 0 ? (
        <div className="flex min-h-[9rem] items-center justify-center text-xs font-bold uppercase tracking-[0.12em] text-[#687673]">No data available</div>
      ) : (
        <div style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 6, right: 36, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="2 7" horizontal={false} stroke="rgba(31,43,46,0.13)" />
              <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 800, fill: '#263033' }} />
              <YAxis
                type="category"
                dataKey="displayLabel"
                width={82}
                interval={0}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fontWeight: 800, fill: '#20282b' }}
              />
              <Tooltip cursor={{ fill: 'rgba(0,120,120,0.06)' }} contentStyle={{ borderRadius: 0, borderColor: '#b9c7b8', fontSize: 12 }} />
              <Bar
                dataKey="total"
                fill="oklch(0.65 0.18 160)"
                radius={[0, 4, 4, 0]}
                barSize={20}
                cursor="pointer"
                onClick={(value: unknown) => {
                  const row = value as MonthMetricRow | undefined;
                  if (!row?.monthKey) return;
                  onOpenDetail(reports.filter((report) => getMonthInfo(report)?.monthKey === row.monthKey), `Monthly Report: ${row.displayLabel}`);
                }}
              >
                <LabelList dataKey="total" position="right" style={{ fill: GSE_TEXT, fontSize: 11, fontWeight: 900 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </GsePanel>
  );
}

function GsePiePanel({
  rows,
  reports,
  onOpenDetail,
}: {
  rows: MetricRow[];
  reports: Report[];
  onOpenDetail: (reports: Report[], context: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.total, 0);

  return (
    <GsePanel
      title="Report Category"
      className="h-[19rem]"
      bodyClassName="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 px-2 py-3"
      aiContext={{
        section: 'GSE Performance',
        chartTitle: 'Report Category',
        chartType: 'donut',
        chartData: rows.map((row) => ({ name: row.label, total: row.total })),
        featureHints: gseFeatureHints('Report Category'),
      }}
    >
      {rows.length === 0 ? (
        <div className="flex min-h-[9rem] items-center justify-center text-xs font-bold uppercase tracking-[0.12em] text-[#687673]">No data available</div>
      ) : (
        <>
          <div className="min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows}
                  dataKey="total"
                  nameKey="label"
                  cx="50%"
                  cy="52%"
                  outerRadius="82%"
                  stroke="white"
                  strokeWidth={2}
                  label={createInsidePieLabel(total)}
                  labelLine={false}
                  cursor="pointer"
                  onClick={(value: unknown) => {
                    const row = (value as { payload?: MetricRow } | undefined)?.payload;
                    if (!row?.label) return;
                    onOpenDetail(reports.filter((report) => normalizeText(report.remarks_case) === row.label), `Report Category: ${row.label}`);
                  }}
                >
                  {rows.map((row, index) => (
                    <Cell key={row.id} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 0, borderColor: '#b9c7b8', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {rows.slice(0, 4).map((row, index) => (
              <div key={row.id} className="border border-[#dbe4d8] bg-[#fbfdf9] px-2.5 py-1.5">
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.12em] text-[#3e4749]">
                  <span className="h-3 w-3 shrink-0" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                  <span className="truncate">{row.label}</span>
                </div>
                <div className="mt-1 flex items-end justify-between gap-2">
                  <span className="text-[17px] font-black leading-none text-[#20282b]">{row.total}</span>
                  <span className="text-[12px] font-black text-[#687673]">{total ? Math.round((row.total / total) * 100) : 0}%</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </GsePanel>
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
    <GsePanel
      title={title}
      className="h-[19rem]"
      bodyClassName="flex min-h-0 flex-col"
      aiContext={{
        section: 'GSE Performance',
        chartTitle: title,
        chartType: firstColumnLabel.toLowerCase().includes('root') ? 'root_cause_table' : 'category_table',
        chartData: rows.slice(0, 20).map((row) => ({ name: row.label, total: row.total })),
        featureHints: gseFeatureHints(title),
      }}
    >
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[440px] border-collapse text-[11px] text-[#20282b]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#78c47b] text-[#102a17]">
              <th className="border border-[#6f9b72] px-2 py-2 text-left text-[12px] font-black">
                {firstColumnLabel}
              </th>
              <th className="w-[170px] border border-[#6f9b72] px-2 py-2 text-left text-[12px] font-black">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={2} className="border border-[#9da79e] px-3 py-8 text-center text-xs font-bold uppercase tracking-[0.12em] text-[#687673]">
                  No data available
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => {
                const width = Math.max(8, Math.round((row.total / maxValue) * 100));
                return (
                  <tr
                    key={row.id}
                    className="transition hover:bg-[#eef8ee]"
                  >
                    <td className="border border-[#9da79e] px-2 py-1.5 align-middle">
                      <button
                        type="button"
                        className="w-full text-left text-[12px] font-semibold leading-5 transition hover:text-[var(--brand-emerald-700)]"
                        onClick={() => onRowClick?.(row.label)}
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="border border-[#9da79e] px-2 py-1.5 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="w-5 text-right text-[11px] font-black tabular-nums">
                          {row.total}
                        </span>
                        <div className="h-3 flex-1 bg-[#edf5ec]">
                          <div
                            className="h-full bg-[#47ad4c]"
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
    </GsePanel>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-[#d9e3d5] bg-white p-3">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#687673]">
        {label}
      </p>
      <p className="text-sm font-semibold leading-6 text-[#263033]">{value}</p>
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
    <GsePanel
      title="Detail GSE Report Identification of Root"
      className="h-[30rem]"
      bodyClassName="flex min-h-0 flex-col p-3"
      aiContext={{
        section: 'GSE Performance',
        chartTitle: 'Detail GSE Report Identification of Root',
        chartType: 'root_cause_detail_table',
        chartData: rows.slice(0, 20).map((row) => ({
          branch: row.branch,
          airline: row.airline,
          category: row.category,
          root: row.root,
          total: row.rawReports.length,
        })),
        featureHints: gseFeatureHints('Detail GSE Report Identification of Root'),
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border border-[#cfd8ce] bg-white">
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="min-w-[1080px] w-full border-collapse text-[11px]">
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
                    className={`border border-[#9da79e] px-2 py-2 text-left text-[11px] font-black text-[#263033] ${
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
                  <td colSpan={7} className="border border-[#9da79e] px-4 py-8 text-center text-xs font-bold uppercase tracking-[0.12em] text-[#687673]">
                    Tidak ada data
                  </td>
                </tr>
              ) : (
                groups.map((group) =>
                  group.rows.map((row, index) => {
                    const isExpanded = Boolean(expandedIds[row.id]);
                    const isGroupLast = index === group.rows.length - 1 && !isExpanded;
                    const borderColor = !isGroupLast ? 'border-b border-[#a7b0a8]' : '';

                    return (
                      <Fragment key={row.id}>
                        <tr className="hover:bg-[#eef8ee]">
                          {index === 0 ? (
                            <td
                              rowSpan={group.rows.length}
                              className="border border-[#9da79e] bg-[#e8f4e8] px-2 py-2 align-top font-bold text-[#263033]"
                            >
                              {group.remarkCase}
                            </td>
                          ) : null}
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 align-top text-[#263033] ${borderColor}`}>
                            {row.branch}
                          </td>
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 align-top text-[#263033] ${borderColor}`}>
                            {row.airline}
                          </td>
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 align-top text-[#263033] ${borderColor}`}>
                            {row.category}
                          </td>
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 align-top text-[#263033] ${borderColor}`}>
                            {row.requirement}
                          </td>
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 align-top text-[#263033] ${borderColor}`}>
                            {row.root}
                          </td>
                          <td className={`border-l border-r border-[#9da79e] px-2 py-2 text-right align-top ${borderColor}`}>
                            <button
                              type="button"
                              onClick={() => toggleRow(row.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] transition-all ${
                                isExpanded
                                  ? 'border border-[#98c3a4] bg-white text-[#007878]'
                                  : 'border border-[#007878] bg-[#007878] text-white'
                              }`}
                            >
                              {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              {isExpanded ? 'Hide' : 'See Details'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded ? (
                          <tr className="bg-[#f3faf2]">
                            <td colSpan={7} className="border border-[#7ca884] px-4 py-4">
                              <div className="grid gap-4 lg:grid-cols-2">
                                <DetailBlock label="Detail Root Caused" value={row.detailRoot} />
                                <DetailBlock label="Action Taken" value={row.action} />
                                <DetailBlock label="Preventive Action" value={row.preventive} />
                                <DetailBlock label="Status" value={row.status} />
                                <div className="border border-[#d9e3d5] bg-white p-3">
                                  <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#687673]">
                                    Evidence Links
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    {row.evidenceLinks.length === 0 ? (
                                      <p className="text-sm text-[#687673]">No evidence link.</p>
                                    ) : (
                                      row.evidenceLinks.map((link, linkIndex) => (
                                        <a
                                          key={`${row.id}-evidence-${linkIndex}`}
                                          href={link}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex max-w-full items-center gap-1 border border-[#cfe1d0] bg-[#f7fbf6] px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.08em] text-[#007878] hover:bg-[#edf7ed]"
                                        >
                                          <ExternalLink size={12} />
                                          <span className="truncate">Evidence {linkIndex + 1}</span>
                                        </a>
                                      ))
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center justify-between border border-[#d9e3d5] bg-white px-4 py-3">
                                  <div>
                                    <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#687673]">
                                      Total Reports
                                    </p>
                                    <p className="text-lg font-black text-[#263033]">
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
                                  className="inline-flex items-center gap-2 border border-[#007878] bg-[#007878] px-3 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-white"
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
          <div className="flex items-center justify-between border-t border-[#cfd8ce] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#687673]">
            <span>
              {startIdx}-{endIdx} of {rows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={safePage === 0}
                className="inline-flex h-7 w-7 items-center justify-center border border-[#cfd8ce] bg-white text-[#263033] disabled:opacity-35"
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
                className="inline-flex h-7 w-7 items-center justify-center border border-[#cfd8ce] bg-white text-[#263033] disabled:opacity-35"
              >
                <ChevronRight size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    </GsePanel>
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
  const sectionAiContext = useMemo(() => ({
    section: 'GSE Performance',
    title: 'GSE Performance',
    chartType: 'section_gse_performance',
    chartData: [
      ...monthlyRows.map((row) => ({ label: `Monthly ${row.displayLabel}`, value: row.total })),
      ...reportCategoryRows.map((row) => ({ label: `Category ${row.label}`, value: row.total })),
      ...rootClassificationRows.slice(0, 12).map((row) => ({ label: `Classification ${row.label}`, value: row.total })),
      ...motorizedRootRows.slice(0, 12).map((row) => ({ label: `Motorized ${row.label}`, value: row.total })),
      ...nonMotorizedRootRows.slice(0, 12).map((row) => ({ label: `Non-motorized ${row.label}`, value: row.total })),
      ...detailRows.slice(0, 12).map((row) => ({ label: `Detail ${row.remarkCase} / ${row.requirement}`, value: row.rawReports.length, secondary: row.root })),
    ],
    featureHints: ['forecasting', 'seasonality', 'rootCause', 'riskScoring', 'summarization', 'actionRecommendation'],
  }), [detailRows, monthlyRows, motorizedRootRows, nonMotorizedRootRows, reportCategoryRows, rootClassificationRows]);

  return (
    <div className="space-y-8 pb-10">
      <div className="flex flex-col gap-3 border-t border-[#d6ddd4] pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-11 w-1.5 bg-[var(--brand-emerald-700)]" aria-hidden="true" />
          <span className="h-11 w-1.5 bg-[#e49418]" aria-hidden="true" />
          <h2 className="min-w-0 text-[26px] font-black leading-tight tracking-[-0.035em] text-[#006b70] md:text-[32px]">
            GSE Performance
          </h2>
        </div>
        <SectionAiSummaryInsightButton context={sectionAiContext} />
      </div>

      <GseSection title="GSE PERFORMANCE REPORT">
        <div className="grid gap-4 xl:grid-cols-3">
          <GseMonthlyPanel
            rows={monthlyRows}
            reports={gseReports}
            onOpenDetail={(items, context) => openDrilldown(items, context)}
          />
          <GsePiePanel
            rows={reportCategoryRows}
            reports={pieReports}
            onOpenDetail={(items, context) => openDrilldown(items, context)}
          />
          <MetricTable
            title="Report GSE Root Cause Classification"
            firstColumnLabel="Case Classification"
            rows={rootClassificationRows}
            itemsPerPage={4}
            onRowClick={(label) => {
              const filtered = gseReports.filter(
                (report) => normalizeText(report.case_classification) === label
              );
              openDrilldown(filtered, `Root Cause Classification: ${label}`);
            }}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <MetricTable
            title="GSE MOTORIZE - GSE Root Cause Report"
            firstColumnLabel="Identification of Root"
            rows={motorizedRootRows}
            itemsPerPage={6}
            onRowClick={(label) => {
              const filtered = motorizedReports.filter(
                (report) => normalizeText(report.identification_of_root || report.root_caused) === label
              );
              openDrilldown(filtered, `Motorized Root Cause: ${label}`);
            }}
          />

          <MetricTable
            title="GSE NON MOTORIZED - GSE Root Cause Report"
            firstColumnLabel="Identification of Root"
            rows={nonMotorizedRootRows}
            itemsPerPage={6}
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
          onOpenDetail={(items, context) => openDrilldown(items, context)}
        />
      </GseSection>

      {DrilldownRenderer()}
    </div>
  );
}
