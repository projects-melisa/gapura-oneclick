'use client';

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ChevronDown, ChevronUp, Copy, ExternalLink, Loader2, QrCode, X } from 'lucide-react';
import type { Report } from '@/types';
import { normalizeText } from './summary/summary-utils';
import { ResponsiveContainer } from './shared/chart-ui';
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

const JOUMPA_PANEL_CLASS = 'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const JOUMPA_TEXT = '#1f2b2e';

function joumpaHeatColor(value: number, max: number) {
  if (!value || max <= 0) return undefined;
  const intensity = Math.max(0.16, Math.min(0.62, value / max * 0.62));
  return `rgba(72, 173, 78, ${intensity})`;
}

function JoumpaSection({ title, children }: { title: string; children: ReactNode }) {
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

function JoumpaPanel({
  title,
  children,
  className = '',
  bodyClassName = '',
}: {
  title: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <div className={`${JOUMPA_PANEL_CLASS} ${className}`}>
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#d7dfd4] bg-white px-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-5 w-1 bg-[#e49418]" aria-hidden="true" />
          <h3 className="min-w-0 truncate text-[15px] font-black leading-none tracking-[-0.02em] text-[#20282b]">
            {title}
          </h3>
        </div>
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </div>
  );
}

function JoumpaHorizontalBarPanel({
  title,
  rows,
  color = CHART_COLORS.emerald,
  className = 'h-[16rem]',
  labelWidth = 118,
  onRowClick,
}: {
  title: string;
  rows: MetricRow[];
  color?: string;
  className?: string;
  labelWidth?: number;
  onRowClick?: (row: MetricRow) => void;
}) {
  const chartHeight = Math.max(150, rows.length * 30);

  return (
    <JoumpaPanel title={title} className={className} bodyClassName="overflow-auto px-1.5 py-2">
      {rows.length === 0 ? <EmptyPanel /> : (
        <div style={{ height: chartHeight }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 30, left: 2, bottom: 2 }}>
              <CartesianGrid strokeDasharray="2 7" horizontal={false} stroke="rgba(31,43,46,0.13)" />
              <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 800, fill: '#263033' }} />
              <YAxis
                type="category"
                dataKey="label"
                width={labelWidth}
                interval={0}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fontWeight: 800, fill: '#20282b' }}
              />
              <Tooltip cursor={{ fill: 'rgba(0,120,120,0.06)' }} contentStyle={{ borderRadius: 0, borderColor: '#b9c7b8', fontSize: 12 }} />
              <Bar
                dataKey="value"
                fill={color}
                radius={[0, 4, 4, 0]}
                barSize={17}
                cursor={onRowClick ? 'pointer' : 'default'}
                onClick={(data: { payload?: MetricRow }) => data.payload && onRowClick?.(data.payload)}
              >
                <LabelList dataKey="value" position="right" style={{ fontSize: 10, fontWeight: 900, fill: JOUMPA_TEXT }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </JoumpaPanel>
  );
}

