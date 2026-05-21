'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart,
  Bar,
  Cell,
  LabelList,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
} from 'recharts';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';
import type { Report } from '@/types';
import {
  ResponsiveContainer,
  heatColor,
  StatusBadge,
  CustomTooltip,
} from './shared/chart-ui';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { ChartAiAnalysisButton, type ChartAiContext } from '@/components/dashboard/ai/ChartAiAnalysisButton';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface DelayCodeReportTabProps {
  reports: Report[];
}

const MISSING_VALUES = new Set(['', '-', '#n/a', 'n/a', 'null', 'undefined', 'nil']);

function normalizeValue(value: unknown): string {
  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = normalizeValue(item);
      if (normalized) return normalized;
    }
    return '';
  }

  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  if (MISSING_VALUES.has(normalized.toLowerCase())) return '';
  return normalized;
}

function readMappedValue(report: Report, keys: string[], fallback = '-'): string {
  for (const key of keys) {
    const mapped = normalizeValue((report as Record<string, unknown>)[key]);
    if (mapped) return mapped;
  }
  return fallback;
}

function resolveDelayCode(report: Report): string {
  return readMappedValue(report, ['delay_code', 'Delay Code', 'Delay_Code', 'kode_delay']);
}

function resolveDelayDuration(report: Report): string {
  return readMappedValue(report, ['delay_duration', 'Delay Duration', 'Delay_Duration']);
}

function resolveBranch(report: Report): string {
  return readMappedValue(report, ['branch', 'reporting_branch', 'station_code'], report.stations?.code || 'Unknown');
}

function resolveAirline(report: Report): string {
  return readMappedValue(report, ['airlines', 'airline', 'Airlines'], 'Unknown');
}

function resolveCategory(report: Report): string {
  return readMappedValue(
    report,
    ['category', 'main_category', 'irregularity_complain_category', 'accident_incident'],
    'Uncategorized'
  );
}

function resolveCaseClassification(report: Report): string {
  return readMappedValue(report, ['case_classification', 'Case Classification', 'Case_Classification']);
}

function resolveIdentification(report: Report): string {
  return readMappedValue(report, ['identification_of_root', 'Identification of Root', 'Identification_of_Root']);
}

function resolveIssueCause(report: Report): string {
  return readMappedValue(report, ['issue_caused', 'Issue Caused', 'Issue_Caused']);
}

function resolveBreakdownCause(report: Report): string {
  return readMappedValue(report, ['breakdown_caused', 'Breakdown Caused', 'Breakdown_Caused']);
}

function normalizeSeverityLevel(value: string): string {
  const normalized = normalizeValue(value).toUpperCase();
  if (!normalized) return '-';
  if (normalized.includes('TOP RISK') || normalized === 'CRITICAL' || normalized === 'URGENT') return 'TOP RISK';
  if (normalized.includes('HIGH RISK')) return 'HIGH RISK';
  if (normalized === 'HIGH') return 'HIGH';
  if (normalized === 'MEDIUM') return 'MEDIUM';
  if (normalized === 'LOW') return 'LOW';
  return normalized;
}

function resolveSeverityLevel(report: Report): string {
  const raw = readMappedValue(
    report,
    ['severity_level', 'Severity Level', 'Severity_Level', 'severity', 'Severity'],
    '-'
  );
  return normalizeSeverityLevel(raw);
}

function resolveEventDate(report: Report): Date | null {
  const source = report.date_of_event || report.created_at;
  if (!source) return null;
  const parsed = new Date(source);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return null;
}

