'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ChevronDown, ChevronUp, Copy, ExternalLink, Loader2, QrCode, X } from 'lucide-react';
import type { Report } from '@/types';
import { SummarySectionCard } from './summary/SummarySectionCard';
import { normalizeText } from './summary/summary-utils';
import {
  ChartCard,
  HeatmapTableCard,
  CustomTooltip,
  WrappedYAxisTick,
  ResponsiveContainer,
  heatColor,
  CategoryBarList,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
} from './shared/chart-ui';
import { useExternalLinks } from '@/lib/hooks/useExternalLinks';
import { getLinkUrl } from '@/lib/external-links';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { useVoiceDrilldown } from '@/components/chart-detail/useVoiceDrilldown';

interface JoumpaServiceTabProps {
  allReports: Report[];
  reports: Report[];
}

interface JoumpaRecord {
  timestamp: string;
  email: string;
  date: string;
  airlines: string;
  flightNumber: string;
  branch: string;
  serviceType: string;
  category: string;
  evidence: string;
  evidence_urls?: string[];
  report: string;
  reportBy: string;
  reportType: string;
  satisfactionRating: string;
  averageRating: string;
  [key: string]: unknown;
}

interface MetricRow {
  id: string;
  label: string;
  value: number;
}

interface MatrixRow {
  id: string;
  primary: string;
  secondary?: string;
  values: Record<string, number>;
  total: number;
}

interface VoiceDetailRow {
  id: string;
  date: string;
  rawDate: number;
  reportType: string;
  category: string;
  branch: string;
  airline: string;
  flight: string;
  serviceType: string;
  report: string;
  categoryReport: string;
  rating: string;
  satisfaction: string;
}

const CHART_COLORS = {
  emerald: 'oklch(0.65 0.18 160)',
  teal: 'oklch(0.55 0.14 240)',
  amber: 'oklch(0.8 0.15 80)',
  orange: 'oklch(0.6 0.2 25)',
  rose: 'oklch(0.7 0.2 330)',
  indigo: 'oklch(0.75 0.1 190)',
  staff: 'oklch(0.65 0.18 160)', // emerald
  customer: 'oklch(0.55 0.14 240)', // teal
};

const CURRENT_YEAR = new Date().getFullYear();

const SATISFACTION_LABELS: Record<string, string> = {
  '5': 'Sangat Baik',
  '4': 'Baik',
  '3': 'Cukup',
  '2': 'Kurang',
  '1': 'Sangat Kurang',
};

function isJoumpaServiceReport(report: Report) {
  return normalizeLower(report.service_business_type) === 'joumpa service';
}

function hasValidKeyFields(report: Report) {
  const airlines = normalize(report.airlines || report.airline);
  const branch = normalize(report.branch);
  const category = normalize(report.category);
  return airlines !== '' && airlines !== '-' &&
    branch !== '' && branch !== '-' &&
    category !== '' && category !== '-';
}

function normalize(value: unknown) {
  return String(value || '').trim();
}

function normalizeLower(value: unknown) {
  return normalize(value).toLowerCase();
}

function parseCalendarDate(value?: string) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split('/').map(Number);
    return new Date(year, month - 1, day);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

function formatDateLabel(value?: string) {
  const parsed = parseCalendarDate(value);
  if (!parsed) return normalizeText(value, '-');
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date) {
  return date.toLocaleString('en-US', { month: 'long' });
}

function buildCountRows<T>(items: T[], getKey: (item: T) => string, preferredOrder?: string[]): MetricRow[] {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    const key = normalize(getKey(item));
    if (!key) return;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  if (preferredOrder?.length) {
    return preferredOrder
      .map((label) => ({ id: label, label, value: counts.get(label) || 0 }))
      .filter((row) => row.value > 0);
  }
  return Array.from(counts.entries())
    .map(([label, value]) => ({ id: label, label, value }))
    .sort((left, right) => (right.value === left.value ? left.label.localeCompare(right.label) : right.value - left.value));
}

function buildMonthlyRows<T>(items: T[], getDate: (item: T) => string | undefined) {
  const counts = new Map<string, { label: string; value: number; order: number }>();
  items.forEach((item) => {
    const parsed = parseCalendarDate(getDate(item));
    if (!parsed) return;
    const key = monthKey(parsed);
    const label = monthLabel(parsed);
    const existing = counts.get(key);
    counts.set(key, {
      label,
      value: (existing?.value || 0) + 1,
      order: parsed.getFullYear() * 100 + parsed.getMonth(),
    });
  });
  return Array.from(counts.entries())
    .sort((left, right) => right[1].order - left[1].order)
    .map(([id, row]) => ({ id, label: row.label, value: row.value }));
}