function JoumpaStackedBarPanel({
  title,
  rows,
  className = 'h-[19rem]',
  labelWidth = 122,
  onSegmentClick,
}: {
  title: string;
  rows: Array<{ id: string; label: string; staff: number; customer: number }>;
  className?: string;
  labelWidth?: number;
  onSegmentClick?: (row: { id: string; label: string; staff: number; customer: number }, type: 'staff' | 'customer') => void;
}) {
  const chartHeight = Math.max(190, rows.length * 38);

  return (
    <JoumpaPanel title={title} className={className} bodyClassName="overflow-auto px-2 py-3">
      {rows.length === 0 ? <EmptyPanel /> : (
        <>
          <div className="mb-2 flex justify-center gap-4 text-[11px] font-bold text-[#2b3335]">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 bg-[#80c77f]" />Customer Report</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 bg-[#1fb3c4]" />Staff Report</span>
          </div>
          <div style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical" margin={{ top: 6, right: 44, left: 6, bottom: 6 }}>
                <CartesianGrid strokeDasharray="2 7" horizontal={false} stroke="rgba(31,43,46,0.13)" />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 800, fill: '#263033' }} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={labelWidth}
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fontWeight: 800, fill: '#20282b' }}
                />
                <Tooltip cursor={{ fill: 'rgba(0,120,120,0.06)' }} contentStyle={{ borderRadius: 0, borderColor: '#b9c7b8', fontSize: 12 }} />
                <Bar
                  dataKey="customer"
                  name="Customer Report"
                  stackId="voice"
                  fill="#80c77f"
                  barSize={22}
                  cursor={onSegmentClick ? 'pointer' : 'default'}
                  onClick={(data: { payload?: { id: string; label: string; staff: number; customer: number } }) => data.payload && onSegmentClick?.(data.payload, 'customer')}
                >
                  <LabelList dataKey="customer" content={renderStackedBarLabel('Customer')} />
                </Bar>
                <Bar
                  dataKey="staff"
                  name="Staff Report"
                  stackId="voice"
                  fill="#1fb3c4"
                  barSize={22}
                  cursor={onSegmentClick ? 'pointer' : 'default'}
                  onClick={(data: { payload?: { id: string; label: string; staff: number; customer: number } }) => data.payload && onSegmentClick?.(data.payload, 'staff')}
                  radius={[0, 4, 4, 0]}
                >
                  <LabelList dataKey={(entry: { staff: number; customer: number }) => entry.staff + entry.customer} position="right" style={{ fontSize: 12, fontWeight: 900, fill: JOUMPA_TEXT }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </JoumpaPanel>
  );
}

function createInsidePieLabel(total: number) {
  const PieInsideLabel = (props: {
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
    const radius = innerRadius + (outerRadius - innerRadius) * 0.58;
    const x = cx + radius * Math.cos(-midAngle * Math.PI / 180);
    const y = cy + radius * Math.sin(-midAngle * Math.PI / 180);
    const percentage = Math.round((value / total) * 100);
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
        style={{ fontSize: 12, fontWeight: 900, pointerEvents: 'none' }}
      >
        {value} ({percentage}%)
      </text>
    );
  };
  PieInsideLabel.displayName = 'PieInsideLabel';
  return PieInsideLabel;
}