function parseDurationMinutes(value: string): number | null {
  const normalized = normalizeValue(value);
  if (!normalized) return null;
  const numeric = normalized.match(/\d+(?:\.\d+)?/);
  if (!numeric) return null;
  const parsed = Number(numeric[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

// ── Local Sub-Components ─────────────────────────────────────────────────────

const DELAY_PANEL_FRAME = 'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const DELAY_GREEN = '#08ad6f';
const DELAY_TEAL = '#006b70';
const DELAY_ORANGE = '#e49418';
const DELAY_DETAIL_BORDER = 'border-[#8a8a8a]';

function delayAiContext(chartTitle: string, chartType: string, chartData: unknown): ChartAiContext {
  return {
    section: 'Delay Code Report',
    chartTitle,
    chartType,
    chartData,
    featureHints: chartTitle.toLowerCase().includes('severity')
      ? ['riskScoring', 'summarization', 'actionRecommendation']
      : ['rootCause', 'riskScoring', 'summarization'],
  };
}

function DelaySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[#d6ddd4] pt-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-11 w-1.5 bg-[var(--brand-emerald-700)]" />
        <span className="h-11 w-1.5 bg-[#e49418]" />
        <h2 className="text-[28px] font-black tracking-[-0.04em] text-[#006b70] md:text-[34px]">{title}</h2>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function DelayPanel({ title, children, className = '', bodyClassName = '', context }: { title: string; children: ReactNode; className?: string; bodyClassName?: string; context?: ChartAiContext }) {
  return (
    <div className={`${DELAY_PANEL_FRAME} ${className}`}>
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#d7dfd4] bg-white px-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-6 w-1 bg-[#e49418]" />
          <h3 className="truncate text-[18px] font-black tracking-[-0.025em] text-[#263033]">{title}</h3>
        </div>
        {context ? <ChartAiAnalysisButton context={context} /> : null}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </div>
  );
}

function DelayMetricPanel({ label, value, tone = 'teal' }: { label: string; value: ReactNode; tone?: 'teal' | 'green' | 'orange' }) {
  const color = tone === 'green' ? '#1f8f45' : tone === 'orange' ? DELAY_ORANGE : DELAY_TEAL;
  return (
    <div className="flex h-full min-h-[116px] flex-col justify-between border border-[#cfd8ce] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.12)]">
      <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[#66736b]">{label}</div>
      <div className="text-[32px] font-black leading-none tracking-[-0.05em]" style={{ color }}>{value}</div>
    </div>
  );
}

function delayInsidePieLabel(props: any) {
  const { cx, cy, midAngle, innerRadius, outerRadius, value, percent } = props;
  if (!value) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * Math.PI / 180);
  const y = cy + radius * Math.sin(-midAngle * Math.PI / 180);
  return (
    <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-white text-[11px] font-black">
      {`${value} (${Math.round((percent || 0) * 100)}%)`}
    </text>
  );
}

function DelayBarChartPanel({ title, data, labelKey, valueKey, color = DELAY_GREEN, context, onBarClick }: { title: string; data: any[]; labelKey: string; valueKey: string; color?: string; context?: ChartAiContext; onBarClick?: (row: any) => void }) {
  return (
    <DelayPanel title={title} context={context} bodyClassName="p-3">
      {data.length === 0 ? (
        <div className="flex h-[230px] items-center justify-center text-sm font-bold text-[#7a857d]">No data</div>
      ) : (
        <div className="max-h-[292px] overflow-y-auto overflow-x-hidden pr-1">
          <div style={{ height: Math.max(210, data.length * 38) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 34, left: 8, bottom: 4 }} barCategoryGap="32%">
                <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="#dfe7dd" />
                <XAxis type="number" tick={{ fill: '#263033', fontSize: 10, fontWeight: 800 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey={labelKey} width={132} interval={0} axisLine={false} tickLine={false} tick={{ fill: '#263033', fontSize: 10, fontWeight: 800 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey={valueKey} fill={color} radius={[0, 5, 5, 0]} maxBarSize={18} className="cursor-pointer" onClick={onBarClick}>
                  <LabelList dataKey={valueKey} position="right" style={{ fill: '#263033', fontSize: 11, fontWeight: 900 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </DelayPanel>
  );
}

function DelayPiePanel({ title, data, context, onSliceClick }: { title: string; data: Array<{ name: string; value: number; color?: string }>; context?: ChartAiContext; onSliceClick?: (row: any) => void }) {
  const total = data.reduce((sum, row) => sum + row.value, 0);
  return (
    <DelayPanel title={title} context={context} bodyClassName="p-3">
      {data.length === 0 ? (
        <div className="flex min-h-[278px] items-center justify-center text-sm font-bold text-[#7a857d]">No data</div>
      ) : (
        <div className="grid min-h-[278px] grid-cols-1 gap-3 xl:grid-cols-[0.85fr_1fr]">
          <div className="h-[190px] xl:h-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} cx="50%" cy="50%" outerRadius={78} dataKey="value" nameKey="name" strokeWidth={0} label={delayInsidePieLabel} labelLine={false} onClick={onSliceClick}>
                  {data.map((entry, idx) => <Cell key={entry.name} fill={entry.color || ['#0f86c1', '#08ad6f', '#d5ec22', '#ff8a13', '#dc2626'][idx % 5]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 content-start gap-2">
            {data.map((item, idx) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <button key={item.name} type="button" onClick={() => onSliceClick?.(item)} className="grid min-h-[68px] grid-cols-[1fr_auto] gap-2 border border-[#d7dfd4] bg-[#fbfdf9] px-3 py-2 text-left">
                  <span className="min-w-0"><span className="mb-1 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#3b453f]"><span className="h-2.5 w-2.5" style={{ backgroundColor: item.color || ['#0f86c1', '#08ad6f', '#d5ec22', '#ff8a13', '#dc2626'][idx % 5] }} />{item.name}</span><span className="text-[22px] font-black tracking-[-0.04em] text-[#263033]">{item.value}</span></span>
                  <span className="self-end text-[14px] font-black text-[#66736b]">{pct}%</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </DelayPanel>
  );
}

function DelayBarListTable({ title, header, data, color = '#48ad4f', maxHeight = 300, context, onRowClick }: { title: string; header: string; data: Array<{ name: string; value: number }>; color?: string; maxHeight?: number; context?: ChartAiContext; onRowClick?: (row: { name: string; value: number }) => void }) {
  const max = Math.max(...data.map((row) => row.value), 1);
  return (
    <DelayPanel title={title} context={context} bodyClassName="overflow-hidden">
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="min-w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">{header}</th><th className="w-[44%] px-3 py-2 text-right font-black">Total</th></tr></thead>
          <tbody>{data.map((row) => <tr key={row.name} onClick={() => onRowClick?.(row)} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-semibold text-[#263033]"><p className="line-clamp-2">{row.name}</p></td><td className="px-3 py-2"><div className="flex items-center gap-2"><span className="w-7 text-right font-black text-[#263033]">{row.value}</span><span className="h-3 flex-1 bg-[#edf4eb]"><span className="block h-full" style={{ width: `${Math.max(8, (row.value / max) * 100)}%`, backgroundColor: color }} /></span></div></td></tr>)}</tbody>
        </table>
      </div>
    </DelayPanel>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">{label}</p>
      <p className="text-sm leading-7 text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const normalized = normalizeSeverityLevel(severity);
  const styleMap: Record<string, string> = {
    'TOP RISK': 'bg-[oklch(0.93_0.07_20_/_0.95)] text-[oklch(0.49_0.19_20)] border-[oklch(0.83_0.1_20_/_0.9)]',
    'HIGH RISK': 'bg-[oklch(0.95_0.08_55_/_0.95)] text-[oklch(0.48_0.17_55)] border-[oklch(0.86_0.1_55_/_0.9)]',
    'HIGH': 'bg-[oklch(0.96_0.08_75_/_0.95)] text-[oklch(0.47_0.15_75)] border-[oklch(0.88_0.09_75_/_0.9)]',
    'MEDIUM': 'bg-[oklch(0.95_0.06_245_/_0.95)] text-[oklch(0.44_0.15_245)] border-[oklch(0.86_0.08_245_/_0.9)]',
    'LOW': 'bg-[oklch(0.95_0.05_150_/_0.95)] text-[oklch(0.4_0.12_150)] border-[oklch(0.85_0.07_150_/_0.9)]',
    '-': 'bg-[oklch(0.96_0.01_250_/_0.95)] text-[oklch(0.48_0.02_250)] border-[oklch(0.88_0.02_250_/_0.9)]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] whitespace-nowrap ${styleMap[normalized] || styleMap['-']}`}
    >
      {normalized}
    </span>
  );
}

function getEvidenceLinks(report: Report) {
  const links = [
    ...((report.evidence_urls || []).filter(Boolean) as string[]),
    ...(report.evidence_url ? [report.evidence_url] : []),
  ].map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
  return Array.from(new Set(links));
}

function formatEvidenceLabel(link: string, index: number) {
  try {
    const url = new URL(link);
    if (url.hostname.includes('sharepoint')) return `SharePoint ${index + 1}`;
    return `${url.hostname.replace(/^www\./, '')} ${index + 1}`;
  } catch {
    return `Evidence ${index + 1}`;
  }
}

function DelayDetailReportTable({ data }: { data: Report[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const hasExpandedRows = Object.values(expandedIds).some(Boolean);

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  if (data.length === 0) {
    return <p className="text-xs text-[var(--text-muted)] text-center py-4">No delay-related data available</p>;
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white ${hasExpandedRows ? 'h-[32rem]' : 'h-[17.25rem]'}`}>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable_both-edges]">
        <table className="w-full min-w-[1160px] table-fixed border-collapse text-[10px] sm:text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-white">
              {['Date', 'Category', 'Branch', 'Airlines', 'Delay Code', 'Severity', 'Status', 'See Details'].map((label, index) => (
                <th
                  key={label}
                  className={`border ${DELAY_DETAIL_BORDER} px-2 py-2 text-left font-black text-[#1f2a2d] ${index === 0 ? 'w-[9%]' : ''} ${index === 1 ? 'w-[14%]' : ''} ${index === 2 ? 'w-[8%]' : ''} ${index === 3 ? 'w-[15%]' : ''} ${index === 4 ? 'w-[10%]' : ''} ${index === 5 ? 'w-[12%]' : ''} ${index === 6 ? 'w-[10%]' : ''} ${index === 7 ? 'w-[12%] text-right' : ''}`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, idx) => {
              const rowId = String(r.id || idx);
              const isExpanded = Boolean(expandedIds[rowId]);
              const eventDate = resolveEventDate(r);
              const date = eventDate
                ? eventDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '-';
              const branch = resolveBranch(r);
              const delayCode = resolveDelayCode(r);
              const category = resolveCategory(r);
              const airline = resolveAirline(r);
              const severityLevel = resolveSeverityLevel(r);
              return (
                <Fragment key={rowId}>
                  <tr className={isExpanded ? 'h-12 bg-[#e5f4e8]' : 'h-12 hover:bg-[#eef7ef]'}>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}>{date}</td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}><span className="block whitespace-normal break-words leading-tight">{category}</span></td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top font-bold text-[#24322a]`}>{branch}</td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}><span className="block whitespace-normal break-words leading-tight">{airline}</span></td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top font-bold text-[#333]`}>{delayCode}</td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top`}><SeverityBadge severity={severityLevel} /></td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 align-top`}><StatusBadge status={r.status} /></td>
                    <td className={`border ${DELAY_DETAIL_BORDER} px-2 py-1.5 text-right align-top`}>
                      <button type="button" onClick={() => toggleRow(rowId)} className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] transition ${isExpanded ? 'border-[#b9c9b6] bg-white text-[#3f4742]' : 'border-[#007073] bg-[#007073] text-white'}`}>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[#e5f4e8]">
                      <td colSpan={8} className={`border ${DELAY_DETAIL_BORDER} p-0`}>
                        <div className="border-y-2 border-r-2 border-[#007073] bg-[#edf8ef] p-3 shadow-[inset_6px_0_0_#007073]">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#9bcaa0] bg-white px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[9px] font-black uppercase tracking-[0.18em] text-[#007073]">
                                Expanded Details
                              </div>
                              <div className="mt-0.5 truncate text-[12px] font-black text-[#1f2a2d]">
                                {branch} / {airline} / {delayCode}
                              </div>
                            </div>
                            <span className="border border-[#d9911e] bg-[#fff8e6] px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#8a5a00]">
                              Delay Detail
                            </span>
                          </div>
                          <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-4">
                            <DetailBlock label="Report" value={readMappedValue(r, ['report', 'description'])} />
                            <DetailBlock label="Root Caused" value={readMappedValue(r, ['root_caused'], resolveIdentification(r))} />
                            <DetailBlock label="Action Taken" value={readMappedValue(r, ['action_taken'])} />
                            <DetailBlock label="Delay Code / Duration" value={`${delayCode} / ${resolveDelayDuration(r)}`} />
                            <DetailBlock label="Case Classification" value={resolveCaseClassification(r)} />
                            <DetailBlock label="Issue Caused" value={resolveIssueCause(r)} />
                            <DetailBlock label="Breakdown Caused" value={resolveBreakdownCause(r)} />
                            <DetailBlock label="Status / Severity" value={`${r.status || '-'} / ${severityLevel}`} />
                          </div>
                          <div className="mt-2">
                            <div className="border border-[#9bcaa0] bg-white p-3 shadow-[0_1px_0_rgba(0,112,115,0.12)]">
                              <div className="mb-2 flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.16em] text-[#007073]">
                                <span className="h-3 w-[3px] bg-[#d9911e]" aria-hidden="true" />
                                Evidence Links
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {(() => { const links = getEvidenceLinks(r); return links.length === 0 ? (
                                  <span className="border border-[#d7ded2] bg-[#fbfdf8] px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-[#61706a]">No evidence link</span>
                                ) : links.map((link, i) => (
                                  <a key={`${rowId}-evidence-${i}`} href={link} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[15rem] items-center gap-1.5 truncate border border-[#007073] bg-[#007073] px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.08em] text-white hover:bg-[#005f61]">
                                    <ExternalLink size={11} />
                                    <span className="truncate">{formatEvidenceLabel(link, i)}</span>
                                  </a>
                                )); })()}
                              </div>
                            </div>
                          </div>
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
      <div className="flex shrink-0 items-center justify-between border-t border-[#cfd8ce] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#687673]">
        {data.length} records
      </div>
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export function DelayCodeReportTab({ reports }: DelayCodeReportTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  const delayCodeReports = useMemo(() =>
    reports.filter(r => {
      return resolveDelayCode(r) !== '-';
    }),
  [reports]);

  const delayCodeDistribution = useMemo(() => {
    const bucket: Record<string, number> = {};
    delayCodeReports.forEach((report) => {
      const code = resolveDelayCode(report);
      if (code === '-') return;
      bucket[code] = (bucket[code] || 0) + 1;
    });

    const sorted = Object.entries(bucket)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    const visible = sorted.slice(0, 8);
    const remaining = sorted.slice(8).reduce((sum, item) => sum + item.value, 0);
    if (remaining > 0) {
      visible.push({ name: 'OTHERS', value: remaining });
    }
    return visible;
  }, [delayCodeReports]);

  const topDelayCodes = useMemo(() => {
    return [...delayCodeDistribution]
      .filter((item) => item.name !== 'OTHERS')
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [delayCodeDistribution]);

  const delayByBranch = useMemo(() => {
    const map: Record<string, number> = {};
    delayCodeReports.forEach((report) => {
      const branch = resolveBranch(report);
      map[branch] = (map[branch] || 0) + 1;
    });

    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 20);
  }, [delayCodeReports]);

  const delayByAirline = useMemo(() => {
    const map: Record<string, number> = {};
    delayCodeReports.forEach((report) => {
      const airline = resolveAirline(report);
      map[airline] = (map[airline] || 0) + 1;
    });

    return Object.entries(map)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 20);
  }, [delayCodeReports]);

  const delayMonthlyTrend = useMemo(() => {
    const map = new Map<string, { label: string; total: number; durationTotal: number; durationCount: number }>();

    delayCodeReports.forEach((report) => {
      const date = resolveEventDate(report);
      if (!date) return;
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = date.toLocaleString('en-US', { month: 'short', year: '2-digit' }).toUpperCase();

      if (!map.has(monthKey)) {
        map.set(monthKey, { label: monthLabel, total: 0, durationTotal: 0, durationCount: 0 });
      }

      const row = map.get(monthKey)!;
      row.total += 1;

      const duration = parseDurationMinutes(resolveDelayDuration(report));
      if (duration !== null) {
        row.durationTotal += duration;
        row.durationCount += 1;
      }
    });

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, value]) => ({
        key,
        month: value.label,
        total: value.total,
        avgDuration: value.durationCount > 0 ? Number((value.durationTotal / value.durationCount).toFixed(1)) : 0,
      }));
  }, [delayCodeReports]);

  const delayByCategoryPivot = useMemo(() => {
    const categorySet = new Set<string>();
    const matrix = new Map<string, Record<string, number>>();

    delayCodeReports.forEach((report) => {
      const code = resolveDelayCode(report);
      const category = resolveCategory(report);
      categorySet.add(category);

      if (!matrix.has(code)) matrix.set(code, {});
      const row = matrix.get(code)!;
      row[category] = (row[category] || 0) + 1;
    });

    const categories = Array.from(categorySet).sort((a, b) => a.localeCompare(b));
    const rows = Array.from(matrix.entries())
      .map(([code, values]) => {
        const total = Object.values(values).reduce((sum, value) => sum + value, 0);
        return { code, values, total };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 12);

    const maxByCategory: Record<string, number> = {};
    categories.forEach((category) => {
      maxByCategory[category] = Math.max(1, ...rows.map((row) => row.values[category] || 0));
    });

    return { categories, rows, maxByCategory };
  }, [delayCodeReports]);

  const severityReports = useMemo(() =>
    reports.filter(r => {
      const sev = resolveSeverityLevel(r);
      return sev !== '' && sev !== '#N/A' && sev !== '-';
    }),
  [reports]);

  const severityDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    severityReports.forEach(r => {
      const sev = resolveSeverityLevel(r);
      if (sev) counts[sev] = (counts[sev] || 0) + 1;
    });
    const colorMap: Record<string, string> = {
      'TOP RISK': '#dc2626',
      'HIGH RISK': '#ea580c',
      'HIGH': '#f59e0b',
      'MEDIUM': '#2563eb',
      'LOW': '#10b981',
    };
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value, color: colorMap[name] || '#94a3b8' }))
      .sort((a, b) => b.value - a.value);
  }, [severityReports]);

  const severityByBranch = useMemo(() => {
    const map: Record<string, number> = {};
    severityReports.forEach(r => {
      const branch = String(r.stations?.code || r.branch || r.station_code || 'Unknown').trim() || 'Unknown';
      map[branch] = (map[branch] || 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [severityReports]);

  const severityByAirline = useMemo(() => {
    const map: Record<string, number> = {};
    severityReports.forEach(r => {
      const airline = resolveAirline(r);
      map[airline] = (map[airline] || 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [severityReports]);

  const severityByCategory = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    severityReports.forEach(r => {
      const cat = String(r.category || r.main_category || 'Unknown').trim();
      const sev = resolveSeverityLevel(r);
      if (!map[cat]) map[cat] = {};
      map[cat][sev] = (map[cat][sev] || 0) + 1;
    });
    return Object.entries(map)
      .map(([category, sevs]) => ({ category, ...sevs, total: Object.values(sevs).reduce((s, v) => s + v, 0) }))
      .sort((a, b) => b.total - a.total);
  }, [severityReports]);

  const sortedSeverityReports = useMemo(() =>
    [...severityReports].sort((a, b) => {
      const dA = resolveEventDate(a)?.getTime() || 0;
      const dB = resolveEventDate(b)?.getTime() || 0;
      return dB - dA;
    }),
  [severityReports]);

  const archiveReports = useMemo(() => {
    const merged = [...delayCodeReports, ...sortedSeverityReports];
    const deduped = new Map<string, Report>();

    merged.forEach((report, index) => {
      const key = String(report.id || `row-${index}`);
      if (!deduped.has(key)) {
        deduped.set(key, report);
      }
    });

    return Array.from(deduped.values()).sort((a, b) => {
      const dA = resolveEventDate(a)?.getTime() || 0;
      const dB = resolveEventDate(b)?.getTime() || 0;
      return dB - dA;
    });
  }, [delayCodeReports, sortedSeverityReports]);

  if (reports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <BarChart3 className="w-12 h-12 text-[var(--text-muted)] opacity-30 mb-4" />
        <p className="text-sm font-medium text-[var(--text-muted)]">Tidak ada data untuk periode ini</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-10">
      <DelaySection title="DELAY CODE REPORT">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <DelayMetricPanel label="Total Reports" value={reports.length} />
          <DelayMetricPanel label="With Delay Code" value={delayCodeReports.length} tone="green" />
          <DelayMetricPanel label="Delay Coverage" value={`${reports.length > 0 ? ((delayCodeReports.length / reports.length) * 100).toFixed(1) : 0}%`} tone="orange" />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <DelayPiePanel
            title="Delay Code Distribution"
            data={delayCodeDistribution.map((item, index) => ({ ...item, color: ['#0f86c1', '#08ad6f', '#d5ec22', '#ff8a13'][index % 4] }))}
            context={delayAiContext('Delay Code Distribution', 'pie', delayCodeDistribution)}
            onSliceClick={(data: any) => {
              if (!data?.name) return;
              const filtered = delayCodeReports.filter((report) => resolveDelayCode(report) === data.name);
              openDrilldown(filtered, `Delay Code: ${data.name}`);
            }}
          />
          <DelayBarListTable
            title="Top Delay Codes"
            header="Delay Code"
            data={topDelayCodes}
            context={delayAiContext('Top Delay Codes', 'bar_list_table', topDelayCodes)}
            maxHeight={328}
            onRowClick={(item) => openDrilldown(delayCodeReports.filter((report) => resolveDelayCode(report) === item.name), `Top Delay Code: ${item.name}`)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <DelayBarChartPanel
            title="Monthly Delay Trend"
            data={delayMonthlyTrend}
            labelKey="month"
            valueKey="total"
            color="#08ad6f"
            context={delayAiContext('Monthly Delay Trend', 'monthly_bar', delayMonthlyTrend)}
            onBarClick={(data: any) => {
              if (!data?.key) return;
              openDrilldown(delayCodeReports.filter((report) => {
                const date = resolveEventDate(report);
                return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` === data.key : false;
              }), `Monthly Delay: ${data.month}`);
            }}
          />
          <DelayBarChartPanel title="Delay by Branch" data={delayByBranch} labelKey="name" valueKey="value" color="#48ad4f" context={delayAiContext('Delay by Branch', 'branch_bar', delayByBranch)} onBarClick={(item: any) => openDrilldown(delayCodeReports.filter((report) => resolveBranch(report) === item.name), `Delay by Branch: ${item.name}`)} />
          <DelayBarChartPanel title="Delay by Airlines" data={delayByAirline} labelKey="name" valueKey="value" color="#0f86c1" context={delayAiContext('Delay by Airlines', 'airline_bar', delayByAirline)} onBarClick={(item: any) => openDrilldown(delayCodeReports.filter((report) => resolveAirline(report) === item.name), `Delay by Airlines: ${item.name}`)} />
        </div>

        <DelayPanel title="Delay Code x Report Category" context={delayAiContext('Delay Code x Report Category', 'pivot_table', delayByCategoryPivot)} bodyClassName="overflow-hidden">
          <div className="max-h-[300px] overflow-auto">
            <table className="min-w-full border-collapse text-[12px]">
              <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Delay Code</th>{delayByCategoryPivot.categories.map((category) => <th key={category} className="px-3 py-2 text-center font-black">{category}</th>)}<th className="px-3 py-2 text-center font-black">Total</th></tr></thead>
              <tbody>{delayByCategoryPivot.rows.map((row) => <tr key={row.code} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-black text-[#263033]">{row.code}</td>{delayByCategoryPivot.categories.map((category) => { const value = row.values[category] || 0; const tone = heatColor(value, delayByCategoryPivot.maxByCategory[category]); return <td key={`${row.code}-${category}`} className="px-3 py-2 text-center font-bold" style={{ backgroundColor: tone.bg, color: tone.fg }}>{value || '-'}</td>; })}<td className="px-3 py-2 text-center font-black text-[#263033]">{row.total}</td></tr>)}</tbody>
            </table>
          </div>
        </DelayPanel>
      </DelaySection>

      <DelaySection title="SEVERITY LEVEL ANALYSIS">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <DelayPiePanel
            title="Severity Distribution"
            data={severityDistribution}
            context={delayAiContext('Severity Distribution', 'pie', severityDistribution)}
            onSliceClick={(data: any) => {
              if (!data?.name) return;
              openDrilldown(severityReports.filter((report) => resolveSeverityLevel(report) === data.name), `Severity: ${data.name}`);
            }}
          />
          <DelayBarListTable title="Severity by Branch" header="Branch" data={severityByBranch} context={delayAiContext('Severity by Branch', 'bar_list_table', severityByBranch)} maxHeight={328} onRowClick={(item) => openDrilldown(severityReports.filter((report) => String(report.stations?.code || report.branch || report.station_code || 'Unknown').trim() === item.name), `Severity by Branch: ${item.name}`)} />
          <DelayBarListTable title="Severity by Airlines" header="Airlines" data={severityByAirline} color="#0f86c1" context={delayAiContext('Severity by Airlines', 'bar_list_table', severityByAirline)} maxHeight={328} onRowClick={(item) => openDrilldown(severityReports.filter((report) => resolveAirline(report) === item.name), `Severity by Airline: ${item.name}`)} />
        </div>

        <DelayPanel title="Severity by Report Category" context={delayAiContext('Severity by Report Category', 'pivot_table', severityByCategory)} bodyClassName="overflow-hidden">
          {severityByCategory.length === 0 ? (
            <div className="flex h-[180px] items-center justify-center text-sm font-bold text-[#7a857d]">No data</div>
          ) : (() => {
            const allSeverities = new Set<string>();
            severityByCategory.forEach((row) => Object.keys(row).forEach((key) => { if (key !== 'category' && key !== 'total') allSeverities.add(key); }));
            const sevColumns = Array.from(allSeverities).sort();
            const maxTotal = Math.max(...severityByCategory.map((row) => row.total), 1);
            const sevMaxes: Record<string, number> = {};
            sevColumns.forEach((sev) => { sevMaxes[sev] = Math.max(...severityByCategory.map((row) => (row[sev] as number) || 0), 1); });
            return (
              <div className="max-h-[300px] overflow-auto">
                <table className="min-w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Category</th>{sevColumns.map((sev) => <th key={sev} className="px-3 py-2 text-center font-black">{sev}</th>)}<th className="px-3 py-2 text-center font-black">Total</th></tr></thead>
                  <tbody>{severityByCategory.map((row) => { const tC = heatColor(row.total, maxTotal); return <tr key={row.category} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-black text-[#263033]">{row.category}</td>{sevColumns.map((sev) => { const value = (row[sev] as number) || 0; const tone = heatColor(value, sevMaxes[sev]); return <td key={sev} className="px-3 py-2 text-center font-bold" style={{ backgroundColor: tone.bg, color: tone.fg }}>{value || '-'}</td>; })}<td className="px-3 py-2 text-center font-black" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td></tr>; })}</tbody>
                </table>
              </div>
            );
          })()}
        </DelayPanel>
      </DelaySection>

      <DelaySection title="DELAY CODE & SEVERITY DETAIL ARCHIVE">
        <DelayPanel title="Delay Code & Severity Records" context={delayAiContext('Delay Code & Severity Records', 'detail_table', archiveReports.slice(0, 20))} bodyClassName="p-3">
          <DelayDetailReportTable data={archiveReports} />
        </DelayPanel>
      </DelaySection>
      {DrilldownRenderer()}
    </div>
  );
}