function buildPieSlices<T>(items: T[], getKey: (item: T) => string, palette: string[]) {
  const counts = buildCountRows(items, getKey);
  return counts.map((row, index) => ({
    name: row.label,
    value: row.value,
    fill: palette[index % palette.length],
  }));
}

function buildMatrixData<T>(
  items: T[],
  getRowKeys: (item: T) => { primary: string; secondary?: string },
  getColumnKey: (item: T) => string,
  preferredColumns?: string[]
) {
  const rowMap = new Map<string, MatrixRow>();
  const columnSet = new Set<string>();
  const columnTotals: Record<string, number> = {};

  items.forEach((item) => {
    const rowKeys = getRowKeys(item);
    const primary = normalizeText(rowKeys.primary, '-');
    const secondary = rowKeys.secondary ? normalizeText(rowKeys.secondary, '-') : undefined;
    const column = normalize(getColumnKey(item));
    if (!column) return;

    const id = secondary ? `${primary}::${secondary}` : primary;
    const existing = rowMap.get(id) || { id, primary, secondary, values: {}, total: 0 };
    existing.values[column] = (existing.values[column] || 0) + 1;
    existing.total += 1;
    rowMap.set(id, existing);

    columnSet.add(column);
    columnTotals[column] = (columnTotals[column] || 0) + 1;
  });

  const detectedColumns = Array.from(columnSet);
  const columns = preferredColumns?.length
    ? preferredColumns.filter((column) => columnSet.has(column))
    : detectedColumns.sort((left, right) => (columnTotals[right] || 0) - (columnTotals[left] || 0) || left.localeCompare(right));

  const rows = Array.from(rowMap.values()).sort((left, right) => {
    if (right.total !== left.total) return right.total - left.total;
    return `${left.primary} ${left.secondary || ''}`.localeCompare(`${right.primary} ${right.secondary || ''}`);
  });

  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0);
  const maxValue = Math.max(0, ...rows.flatMap((row) => columns.map((column) => row.values[column] || 0)));

  return { columns, rows, columnTotals, grandTotal, maxValue };
}

function renderStackedBarLabel(category: string) {
  const StackedBarLabel = (props: { x?: number; y?: number; width?: number; height?: number; value?: number | string; }) => {
    const { x = 0, y = 0, width = 0, height = 0, value } = props;
    const numericValue = Number(value || 0);
    if (!numericValue || width < 22 || height < 14) return null;
    const compactLabel = category.length > 10 ? `${category.slice(0, 10)}\u2026` : category;
    const showTextAndValue = width >= 120;
    const label = showTextAndValue ? `${compactLabel} ${numericValue}` : `${numericValue}`;
    const textX = showTextAndValue ? x + 10 : x + width / 2;
    const textAnchor = showTextAndValue ? 'start' : 'middle';
    return (
      <text
        x={textX}
        y={y + height / 2}
        fill="white"
        textAnchor={textAnchor}
        dominantBaseline="middle"
        style={{ fontSize: 10, fontWeight: 800, pointerEvents: 'none' }}
      >
        {label}
      </text>
    );
  };
  StackedBarLabel.displayName = `StackedBarLabel(${category})`;
  return StackedBarLabel;
}

function EmptyPanel({ message = 'No data available for the current filter.' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-sm text-[var(--text-muted)]">{message}</p>
    </div>
  );
}

function LoadingPanel({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <Loader2 className="h-5 w-5 animate-spin text-[var(--text-muted)] mb-3" />
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
    </div>
  );
}

function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <AlertCircle className="h-5 w-5 text-red-500 mb-3" />
      <p className="text-sm text-red-700">{message}</p>
    </div>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">{label}</p>
      <p className="text-sm leading-7 text-[var(--text-primary)]">{value || '-'}</p>
    </div>
  );
}