function JoumpaPiePanel({
  title,
  rows,
  className = 'h-[16rem]',
  onSliceClick,
}: {
  title: string;
  rows: Array<{ name: string; value: number; fill: string }>;
  className?: string;
  onSliceClick?: (name: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <JoumpaPanel title={title} className={className} bodyClassName="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-1.5 px-1.5 py-2">
      {rows.length === 0 ? <EmptyPanel /> : (
        <>
          <div className="min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="52%"
                  outerRadius="78%"
                  stroke="white"
                  strokeWidth={2}
                  label={createInsidePieLabel(total)}
                  labelLine={false}
                  cursor={onSliceClick ? 'pointer' : 'default'}
                  onClick={(data) => onSliceClick?.(data.name)}
                >
                  {rows.map((row) => <Cell key={row.name} fill={row.fill} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 0, borderColor: '#b9c7b8', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {rows.map((row) => (
              <div key={row.name} className="border border-[#dbe4d8] bg-[#fbfdf9] px-2 py-1">
                <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[0.1em] text-[#3e4749]">
                  <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: row.fill }} />
                  <span className="truncate">{row.name}</span>
                </div>
                <div className="mt-0.5 flex items-end justify-between gap-1">
                  <span className="text-[14px] font-black leading-none text-[#20282b]">{row.value}</span>
                  <span className="text-[10px] font-black text-[#687673]">{Math.round((row.value / total) * 100)}%</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </JoumpaPanel>
  );
}

function JoumpaBarTable({
  title,
  headerLabel,
  rows,
  className = 'h-[22rem]',
  onRowClick,
}: {
  title: string;
  headerLabel: string;
  rows: MetricRow[];
  className?: string;
  onRowClick?: (row: MetricRow) => void;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));

  return (
    <JoumpaPanel title={title} className={className} bodyClassName="overflow-auto">
      {rows.length === 0 ? <EmptyPanel /> : (
        <table className="min-w-[560px] w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#78c47b] text-[#102a17]">
              <th className="border border-[#6f9b72] px-2.5 py-2 text-left text-[12px] font-black">{headerLabel}</th>
              <th className="w-[12rem] border border-[#6f9b72] px-2.5 py-2 text-left text-[12px] font-black">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={`${onRowClick ? 'cursor-pointer' : ''} hover:bg-[#eef8ee]`}
                onClick={() => onRowClick?.(row)}
              >
                <td className="border border-[#9da79e] px-2.5 py-2 align-middle text-[12px] font-semibold leading-5 text-[#283033]">
                  {row.label}
                </td>
                <td className="border border-[#9da79e] px-2.5 py-2 align-middle">
                  <div className="grid grid-cols-[2.2rem_minmax(5rem,1fr)] items-center gap-2">
                    <span className="text-right text-[12px] font-black text-[#20282b]">{row.value}</span>
                    <span className="block h-3 bg-[#47ad4c]" style={{ width: `${Math.max(10, (row.value / max) * 100)}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </JoumpaPanel>
  );
}

function JoumpaMatrixTable({
  title,
  matrix,
  rowLabel,
  metricLabel,
  className = 'h-[16rem]',
  onRowClick,
}: {
  title: string;
  matrix: ReturnType<typeof buildMatrixData<Report>>;
  rowLabel: string;
  metricLabel: string;
  className?: string;
  onRowClick?: (row: MatrixRow) => void;
}) {
  return (
    <JoumpaPanel title={title} className={className} bodyClassName="overflow-y-auto overflow-x-hidden">
      {matrix.rows.length === 0 ? <EmptyPanel /> : (
        <table className="w-full table-fixed border-collapse text-[9px] leading-tight">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#78c47b] text-[#102a17]">
              <th colSpan={matrix.columns.length + 2} className="border border-[#6f9b72] px-1 py-1 text-right text-[9px] font-black">
                {metricLabel}
              </th>
            </tr>
            <tr className="bg-white text-[#30383b]">
              <th className="w-[31%] border border-[#9da79e] px-1 py-1 text-left font-bold">{rowLabel}</th>
              {matrix.columns.map((column) => (
                <th key={column} className="border border-[#9da79e] px-0.5 py-1 text-center font-bold">{column}</th>
              ))}
              <th className="w-[13%] border border-[#9da79e] px-0.5 py-1 text-center font-black">Total</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr
                key={row.id}
                className={`${onRowClick ? 'cursor-pointer' : ''} hover:bg-[#eef8ee]`}
                onClick={() => onRowClick?.(row)}
              >
                <td className="border border-[#9da79e] px-1 py-1 align-middle text-[9px] font-bold leading-tight text-[#30383b]">{row.primary}</td>
                {matrix.columns.map((column) => {
                  const value = row.values[column] || 0;
                  return (
                    <td
                      key={column}
                      className="border border-[#9da79e] px-0.5 py-1 text-center text-[9px] font-semibold text-[#20282b]"
                      style={{ backgroundColor: joumpaHeatColor(value, matrix.maxValue) }}
                    >
                      {value || '-'}
                    </td>
                  );
                })}
                <td className="border border-[#9da79e] px-0.5 py-1 text-center text-[9px] font-black text-[#20282b]">{row.total}</td>
              </tr>
            ))}
            <tr className="bg-white font-black">
              <td className="border border-[#333] px-1 py-1 text-[#20282b]">Grand total</td>
              {matrix.columns.map((column) => (
                <td key={column} className="border border-[#333] px-0.5 py-1 text-center text-[#20282b]">{matrix.columnTotals[column] || 0}</td>
              ))}
              <td className="border border-[#333] px-0.5 py-1 text-center text-[#20282b]">{matrix.grandTotal}</td>
            </tr>
          </tbody>
        </table>
      )}
    </JoumpaPanel>
  );
}

function VoiceSummaryTable({
  rows,
  className = 'h-[19rem]',
  onRowClick,
}: {
  rows: Array<{ type: string; service: string; comp: number; net: number; irreg: number; compl: number; total: number }>;
  className?: string;
  onRowClick?: (row: { type: string; service: string; comp: number; net: number; irreg: number; compl: number; total: number }) => void;
}) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.comp, row.net, row.irreg, row.compl]));

  return (
    <JoumpaPanel title="Summary Station" className={className} bodyClassName="overflow-auto">
      {rows.length === 0 ? <EmptyPanel /> : (
        <table className="min-w-[760px] w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#78c47b] text-[#102a17]">
              <th colSpan={7} className="border border-[#6f9b72] px-2.5 py-2 text-right text-[12px] font-black">
                Category Report / Record Count
              </th>
            </tr>
            <tr className="bg-white text-[#30383b]">
              {['Report Type', 'Joumpa Service Type', 'Compliment', 'Netral', 'Irregularity', 'Complaint', 'Grand total'].map((label, index) => (
                <th key={label} className={`border border-[#9da79e] px-2.5 py-2 font-bold ${index > 1 ? 'text-center' : 'text-left'}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const prev = rows[index - 1];
              const showType = !prev || prev.type !== row.type;
              return (
                <tr
                  key={`${row.type}-${row.service}`}
                  className={`${onRowClick ? 'cursor-pointer' : ''} hover:bg-[#eef8ee]`}
                  onClick={() => onRowClick?.(row)}
                >
                  <td className="border border-[#9da79e] px-2.5 py-2 align-top text-[12px] font-bold text-[#30383b]">{showType ? row.type : ''}</td>
                  <td className="border border-[#9da79e] px-2.5 py-2 text-[12px] text-[#30383b]">{row.service}</td>
                  {[row.comp, row.net, row.irreg, row.compl].map((value, i) => (
                    <td
                      key={i}
                      className="border border-[#9da79e] px-2.5 py-2 text-center text-[12px] font-semibold text-[#20282b]"
                      style={{ backgroundColor: joumpaHeatColor(value, max) }}
                    >
                      {value || '-'}
                    </td>
                  ))}
                  <td className="border border-[#9da79e] px-2.5 py-2 text-center text-[12px] font-black text-[#20282b]">{row.total}</td>
                </tr>
              );
            })}
            <tr className="bg-white font-black">
              <td colSpan={2} className="border border-[#333] px-2.5 py-2 text-[#20282b]">Grand total</td>
              <td className="border border-[#333] px-2.5 py-2 text-center text-[#20282b]">{rows.reduce((sum, row) => sum + row.comp, 0)}</td>
              <td className="border border-[#333] px-2.5 py-2 text-center text-[#20282b]">{rows.reduce((sum, row) => sum + row.net, 0)}</td>
              <td className="border border-[#333] px-2.5 py-2 text-center text-[#20282b]">{rows.reduce((sum, row) => sum + row.irreg, 0)}</td>
              <td className="border border-[#333] px-2.5 py-2 text-center text-[#20282b]">{rows.reduce((sum, row) => sum + row.compl, 0)}</td>
              <td className="border border-[#333] px-2.5 py-2 text-center text-[#20282b]">{rows.reduce((sum, row) => sum + row.total, 0)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </JoumpaPanel>
  );
}

function EmptyPanel({ message = 'No data available for the current filter.' }: { message?: string }) {
  return (
    <div className="flex min-h-[9rem] flex-col items-center justify-center px-4 py-8 text-center">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#677571]">{message}</p>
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
    <div className="border border-[#d9e3d5] bg-white p-3">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#687673]">{label}</p>
      <p className="text-sm font-semibold leading-6 text-[#263033]">{value || '-'}</p>
    </div>
  );
}

function EvidenceLinks({ urls, raw }: { urls?: string[]; raw?: string }) {
  const links = [...(Array.isArray(urls) ? urls : []), raw].filter(Boolean).map(String);
  return (
    <div className="border border-[#d9e3d5] bg-white p-3">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#687673]">Evidence Links</p>
      <div className="flex flex-wrap gap-2">
        {links.length === 0
          ? <p className="text-sm text-[#687673]">No evidence link.</p>
          : links.map((link, i) => (
            <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 border border-[#cfe1d0] bg-[#f7fbf6] px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.08em] text-[#007878] hover:bg-[#edf7ed]">
              <ExternalLink size={12} />
              <span className="truncate">Evidence {i + 1}</span>
            </a>
          ))}
      </div>
    </div>
  );
}

function OpCauseDetailTable({ data }: { data: Report[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpandedIds((c) => ({ ...c, [id]: !c[id] }));

  if (data.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white">
      <div className="min-h-0 flex-1 overflow-auto">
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
      <div className="border-t border-[#cfd8ce] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#687673]">{data.length} records</div>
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
    <div className="flex h-full min-h-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white">
      <div className="min-h-0 flex-1 overflow-auto">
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
      <div className="border-t border-[#cfd8ce] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#687673]">{filtered.length} records</div>
    </div>
  );
}

function VoiceDetailTable({ data }: { data: JoumpaRecord[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpandedIds((c) => ({ ...c, [id]: !c[id] }));

  if (data.length === 0) return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white">
      <div className="min-h-0 flex-1 overflow-auto">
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
      <div className="border-t border-[#cfd8ce] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#687673]">{data.length} records</div>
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
      <JoumpaPanel title={title} className="min-h-[13rem]" bodyClassName="p-4">
        <div className="flex h-full flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="inline-flex h-10 w-10 items-center justify-center border border-[#b8d7c2] bg-[#eef8ee] text-[var(--brand-emerald-700)]">
              <QrCode size={20} />
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm leading-6 text-[#475351] hover:text-[#152224]">{url}</a>
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 bg-[#007878] px-4 py-2 text-sm font-black uppercase tracking-[0.08em] text-white transition-all hover:bg-[#00676b] active:scale-[0.98]">
              <ExternalLink size={16} />
              <span>Open Dashboard</span>
            </a>
            <button type="button" onClick={handleCopyLink} className="ml-2 inline-flex items-center gap-2 border border-[#cfd8ce] bg-white px-4 py-2 text-sm font-black uppercase tracking-[0.08em] text-[#263033] transition-all hover:bg-[#f4f8f2] active:scale-[0.98]">
              <Copy size={16} />
              <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
            </button>
          </div>
          <div className="flex justify-center sm:justify-end">
            <button type="button" onClick={() => setShowQrModal(true)} className="border border-[#cfd8ce] bg-white p-3 shadow-sm transition hover:bg-[#f4f8f2]" aria-label={`Show QR code ${title}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrUrl} alt={`QR code ${title}`} className="h-36 w-36 object-contain" loading="lazy" decoding="async" />
            </button>
          </div>
        </div>
      </JoumpaPanel>

      {showQrModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm">
          <div className="relative z-10 w-full max-w-md border border-[#cfd8ce] bg-white p-6 shadow-[0_32px_80px_-28px_rgba(15,23,42,0.45)]">
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center border border-[#cfd8ce] bg-white text-[#263033] hover:bg-[#f4f8f2]"
              aria-label="Close QR modal"
            >
              <X size={18} />
            </button>
            <h3 className="pr-10 text-xl font-black tracking-[-0.03em] text-[#20282b]">{title}</h3>
            <div className="mt-5 flex justify-center">
              <div className="border border-[#cfd8ce] bg-white p-4 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrUrl} alt={`QR code ${title}`} className="h-64 w-64 object-contain" loading="lazy" decoding="async" />
              </div>
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 bg-[#007878] px-4 py-2 text-sm font-black uppercase tracking-[0.08em] text-white transition-all hover:bg-[#00676b] active:scale-[0.98]">
              <ExternalLink size={16} />
              <span>Open Dashboard</span>
            </a>
            <button type="button" onClick={handleCopyLink} className="ml-2 mt-5 inline-flex items-center gap-2 border border-[#cfd8ce] bg-white px-4 py-2 text-sm font-black uppercase tracking-[0.08em] text-[#263033] transition-all hover:bg-[#f4f8f2] active:scale-[0.98]">
              <Copy size={16} />
              <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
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

  const voiceMonthlyRows = useMemo(
    () => voiceMonthlyStacked.map((row) => ({
      id: row.month,
      label: row.month,
      staff: row.staff,
      customer: row.customer,
    })),
    [voiceMonthlyStacked]
  );

  const voiceCategoryRows = useMemo(
    () => voiceCategoryStacked.map((row) => ({
      id: row.category,
      label: row.category,
      staff: row.staff,
      customer: row.customer,
    })),
    [voiceCategoryStacked]
  );

  return (
    <div className="space-y-8 pb-10">
      <JoumpaSection title="OPERATIONAL FEEDBACK REPORT">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-4">
          <JoumpaHorizontalBarPanel
            title="Total Report per Month"
            rows={opMonthly}
            className="h-[14rem]"
            labelWidth={70}
            onRowClick={(row) => openDrilldown(
              operationalReports.filter((report) => {
                const date = parseCalendarDate(report.date_of_event || report.created_at);
                return date ? monthLabel(date) === row.label : false;
              }),
              `Detail Reports in ${row.label}`
            )}
          />
          <JoumpaHorizontalBarPanel
            title="Report by Category"
            rows={opCategory}
            className="h-[14rem]"
            labelWidth={94}
            onRowClick={(row) => openDrilldown(
              operationalReports.filter((report) => normalizeText(report.remarks_case, '-') === row.label),
              `Detail Reports in ${row.label}`
            )}
          />
          <JoumpaPiePanel
            title="Category Distribution of Report"
            rows={opDist}
            className="h-[14rem]"
            onSliceClick={(name) => openDrilldown(
              operationalReports.filter((report) => normalizeText(report.accident_incident, 'Unknown') === name),
              `Detail Reports for ${name}`
            )}
          />
          <JoumpaMatrixTable
            title="Report by Station Airlines"
            matrix={opStationAirlineMatrix}
            rowLabel="Airlines"
            metricLabel="Branch / Total"
            className="h-[14rem]"
            onRowClick={(row) => openDrilldown(
              operationalReports.filter((report) => normalizeText(report.airlines || report.airline, '-') === row.primary),
              `Detail Airline: ${row.primary}`
            )}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <JoumpaBarTable
            title="Breakdown of Identified Causes"
            headerLabel="Case Classification"
            rows={opCauses}
            className="h-[23rem]"
            onRowClick={(row) => openDrilldown(
              operationalReports.filter((report) => normalizeText(report.case_classification, '-') === row.label),
              `Detail Causes: ${row.label}`
            )}
          />
          <JoumpaBarTable
            title="Root Cause Identification"
            headerLabel="Identification of Root"
            rows={opRootCauses}
            className="h-[23rem]"
            onRowClick={(row) => openDrilldown(
              operationalReports.filter((report) => normalizeText(report.identification_of_root, '-') === row.label),
              `Detail Roots: ${row.label}`
            )}
          />
        </div>

        <JoumpaPanel title="Breakdown of Identified Causes" className="h-[24rem]" bodyClassName="overflow-hidden p-3">
          <OpCauseDetailTable data={operationalReports} />
        </JoumpaPanel>
      </JoumpaSection>

      <JoumpaSection title="COMPLIMENT FROM OPERATIONAL FEEDBACK REPORT">
        <div className="grid gap-4 xl:grid-cols-[0.82fr_1.38fr]">
          <JoumpaBarTable
            title="Landside Area"
            headerLabel="Identification of Root"
            rows={compLandside}
            className="h-[22rem]"
            onRowClick={(row) => openDrilldown(
              compReports.filter((report) => normalizeText(report.identification_of_root, '-') === row.label),
              `Detail: ${row.label}`
            )}
          />
          <JoumpaPanel title="Landside Area - Detail Root Cause Identification" className="h-[22rem]" bodyClassName="overflow-hidden p-3">
            <CompLandsideDetailTable data={compReports} />
          </JoumpaPanel>
        </div>
      </JoumpaSection>

      <JoumpaSection title="VOICE OF PASSENGER REPORT">
        {voiceLoading ? <LoadingPanel message="Loading Voice Data..." /> : voiceError ? <ErrorPanel message={voiceError} /> : (
          <>
            <div className="grid gap-4 xl:grid-cols-[0.8fr_0.8fr_1.45fr]">
              <JoumpaStackedBarPanel
                title="Total Report per Month"
                rows={voiceMonthlyRows}
                labelWidth={98}
                onSegmentClick={(row, type) => openVoiceDrilldown(
                  filteredVoice.filter((record) => {
                    const date = parseCalendarDate(record.date || record.timestamp);
                    const isStaff = normalizeLower(record.reportType).includes('staff');
                    return Boolean(date && monthLabel(date) === row.label && (type === 'staff' ? isStaff : !isStaff));
                  }),
                  `Detail Voice (${type === 'staff' ? 'Staff' : 'Customer'}) in ${row.label}`
                )}
              />
              <JoumpaStackedBarPanel
                title="Total Report per Category"
                rows={voiceCategoryRows}
                labelWidth={112}
                onSegmentClick={(row, type) => openVoiceDrilldown(
                  filteredVoice.filter((record) => {
                    const isStaff = normalizeLower(record.reportType).includes('staff');
                    return normalizeText(record.category, 'Unknown') === row.label && (type === 'staff' ? isStaff : !isStaff);
                  }),
                  `Detail Voice (${type === 'staff' ? 'Staff' : 'Customer'}) for ${row.label}`
                )}
              />
              <VoiceSummaryTable
                rows={voiceSummaryMatrix}
                onRowClick={(row) => openVoiceDrilldown(
                  filteredVoice.filter((record) => normalizeText(record.reportType, '-') === row.type && normalizeText(record.serviceType, '-') === row.service),
                  `Detail: ${row.type} - ${row.service}`
                )}
              />
            </div>

            <JoumpaPanel title="Detail Irregularity & Complaint from Customer Joumpa Feedback" className="h-[23rem]" bodyClassName="overflow-hidden p-3">
              <VoiceDetailTable data={voiceIrregCompl} />
            </JoumpaPanel>
          </>
        )}
      </JoumpaSection>

      <JoumpaSection title="COMPLIMENT FROM VOICE OF PASSENGER REPORT">
        {voiceLoading ? <LoadingPanel message="Loading Voice Data..." /> : voiceError ? <ErrorPanel message={voiceError} /> : (
          <JoumpaPanel title="Detail Compliment & Netral Customer Joumpa Feedback" className="h-[26rem]" bodyClassName="overflow-hidden p-3">
            <VoiceDetailTable data={voiceCompNetral} />
          </JoumpaPanel>
        )}
      </JoumpaSection>

      <div className="mt-6">
        <LookerQrCard title="Joumpa Service Dashboard Lookers Version" url={joumpaLookerUrl} qrUrl={joumpaLookerQr} />
      </div>

      {DrilldownRenderer()}
      {VoiceDrilldownRenderer()}
    </div>
  );
}