function EvidenceLinks({ urls, raw }: { urls?: string[]; raw?: string }) {
  const links = [...(Array.isArray(urls) ? urls : []), raw].filter(Boolean).map(String);
  return (
    <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Evidence Links</p>
      <div className="space-y-2">
        {links.length === 0
          ? <p className="text-sm text-[var(--text-muted)]">No evidence link.</p>
          : links.map((link, i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline">{link}</a>)}
      </div>
    </div>
  );
}

function OpCauseDetailTable({ data }: { data: Report[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpandedIds((c) => ({ ...c, [id]: !c[id] }));

  if (data.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;

  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="max-h-[480px] overflow-y-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Case Classification', 'Airlines', 'Category', 'Identification of Root', 'Area', 'See Details'].map((label, i) => (
                <th key={label} className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${i >= 5 ? 'text-right' : ''}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, idx) => {
              const rowId = String(r.id || idx);
              const isExpanded = Boolean(expandedIds[rowId]);
              const isLastRow = idx === data.length - 1 && !isExpanded;
              const border = !isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : '';
              return (
                <Fragment key={rowId}>
                  <tr className="hover:bg-[var(--surface-2)]/60">
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.case_classification, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.airlines || r.airline, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.accident_incident, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.identification_of_root, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.area, '-')}</td>
                    <td className={`px-2 py-2 text-right align-top ${border}`}>
                      <button type="button" onClick={() => toggleRow(rowId)} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition-all ${isExpanded ? 'border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)]' : 'border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] text-white'}`}>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[var(--surface-0)]/80">
                      <td colSpan={6} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <DetailBlock label="Report" value={normalizeText(r.report || r.description, '-')} />
                          <DetailBlock label="Root Caused" value={normalizeText(r.root_caused, '-')} />
                          <DetailBlock label="Action Taken" value={normalizeText(r.action_taken, '-')} />
                          <DetailBlock label="Date of Event" value={formatDateLabel(r.date_of_event || r.created_at)} />
                          <DetailBlock label="Branch" value={normalizeText(r.stations?.code || r.branch, '-').toUpperCase()} />
                          <DetailBlock label="Remarks Case" value={normalizeText(r.remarks_case, '-')} />
                          <EvidenceLinks urls={Array.isArray(r.evidence_urls) ? r.evidence_urls : undefined} raw={r.evidence_url ? String(r.evidence_url) : undefined} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">{data.length} records</div>
    </div>
  );
}

function CompLandsideDetailTable({ data }: { data: Report[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpandedIds((c) => ({ ...c, [id]: !c[id] }));

  const filtered = useMemo(() => data.filter(r => {
    const v = normalize(r.identification_of_root);
    return v && v !== '-';
  }), [data]);

  const grouped = useMemo(() => {
    const groups = new Map<string, Report[]>();
    filtered.forEach(r => {
      const branch = normalizeText(r.stations?.code || r.branch, '-').toUpperCase();
      if (!groups.has(branch)) groups.set(branch, []);
      groups.get(branch)!.push(r);
    });
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  if (filtered.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;

  let globalIdx = 0;
  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="max-h-[480px] overflow-y-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Branch', 'Airlines', 'Identification of Root', 'Supporting Evidence', 'See Details'].map((label, i) => (
                <th key={label} className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${i >= 4 ? 'text-right' : ''}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grouped.map(([branch, reports]) => reports.map((r, idx) => {
              const rowId = String(r.id || globalIdx++);
              const isExpanded = Boolean(expandedIds[rowId]);
              const isLastRow = globalIdx === filtered.length && !isExpanded;
              const border = !isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : '';
              const urls = [...(Array.isArray(r.evidence_urls) ? r.evidence_urls : []), r.evidence_url].filter(Boolean).map(String);
              const showBranch = idx === 0;
              return (
                <Fragment key={rowId}>
                  <tr className="hover:bg-[var(--surface-2)]/60">
                    {showBranch ? (
                      <td rowSpan={reports.length} className={`px-2 py-2 align-top font-bold text-[var(--text-primary)] whitespace-nowrap border-b border-[oklch(0.9_0.01_90_/_0.5)] bg-[oklch(0.96_0.01_150_/_0.6)]`}>{branch}</td>
                    ) : null}
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.airlines || r.airline, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.identification_of_root, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>
                      {urls.length === 0 ? <span className="text-[var(--text-muted)]">-</span> : urls.map((link, i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="block truncate text-[var(--brand-emerald-700)] underline-offset-2 hover:underline">{link}</a>)}
                    </td>
                    <td className={`px-2 py-2 text-right align-top ${border}`}>
                      <button type="button" onClick={() => toggleRow(rowId)} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition-all ${isExpanded ? 'border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)]' : 'border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] text-white'}`}>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[var(--surface-0)]/80">
                      <td colSpan={4} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <DetailBlock label="Report" value={normalizeText(r.report || r.description, '-')} />
                          <DetailBlock label="Root Caused" value={normalizeText(r.root_caused, '-')} />
                          <DetailBlock label="Action Taken" value={normalizeText(r.action_taken, '-')} />
                          <DetailBlock label="Date of Event" value={formatDateLabel(r.date_of_event || r.created_at)} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            }))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">{filtered.length} records</div>
    </div>
  );
}

function VoiceDetailTable({ data }: { data: JoumpaRecord[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpandedIds((c) => ({ ...c, [id]: !c[id] }));

  if (data.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;

  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="max-h-[480px] overflow-y-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Report Type', 'Joumpa Service Type', 'Category Report', 'Branch', 'Airlines', 'Report', 'See Details'].map((label, i) => (
                <th key={label} className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${i >= 6 ? 'text-right' : ''}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, idx) => {
              const rowId = `${r.timestamp}-${idx}`;
              const isExpanded = Boolean(expandedIds[rowId]);
              const isLastRow = idx === data.length - 1 && !isExpanded;
              const border = !isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : '';
              return (
                <Fragment key={rowId}>
                  <tr className="hover:bg-[var(--surface-2)]/60">
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${border}`}>{normalizeText(r.reportType, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}>{normalizeText(r.serviceType, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${border}`}>{normalizeText(r.category, '-')}</td>
                    <td className={`px-2 py-2 align-top font-semibold text-[var(--text-primary)] whitespace-nowrap ${border}`}>{normalizeText(r.branch, '-').toUpperCase()}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${border}`}>{normalizeText(r.airlines, '-')}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${border}`}><div className="max-w-[20rem] whitespace-normal line-clamp-2">{normalizeText(r.report, '-')}</div></td>
                    <td className={`px-2 py-2 text-right align-top ${border}`}>
                      <button type="button" onClick={() => toggleRow(rowId)} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition-all ${isExpanded ? 'border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)]' : 'border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] text-white'}`}>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[var(--surface-0)]/80">
                      <td colSpan={7} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <DetailBlock label="Full Report" value={normalizeText(r.report, '-')} />
                          <DetailBlock label="Satisfaction Rating" value={normalizeText(r.satisfactionRating, '-')} />
                          <DetailBlock label="Average Rating" value={normalizeText(r.averageRating, '-')} />
                          <DetailBlock label="Date of Event" value={formatDateLabel(r.date)} />
                          <DetailBlock label="Flight Number" value={normalizeText(r.flightNumber, '-')} />
                          <DetailBlock label="Report By" value={normalizeText(r.reportBy, '-')} />
                          <EvidenceLinks urls={r.evidence_urls} raw={normalizeText(r.evidence, '') || undefined} />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">{data.length} records</div>
    </div>
  );
}

function LookerQrCard({ title, url, qrUrl }: { title: string; url: string; qrUrl: string }) {
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <SummarySectionCard title={title} subtitle="">
        <div className="flex h-full flex-col gap-5 rounded-[24px] border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-3">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[oklch(0.65_0.18_160_/_0.12)] text-[var(--brand-emerald-700)]">
              <QrCode size={20} />
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm leading-6 text-[var(--text-secondary)] hover:text-[var(--text-primary)]">{url}</a>
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-2xl bg-[var(--text-primary)] px-4 py-2.5 text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]">
              <ExternalLink size={18} />
              <span>Buka Dashboard</span>
            </a>
            <button type="button" onClick={handleCopyLink} className="ml-2 inline-flex items-center gap-2 rounded-2xl border border-[var(--surface-4)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--text-primary)] transition-all hover:bg-[var(--surface-2)] active:scale-[0.98]">
              <Copy size={18} />
              <span>{copied ? 'Link Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
          <div className="flex justify-center sm:justify-end">
            <button type="button" onClick={() => setShowQrModal(true)} className="rounded-[24px] border border-[var(--surface-4)] bg-white p-3 shadow-sm transition hover:bg-[var(--surface-2)]" aria-label={`Tampilkan QR code ${title}`}>
              <img src={qrUrl} alt={`QR code ${title}`} className="h-36 w-36 rounded-2xl object-contain" loading="lazy" decoding="async" />
            </button>
          </div>
        </div>
      </SummarySectionCard>

      {showQrModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm">
          <button type="button" className="absolute inset-0" onClick={() => setShowQrModal(false)} aria-label="Tutup popup QR" />
          <div className="relative z-10 w-full max-w-md rounded-[30px] border border-[oklch(0.88_0.01_90_/_0.85)] bg-white p-6 shadow-[0_32px_80px_-28px_rgba(15,23,42,0.45)]">
            <h3 className="text-xl font-black tracking-[-0.03em] text-[var(--text-primary)]">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">Scan QR code atau buka dashboard Lookers secara langsung.</p>
            <div className="mt-5 flex justify-center">
              <div className="rounded-[28px] border border-[var(--surface-4)] bg-white p-4 shadow-sm">
                <img src={qrUrl} alt={`QR code ${title}`} className="h-64 w-64 rounded-2xl object-contain" loading="lazy" decoding="async" />
              </div>
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[var(--text-primary)] px-4 py-2.5 text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]">
              <ExternalLink size={18} />
              <span>Buka Dashboard</span>
            </a>
            <button type="button" onClick={handleCopyLink} className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-[var(--surface-4)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--text-primary)] transition-all hover:bg-[var(--surface-2)] active:scale-[0.98]">
              <Copy size={18} />
              <span>{copied ? 'Link Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function JoumpaServiceTab({ allReports, reports }: JoumpaServiceTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();
  const { openDrilldown: openVoiceDrilldown, DrilldownRenderer: VoiceDrilldownRenderer } = useVoiceDrilldown();
  const externalLinks = useExternalLinks();
  const joumpaLookerUrl = getLinkUrl(externalLinks, 'joumpa-dashboard');
  const joumpaLookerQr = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(joumpaLookerUrl)}`;

  const activeReportIds = useMemo(() => new Set(reports.map((report) => report.id)), [reports]);
  const activeMainReports = useMemo(
    () => allReports.filter((report) => activeReportIds.has(report.id)),
    [activeReportIds, allReports]
  );
  const scopedMainReports = useMemo(
    () => activeMainReports.filter((r) => isJoumpaServiceReport(r) && hasValidKeyFields(r)),
    [activeMainReports]
  );

  const [voiceRecords, setVoiceRecords] = useState<JoumpaRecord[]>([]);
  const [voiceLoading, setVoiceLoading] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function loadVoiceData() {
      setVoiceLoading(true);
      setVoiceError(null);
      try {
        const response = await fetch('/api/joumpa', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Failed to load Joumpa dataset (${response.status})`);
        const payload = await response.json();
        if (!isMounted) return;
        setVoiceRecords(Array.isArray(payload.records) ? payload.records : []);
      } catch (error) {
        if (!isMounted) return;
        setVoiceError(error instanceof Error ? error.message : 'Failed to load Joumpa dataset');
      } finally {
        if (isMounted) setVoiceLoading(false);
      }
    }
    loadVoiceData();
    return () => { isMounted = false; };
  }, []);

  // SECTION 1: OPERATIONAL FEEDBACK
  const operationalReports = useMemo(
    () => scopedMainReports.filter((r) => normalizeLower(r.category) !== 'compliment'),
    [scopedMainReports]
  );

  const opMonthly = useMemo(
    () => buildMonthlyRows(
      operationalReports.filter((r) => {
        const d = parseCalendarDate(r.date_of_event || r.created_at);
        return d && d.getFullYear() === CURRENT_YEAR;
      }),
      (report) => report.date_of_event || report.created_at
    ),
    [operationalReports]
  );

  const opCategory = useMemo(
    () => buildCountRows(operationalReports, (report) => normalizeText(report.remarks_case, '-')),
    [operationalReports]
  );

  const opDist = useMemo(
    () => buildPieSlices(operationalReports, (report) => normalizeText(report.accident_incident, 'Unknown'), [
      CHART_COLORS.teal, CHART_COLORS.emerald, CHART_COLORS.amber, CHART_COLORS.orange
    ]),
    [operationalReports]
  );

  const opStationAirlineMatrix = useMemo(
    () => buildMatrixData(
      operationalReports,
      (report) => ({
        primary: normalizeText(report.airlines || report.airline, '-'),
      }),
      (report) => normalizeText(report.stations?.code || report.branch, '-').toUpperCase()
    ),
    [operationalReports]
  );

  const opCauses = useMemo(
    () => buildCountRows(operationalReports, (report) => normalizeText(report.case_classification, '-')),
    [operationalReports]
  );

  const opRootCauses = useMemo(
    () => buildCountRows(operationalReports, (report) => normalizeText(report.identification_of_root, '-')),
    [operationalReports]
  );

  // SECTION 2: COMPLIMENT FROM OPERATIONAL FEEDBACK
  const compReports = useMemo(
    () => activeMainReports.filter(r => {
      const cat = normalizeLower(r.category);
      return cat && cat !== '-' && !['irregularity', 'complaint'].includes(cat);
    }),
    [activeMainReports]
  );

  const compLandside = useMemo(
    () => buildCountRows(
      compReports.filter(r => { const v = normalize(r.identification_of_root); return v && v !== '-'; }),
      (report) => normalizeText(report.identification_of_root, '-')
    ),
    [compReports]
  );

  // SECTION 3 & 4: VOICE OF PASSENGER
  const filteredVoice = useMemo(() => voiceRecords.filter((record) => normalize(record.reportType).length > 0 && normalize(record.serviceType).length > 0 && normalize(record.category).length > 0), [voiceRecords]);
  
  const voiceMonthlyStacked = useMemo(() => {
    const rowMap = new Map<string, { month: string, staff: number, customer: number, order: number }>();
    filteredVoice.forEach(r => {
      const parsed = parseCalendarDate(r.date || r.timestamp);
      if (!parsed || parsed.getFullYear() !== CURRENT_YEAR) return;
      const key = monthKey(parsed);
      const label = monthLabel(parsed);
      const isStaff = normalizeLower(r.reportType).includes('staff');
      const existing = rowMap.get(key) || { month: label, staff: 0, customer: 0, order: parsed.getFullYear() * 100 + parsed.getMonth() };
      if (isStaff) existing.staff++; else existing.customer++;
      rowMap.set(key, existing);
    });
    return Array.from(rowMap.values()).sort((a,b) => b.order - a.order);
  }, [filteredVoice]);

  const voiceCategoryStacked = useMemo(() => {
    const rowMap = new Map<string, { category: string, staff: number, customer: number }>();
    filteredVoice.forEach(r => {
      const cat = normalizeText(r.category, 'Unknown');
      const isStaff = normalizeLower(r.reportType).includes('staff');
      const existing = rowMap.get(cat) || { category: cat, staff: 0, customer: 0 };
      if (isStaff) existing.staff++; else existing.customer++;
      rowMap.set(cat, existing);
    });
    return Array.from(rowMap.values()).sort((a,b) => (b.staff+b.customer) - (a.staff+a.customer));
  }, [filteredVoice]);

  const voiceSummaryMatrix = useMemo(() => {
    const rowMap = new Map<string, { type: string, service: string, comp: number, net: number, irreg: number, compl: number, total: number }>();
    filteredVoice.forEach(r => {
      const type = normalizeText(r.reportType, '-');
      const service = normalizeText(r.serviceType, '-');
      const cat = normalizeLower(r.category);
      const id = `${type}::${service}`;
      const existing = rowMap.get(id) || { type, service, comp: 0, net: 0, irreg: 0, compl: 0, total: 0 };
      if (cat.includes('compliment')) existing.comp++;
      else if (cat.includes('netral')) existing.net++;
      else if (cat.includes('irregularity')) existing.irreg++;
      else if (cat.includes('complain')) existing.compl++;
      existing.total++;
      rowMap.set(id, existing);
    });
    return Array.from(rowMap.values()).sort((a,b) => a.type.localeCompare(b.type) || a.service.localeCompare(b.service));
  }, [filteredVoice]);

  const voiceIrregCompl = useMemo(() => filteredVoice.filter(r => {
    const c = normalizeLower(r.category);
    return c.includes('irregularity') || c.includes('complain');
  }), [filteredVoice]);

  const voiceCompNetral = useMemo(() => filteredVoice.filter(r => {
    const c = normalizeLower(r.category);
    return c.includes('compliment') || c.includes('netral');
  }), [filteredVoice]);

  return (
    <div className="space-y-8 pb-10">

      {/* SECTION 1 */}
      <SummarySectionCard
        title="OPERATIONAL FEEDBACK REPORT"
        subtitle="Rekap laporan operasional bersumber dari staf internal maupun eksternal serta laporan operasional airline sebagai customer."
      >
        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard title="Total Report per Month">
            {opMonthly.length === 0 ? <EmptyPanel /> : (
              <div className="max-h-[300px]">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={opMonthly} layout="vertical" margin={{ top: 4, right: 40, left: 40, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="label" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={80} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="value" fill={CHART_COLORS.emerald} radius={[0, 4, 4, 0]} maxBarSize={28} cursor="pointer" onClick={(data: any) => { const label = data.payload?.label || data.label; openDrilldown(operationalReports.filter(r => monthLabel(parseCalendarDate(r.date_of_event || r.created_at) as Date) === label), `Detail Reports in ${label}`); }}>
                      <LabelList dataKey="value" position="right" style={{ fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          <ChartCard title="Report by Category">
            {opCategory.length === 0 ? <EmptyPanel /> : (
              <div className="max-h-[300px]">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={opCategory} layout="vertical" margin={{ top: 4, right: 40, left: 40, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="label" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={110} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="value" fill={CHART_COLORS.emerald} radius={[0, 4, 4, 0]} maxBarSize={28} cursor="pointer" onClick={(data: any) => { const label = data.payload?.label || data.label; openDrilldown(operationalReports.filter(r => normalizeText(r.remarks_case, '-') === label), `Detail Reports in ${label}`); }}>
                      <LabelList dataKey="value" position="right" style={{ fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          <ChartCard title="Category Distribution of Report">
            {opDist.length === 0 ? <EmptyPanel /> : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={opDist} dataKey="value" nameKey="name" innerRadius={0} outerRadius={72} strokeWidth={1} stroke="white" label={renderPieLabel} labelLine={PIE_LABEL_LINE_PROPS} onClick={(data) => { const name = data.payload?.name || data.name; openDrilldown(operationalReports.filter(r => normalizeText(r.accident_incident, 'Unknown') === name), `Detail Reports for ${name}`); }} cursor="pointer">
                      {opDist.map((e) => <Cell key={e.name} fill={e.name.toLowerCase().includes('complaint') ? CHART_COLORS.teal : CHART_COLORS.amber} />)}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1fr,1.5fr]">
          <HeatmapTableCard title="Breakdown of Identified Causes">
            <CategoryBarList
              data={opCauses.map(d => ({ name: d.label, value: d.value }))}
              color={CHART_COLORS.emerald}
              onClick={(item) => openDrilldown(operationalReports.filter(r => normalizeText(r.case_classification, '-') === item.name), `Detail Causes: ${item.name}`)}
            />
          </HeatmapTableCard>

          <HeatmapTableCard title="Root Cause Identification">
            <CategoryBarList
              data={opRootCauses.map(d => ({ name: d.label, value: d.value }))}
              color={CHART_COLORS.emerald}
              onClick={(item) => openDrilldown(operationalReports.filter(r => normalizeText(r.identification_of_root, '-') === item.name), `Detail Roots: ${item.name}`)}
            />
          </HeatmapTableCard>
        </div>

        <div className="mt-4">
          <HeatmapTableCard title="Report by Station Airlines">
            {opStationAirlineMatrix.rows.length === 0 ? <EmptyPanel /> : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[360px]">
                  <thead className="bg-emerald-50 text-emerald-900 border-b border-emerald-200">
                    <tr>
                      <th className="text-left py-2 px-3">Airlines</th>
                      {opStationAirlineMatrix.columns.map(c => <th key={c} className="text-center py-2 px-2">{c}</th>)}
                      <th className="text-center py-2 px-2 bg-emerald-100">Grand total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opStationAirlineMatrix.rows.map(row => (
                      <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => openDrilldown(operationalReports.filter(r => normalizeText(r.airlines || r.airline, '-') === row.primary), `Detail Airline: ${row.primary}`)}>
                        <td className="py-1.5 px-3 font-medium text-gray-800">{row.primary}</td>
                        {opStationAirlineMatrix.columns.map(c => {
                          const v = row.values[c] || 0;
                          return <td key={c} className={`py-1.5 px-2 text-center ${v>0?'bg-emerald-500 text-white font-bold':''}`}>{v || '-'}</td>;
                        })}
                        <td className="py-1.5 px-2 text-center font-bold">{row.total}</td>
                      </tr>
                    ))}
                    <tr className="bg-gray-50 border-t-2 border-emerald-200 font-bold">
                      <td className="py-2 px-3 text-gray-800">Grand total</td>
                      {opStationAirlineMatrix.columns.map(c => <td key={c} className="py-2 px-2 text-center text-gray-800">{opStationAirlineMatrix.columnTotals[c] || 0}</td>)}
                      <td className="py-2 px-2 text-center text-gray-800">{opStationAirlineMatrix.grandTotal}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </HeatmapTableCard>
        </div>

        <div className="mt-4">
          <HeatmapTableCard title="Breakdown of Identified Causes (Detail)">
            <OpCauseDetailTable data={operationalReports} />
          </HeatmapTableCard>
        </div>
      </SummarySectionCard>


      {/* SECTION 2 */}
      <SummarySectionCard title="COMPLIMENT FROM OPERATIONAL FEEDBACK REPORT" subtitle="Apresiasi terhadap kualitas pelaksanaan prosedur operasional dan efektivitas service handling sebagai dasar identifikasi elemen kinerja yang perlu dipertahankan">
        <div className="grid gap-4 xl:grid-cols-[1fr,2fr]">
          <HeatmapTableCard title="Landside Area">
            <CategoryBarList data={compLandside.map(d => ({ name: d.label, value: d.value }))} color={CHART_COLORS.emerald} onClick={(item) => openDrilldown(compReports.filter(r => normalizeText(r.identification_of_root, '-') === item.name), `Detail: ${item.name}`)} />
          </HeatmapTableCard>
          <HeatmapTableCard title="Landside Area - Detail Root Cause Identification">
            <CompLandsideDetailTable data={compReports} />
          </HeatmapTableCard>
        </div>
      </SummarySectionCard>


      {/* SECTION 3 */}
      <SummarySectionCard title="VOICE OF PASSENGER REPORT" subtitle="Rekap Laporan operasional yang disampaikan bersumber langsung dari penumpang dalam periode pelaporan.">
        {voiceLoading ? <LoadingPanel message="Loading Voice Data..." /> : voiceError ? <ErrorPanel message={voiceError} /> : (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard title="Total Report per Month">
                {voiceMonthlyStacked.length === 0 ? <EmptyPanel /> : (
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={voiceMonthlyStacked} layout="vertical" margin={{ left: 30, right: 30 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="month" axisLine={false} tickLine={false} width={80} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="staff" stackId="a" name="Staff Report" fill={CHART_COLORS.emerald} cursor="pointer" onClick={(data: any) => { const month = data.payload?.month || data.month; openVoiceDrilldown(filteredVoice.filter(r => normalizeLower(r.reportType).includes('staff') && monthLabel(parseCalendarDate(r.date||r.timestamp) as Date) === month), `Detail Voice (Staff) in ${month}`); }} />
                        <Bar dataKey="customer" stackId="a" name="Customer Report" fill={CHART_COLORS.teal} cursor="pointer" onClick={(data: any) => { const month = data.payload?.month || data.month; openVoiceDrilldown(filteredVoice.filter(r => !normalizeLower(r.reportType).includes('staff') && monthLabel(parseCalendarDate(r.date||r.timestamp) as Date) === month), `Detail Voice (Customer) in ${month}`); }}>
                          <LabelList dataKey="customer" position="right" />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartCard>
              <ChartCard title="Total Report per Category">
                {voiceCategoryStacked.length === 0 ? <EmptyPanel /> : (
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={voiceCategoryStacked} layout="vertical" margin={{ left: 30, right: 30 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="category" axisLine={false} tickLine={false} width={80} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="staff" stackId="a" name="Staff Report" fill={CHART_COLORS.emerald} cursor="pointer" onClick={(data: any) => { const category = data.payload?.category || data.category; openVoiceDrilldown(filteredVoice.filter(r => normalizeLower(r.reportType).includes('staff') && normalizeText(r.category, 'Unknown') === category), `Detail Voice (Staff) for ${category}`); }} />
                        <Bar dataKey="customer" stackId="a" name="Customer Report" fill={CHART_COLORS.teal} cursor="pointer" onClick={(data: any) => { const category = data.payload?.category || data.category; openVoiceDrilldown(filteredVoice.filter(r => !normalizeLower(r.reportType).includes('staff') && normalizeText(r.category, 'Unknown') === category), `Detail Voice (Customer) for ${category}`); }}>
                          <LabelList dataKey="customer" position="right" />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartCard>
            </div>

            <div className="mt-4">
              <HeatmapTableCard title="Summary Station">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[500px]">
                    <thead className="bg-emerald-50 border-b border-emerald-200 text-left">
                      <tr>
                        <th className="py-2 px-3">Report Type</th>
                        <th className="py-2 px-3">Joumpa Service Type</th>
                        <th className="py-2 px-3 text-center">Compliment</th>
                        <th className="py-2 px-3 text-center">Netral</th>
                        <th className="py-2 px-3 text-center">Irregularity</th>
                        <th className="py-2 px-3 text-center">Complaint</th>
                        <th className="py-2 px-3 text-center font-bold">Grand total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {voiceSummaryMatrix.map((row, idx) => {
                        const prev = voiceSummaryMatrix[idx - 1];
                        const showType = !prev || prev.type !== row.type;
                        return (
                          <tr key={`${row.type}-${row.service}`} className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => openVoiceDrilldown(filteredVoice.filter(r => normalizeText(r.reportType, '-') === row.type && normalizeText(r.serviceType, '-') === row.service), `Detail: ${row.type} - ${row.service}`)}>
                            <td className="py-1.5 px-3 font-semibold text-gray-800">{showType ? row.type : ''}</td>
                            <td className="py-1.5 px-3 text-gray-700">{row.service}</td>
                            <td className={`py-1.5 px-3 text-center ${row.comp>0?'bg-emerald-400 text-white':''}`}>{row.comp || '-'}</td>
                            <td className="py-1.5 px-3 text-center">{row.net || '-'}</td>
                            <td className="py-1.5 px-3 text-center">{row.irreg || '-'}</td>
                            <td className="py-1.5 px-3 text-center">{row.compl || '-'}</td>
                            <td className="py-1.5 px-3 text-center font-bold">{row.total}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </HeatmapTableCard>
            </div>

            <div className="mt-4">
              <HeatmapTableCard title="Detail Irregularity & Complaint from Customer Joumpa Feedback">
                <VoiceDetailTable data={voiceIrregCompl} />
              </HeatmapTableCard>
            </div>
          </>
        )}
      </SummarySectionCard>


      {/* SECTION 4 */}
      <SummarySectionCard title="COMPLIMENT FROM VOICE OF PASSENGER REPORT" subtitle="Rekap Laporan operasional yang disampaikan bersumber langsung dari penumpang dalam periode pelaporan.">
        {voiceLoading ? <LoadingPanel message="Loading Voice Data..." /> : voiceError ? <ErrorPanel message={voiceError} /> : (
          <HeatmapTableCard title="Detail Compliment & Netral Customer Joumpa Feedback">
            <VoiceDetailTable data={voiceCompNetral} />
          </HeatmapTableCard>
        )}
      </SummarySectionCard>

      <div className="mt-6">
        <LookerQrCard title="Joumpa Service Dashboard Lookers Version" url={joumpaLookerUrl} qrUrl={joumpaLookerQr} />
      </div>

      {DrilldownRenderer()}
      {VoiceDrilldownRenderer()}
    </div>
  );
}
