'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart, Bar, Cell, LabelList, CartesianGrid, XAxis, YAxis, Tooltip,
  PieChart, Pie,
} from 'recharts';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import type { Report } from '@/types';
import {
  CustomTooltip,
  ResponsiveContainer,
  heatColor,
  StatusBadge,
} from './shared/chart-ui';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { ChartAiAnalysisButton, type ChartAiContext } from '@/components/dashboard/ai/ChartAiAnalysisButton';
import { SectionAiSummaryInsightButton } from '@/components/dashboard/ai/SectionAiSummaryInsightButton';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface CaseReportByAreaAirlineItem {
  name: string;
  terminal: number;
  apron: number;
  general: number;
  total: number;
}

interface CaseReportByAreaBranchItem {
  branch: string;
  airlines: CaseReportByAreaAirlineItem[];
  totalTerminal: number;
  totalApron: number;
  totalGeneral: number;
  grandTotal: number;
}

// ── Local Sub-Components ─────────────────────────────────────────────────────

const DETAIL_PAGE_SIZE = 10;

type AiFeatureHint =
  | 'forecasting'
  | 'seasonality'
  | 'subcategory'
  | 'rootCause'
  | 'riskScoring'
  | 'summarization'
  | 'similaritySearch'
  | 'actionRecommendation';

function cgoFeatureHints(title: string): AiFeatureHint[] {
  const normalized = title.toLowerCase();
  if (normalized.includes('monthly')) return ['forecasting', 'seasonality', 'summarization'];
  if (normalized.includes('airline')) return ['riskScoring', 'summarization', 'actionRecommendation'];
  if (normalized.includes('branch')) return ['riskScoring', 'summarization', 'actionRecommendation'];
  if (normalized.includes('evidence')) return ['summarization', 'actionRecommendation'];
  if (normalized.includes('area')) return ['riskScoring', 'rootCause', 'actionRecommendation'];
  if (normalized.includes('root') || normalized.includes('detail')) return ['rootCause', 'riskScoring', 'similaritySearch', 'actionRecommendation'];
  if (normalized.includes('category')) return ['subcategory', 'riskScoring', 'actionRecommendation'];
  return ['summarization'];
}

function cgoAiContext(chartTitle: string, chartType: string, chartData: unknown): ChartAiContext {
  return {
    section: 'CGO Cargo Report',
    chartTitle,
    chartType,
    chartData,
    featureHints: cgoFeatureHints(chartTitle),
  };
}

const CGO_PANEL_FRAME = 'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const CGO_GREEN = '#08ad6f';
const CGO_TABLE_VIEWPORT = 'h-[244px] overflow-auto';
const CGO_DETAIL_BORDER = 'border-[#8a8a8a]';

function CgoSection({ title, children }: { title: string; children: ReactNode }) {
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

function CgoPanel({
  title,
  children,
  className = '',
  bodyClassName = '',
  context,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  context?: ChartAiContext;
}) {
  return (
    <div className={`${CGO_PANEL_FRAME} ${className}`}>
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

function cgoInsidePieLabel(props: any) {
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

function CgoBarChartPanel({
  title,
  data,
  labelKey,
  valueKey,
  color = CGO_GREEN,
  context,
  onBarClick,
}: {
  title: string;
  data: any[];
  labelKey: string;
  valueKey: string;
  color?: string;
  context: ChartAiContext;
  onBarClick?: (row: any) => void;
}) {
  return (
    <CgoPanel title={title} context={context} bodyClassName="p-3">
      {data.length === 0 ? (
        <div className="flex h-[230px] items-center justify-center text-sm font-bold text-[#7a857d]">No data</div>
      ) : (
        <div className="max-h-[290px] overflow-y-auto overflow-x-hidden pr-1">
          <div style={{ height: Math.max(210, data.length * 38) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 34, left: 8, bottom: 4 }} barCategoryGap="32%">
                <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="#dfe7dd" />
                <XAxis type="number" tick={{ fill: '#263033', fontSize: 10, fontWeight: 800 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey={labelKey} width={118} interval={0} axisLine={false} tickLine={false} tick={{ fill: '#263033', fontSize: 10, fontWeight: 800 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey={valueKey} fill={color} radius={[0, 5, 5, 0]} maxBarSize={18} className="cursor-pointer" onClick={onBarClick}>
                  <LabelList dataKey={valueKey} position="right" style={{ fill: '#263033', fontSize: 11, fontWeight: 900 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </CgoPanel>
  );
}

function CgoPiePanel({
  title,
  data,
  context,
  onSliceClick,
}: {
  title: string;
  data: Array<{ name: string; value: number; color?: string }>;
  context: ChartAiContext;
  onSliceClick?: (row: any) => void;
}) {
  const total = data.reduce((sum, row) => sum + row.value, 0);
  return (
    <CgoPanel title={title} context={context} bodyClassName="p-3">
      {data.length === 0 ? (
        <div className="flex min-h-[278px] items-center justify-center text-sm font-bold text-[#7a857d]">No data</div>
      ) : (
        <div className="grid min-h-[278px] grid-cols-1 gap-3 xl:grid-cols-[0.85fr_1fr]">
          <div className="h-[190px] xl:h-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} cx="50%" cy="50%" outerRadius={78} dataKey="value" nameKey="name" strokeWidth={0} label={cgoInsidePieLabel} labelLine={false} onClick={onSliceClick}>
                  {data.map((entry, idx) => <Cell key={entry.name} fill={entry.color || ['#0f86c1', '#08ad6f', '#d5ec22', '#ff8a13'][idx % 4]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid content-start gap-2">
            {data.map((item, idx) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <button key={item.name} type="button" onClick={() => onSliceClick?.(item)} className="grid grid-cols-[1fr_auto] gap-3 border border-[#d7dfd4] bg-[#fbfdf9] px-3 py-2 text-left">
                  <span className="min-w-0">
                    <span className="mb-1 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#3b453f]"><span className="h-2.5 w-2.5" style={{ backgroundColor: item.color || ['#0f86c1', '#08ad6f', '#d5ec22', '#ff8a13'][idx % 4] }} />{item.name}</span>
                    <span className="text-[22px] font-black tracking-[-0.04em] text-[#263033]">{item.value}</span>
                  </span>
                  <span className="self-end text-[14px] font-black text-[#66736b]">{pct}%</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </CgoPanel>
  );
}

function CgoBarListTable({
  title,
  header,
  data,
  context,
  color = '#48ad4f',
  maxHeight = 300,
  onRowClick,
}: {
  title: string;
  header: string;
  data: Array<{ name: string; value: number }>;
  context: ChartAiContext;
  color?: string;
  maxHeight?: number;
  onRowClick?: (row: { name: string; value: number }) => void;
}) {
  const max = Math.max(...data.map((row) => row.value), 1);
  return (
    <CgoPanel title={title} context={context} bodyClassName="overflow-hidden">
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="min-w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-[#79c77b] text-[#17231c]">
              <th className="px-3 py-2 text-left font-black">{header}</th>
              <th className="w-[44%] px-3 py-2 text-right font-black">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.name} onClick={() => onRowClick?.(row)} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]">
                <td className="px-3 py-2 font-semibold text-[#263033]"><p className="line-clamp-2">{row.name}</p></td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-7 text-right font-black text-[#263033]">{row.value}</span>
                    <span className="h-3 flex-1 bg-[#edf4eb]"><span className="block h-full" style={{ width: `${Math.max(8, (row.value / max) * 100)}%`, backgroundColor: color }} /></span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CgoPanel>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-[#d7dfd4] bg-[#fbfdf9] p-3">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.18em] text-[#66736b]">
        {label}
      </p>
      <p className="text-sm leading-6 text-[#263033]">{value}</p>
    </div>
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

function CGODetailReportTable({ data }: { data: Report[] }) {
  const [page, setPage] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const hasExpandedRows = Object.values(expandedIds).some(Boolean);
  const totalPages = Math.max(1, Math.ceil(data.length / DETAIL_PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = data.slice(safePage * DETAIL_PAGE_SIZE, safePage * DETAIL_PAGE_SIZE + DETAIL_PAGE_SIZE);
  const startIdx = data.length === 0 ? 0 : safePage * DETAIL_PAGE_SIZE + 1;
  const endIdx = Math.min(data.length, safePage * DETAIL_PAGE_SIZE + pageItems.length);

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  if (data.length === 0) {
    return <p className="text-xs text-[var(--text-muted)] text-center py-4">No data available</p>;
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white ${hasExpandedRows ? 'h-[32rem]' : 'h-[17.25rem]'}`}>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable_both-edges]">
        <table className="w-full min-w-[1180px] table-fixed border-collapse text-[10px] sm:text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-white">
              {['Date', 'Category', 'Branch', 'Airlines', 'Flight', 'Case Classification', 'Root Caused', 'Status', 'See Details'].map((label, index) => (
                <th
                  key={label}
                  className={`border ${CGO_DETAIL_BORDER} px-2 py-2 text-left font-black text-[#1f2a2d] ${index === 0 ? 'w-[8%]' : ''} ${index === 1 ? 'w-[9%]' : ''} ${index === 2 ? 'w-[7%]' : ''} ${index === 3 ? 'w-[12%]' : ''} ${index === 4 ? 'w-[7%]' : ''} ${index === 5 ? 'w-[17%]' : ''} ${index === 6 ? 'w-[25%]' : ''} ${index === 7 ? 'w-[7%]' : ''} ${index === 8 ? 'w-[8%] text-right' : ''}`}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageItems.map((r, idx) => {
              const rowId = String(r.id || idx);
              const isExpanded = Boolean(expandedIds[rowId]);
              const date = r.date_of_event
                ? new Date(r.date_of_event).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '-';
              const branch = r.stations?.code || r.branch || '-';

              return (
                <Fragment key={rowId}>
                  <tr className={isExpanded ? 'h-12 bg-[#e5f4e8]' : 'h-12 hover:bg-[#eef7ef]'}>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}>{date}</td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}>{r.category || r.main_category || '-'}</td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top font-bold text-[#24322a]`}>{branch}</td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}><span className="block whitespace-normal break-words leading-tight">{r.airlines || '-'}</span></td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}>{(r as any).flight_number || (r as any).flight || '-'}</td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}><span className="block whitespace-normal break-words leading-tight">{r.case_classification || '-'}</span></td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top text-[#333]`}>
                      <span className="block whitespace-normal break-words leading-tight">{(r as any).root_caused || (r as any).identification_of_root || '-'}</span>
                    </td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 align-top`}><StatusBadge status={r.status} /></td>
                    <td className={`border ${CGO_DETAIL_BORDER} px-2 py-1.5 text-right align-top`}>
                      <button
                        type="button"
                        onClick={() => toggleRow(rowId)}
                        className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[10px] font-black uppercase tracking-[0.12em] transition ${
                          isExpanded
                            ? 'border-[#b9c9b6] bg-white text-[#3f4742]'
                            : 'border-[#007073] bg-[#007073] text-white'
                        }`}
                      >
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'See Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[#e5f4e8]">
                      <td colSpan={9} className={`border ${CGO_DETAIL_BORDER} p-0`}>
                        <div className="border-y-2 border-r-2 border-[#007073] bg-[#edf8ef] p-3 shadow-[inset_6px_0_0_#007073]">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#9bcaa0] bg-white px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[9px] font-black uppercase tracking-[0.18em] text-[#007073]">
                                Expanded Details
                              </div>
                              <div className="mt-0.5 truncate text-[12px] font-black text-[#1f2a2d]">
                                {branch} / {r.airlines || '-'}
                              </div>
                            </div>
                            <span className="border border-[#d9911e] bg-[#fff8e6] px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#8a5a00]">
                              CGO Detail
                            </span>
                          </div>
                          <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-4">
                            <DetailBlock label="Report / Description" value={(r as any).description || (r as any).report || '-'} />
                            <DetailBlock label="Root Caused" value={(r as any).root_caused || (r as any).identification_of_root || (r as any).root_cause || '-'} />
                            <DetailBlock label="Action Taken" value={(r as any).action_taken || '-'} />
                            <DetailBlock label="Preventive Action" value={(r as any).preventive_action || '-'} />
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
        <span>{startIdx}-{endIdx} of {data.length}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(0, current - 1))}
            disabled={safePage === 0}
            className="inline-flex h-7 w-7 items-center justify-center border border-[#cfd8ce] bg-white text-[#263033] disabled:opacity-35"
          >
            <ChevronLeft size={12} />
          </button>
          <span className="min-w-[4rem] text-center">{safePage + 1}/{totalPages}</span>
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
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

interface CgoCargoReportTabProps {
  reports: Report[];
}

export function CgoCargoReportTab({ reports }: CgoCargoReportTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  // ── CGO Data Filtering ───────────────────────────────────────────────────
  const cgoReports = useMemo(() =>
    reports.filter(r => r.source_sheet === 'CGO'),
  [reports]);

  // ── Chart Data ───────────────────────────────────────────────────────────

  const cgoCaseCategoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    cgoReports.forEach(r => {
      const cat = r.category || r.main_category || 'Unknown';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const colorMap: Record<string, string> = {
      Complaint: '#2563eb',
      Irregularity: '#f59e0b',
      Compliment: '#10b981',
    };
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value, color: colorMap[name] || '#94a3b8' }))
      .sort((a, b) => b.value - a.value);
  }, [cgoReports]);

  const cgoBranchData = useMemo(() => {
    const counts: Record<string, number> = {};
    cgoReports.forEach(r => {
      const branch = r.stations?.code || r.branch || r.station_code || 'Unknown';
      counts[branch] = (counts[branch] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([branch, count]) => ({ branch, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [cgoReports]);

  const cgoAirlinesData = useMemo(() => {
    const counts: Record<string, number> = {};
    cgoReports.forEach(r => {
      const airline = (r.airlines || (r as any).airline || 'Unknown').trim() || 'Unknown';
      counts[airline] = (counts[airline] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([airline, count]) => ({ airline, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [cgoReports]);

  const cgoMonthlyData = useMemo(() => {
    const counts: Record<string, { count: number; date: Date }> = {};
    cgoReports.forEach(r => {
      const raw = r.date_of_event || r.event_date || r.created_at;
      if (!raw) return;
      const d = new Date(raw);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!counts[key]) counts[key] = { count: 0, date: d };
      counts[key].count++;
    });
    return Object.entries(counts)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 12)
      .map(([k, v]) => ({
        key: k,
        month: v.date.toLocaleString('en-US', { month: 'short', year: '2-digit' }),
        count: v.count,
      }));
  }, [cgoReports]);

  const cgoPivotByBranch = useMemo(() => {
    const map: Record<string, { complaint: number; irregularity: number; compliment: number }> = {};
    cgoReports.forEach(r => {
      const branch = r.stations?.code || r.branch || r.station_code || 'Unknown';
      if (!map[branch]) map[branch] = { complaint: 0, irregularity: 0, compliment: 0 };
      const cat = (r.category || r.main_category || '').toLowerCase();
      if (cat === 'complaint') map[branch].complaint++;
      else if (cat === 'irregularity') map[branch].irregularity++;
      else if (cat === 'compliment') map[branch].compliment++;
    });
    return Object.entries(map)
      .map(([branch, d]) => ({ branch, ...d, total: d.complaint + d.irregularity + d.compliment }))
      .sort((a, b) => b.total - a.total);
  }, [cgoReports]);

  const cgoPivotByAirlines = useMemo(() => {
    const map: Record<string, { complaint: number; irregularity: number; compliment: number }> = {};
    cgoReports.forEach(r => {
      const airline = ((r.airlines || (r as any).airline || 'Unknown') as string).trim() || 'Unknown';
      if (!map[airline]) map[airline] = { complaint: 0, irregularity: 0, compliment: 0 };
      const cat = (r.category || r.main_category || '').toLowerCase();
      if (cat === 'complaint') map[airline].complaint++;
      else if (cat === 'irregularity') map[airline].irregularity++;
      else if (cat === 'compliment') map[airline].compliment++;
    });
    return Object.entries(map)
      .map(([airline, d]) => ({ airline, ...d, total: d.complaint + d.irregularity + d.compliment }))
      .sort((a, b) => b.total - a.total);
  }, [cgoReports]);

  const cgoApronAreaCategoryData = useMemo(() => {
    const map: Record<string, number> = {};
    cgoReports.forEach((r) => {
      const cat = String((r as any).apron_area_category || '').trim();
      if (cat) map[cat] = (map[cat] || 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [cgoReports]);

  const cgoCaseReportByArea = useMemo((): CaseReportByAreaBranchItem[] => {
    const branchMap: Record<string, Record<string, { terminal: number; apron: number; general: number }>> = {};
    const normalize = (v: any) => (typeof v === 'string' ? v.trim() : String(v || '')).trim();
    const getBranch = (r: any) => normalize(r.branch || r.stations?.code || r.station_code || 'Unknown') || 'Unknown';
    const getAirline = (r: any) => normalize(r.airlines || r.airline || 'Unknown') || 'Unknown';
    const getAreaKey = (r: any): 'terminal' | 'apron' | 'general' | null => {
      if (r?.terminal_area_category && String(r.terminal_area_category).trim()) return 'terminal';
      if (r?.apron_area_category && String(r.apron_area_category).trim()) return 'apron';
      if (r?.general_category && String(r.general_category).trim()) return 'general';
      const raw = normalize(r.area).toLowerCase();
      if (raw.includes('terminal')) return 'terminal';
      if (raw.includes('apron')) return 'apron';
      if (raw.includes('general')) return 'general';
      return null;
    };
    cgoReports.forEach((r) => {
      const branch = getBranch(r);
      const airline = getAirline(r);
      const k = getAreaKey(r);
      if (!branchMap[branch]) branchMap[branch] = {};
      if (!branchMap[branch][airline]) branchMap[branch][airline] = { terminal: 0, apron: 0, general: 0 };
      if (k) branchMap[branch][airline][k]++;
    });
    return Object.entries(branchMap)
      .map(([branch, airlineData]) => {
        const airlines: CaseReportByAreaAirlineItem[] = Object.entries(airlineData)
          .map(([name, counts]) => ({ name, ...counts, total: counts.terminal + counts.apron + counts.general }))
          .sort((a, b) => b.total - a.total);
        return {
          branch,
          airlines,
          totalTerminal: airlines.reduce((s, a) => s + a.terminal, 0),
          totalApron: airlines.reduce((s, a) => s + a.apron, 0),
          totalGeneral: airlines.reduce((s, a) => s + a.general, 0),
          grandTotal: airlines.reduce((s, a) => s + a.total, 0),
        };
      })
      .sort((a, b) => b.grandTotal - a.grandTotal);
  }, [cgoReports]);

  const cgoRootCauseRows = useMemo(() => {
    const map = new Map<string, { branch: string; airlines: string; area: string; category: string; root: string; total: number }>();
    cgoReports.forEach((report) => {
      const row = {
        branch: String(report.stations?.code || report.branch || '-').trim() || '-',
        airlines: String(report.airlines || report.airline || '-').trim() || '-',
        area: report.terminal_area_category ? 'Terminal Area' : report.apron_area_category ? 'Apron Area' : report.general_category ? 'General Service' : String(report.area || '-'),
        category: String(report.terminal_area_category || report.apron_area_category || report.general_category || report.remarks_case || report.case_classification || '-').trim() || '-',
        root: String(report.root_caused || report.identification_of_root || report.root_cause || '-').trim() || '-',
      };
      if (row.category === '-' && row.root === '-') return;
      const key = `${row.branch}|${row.airlines}|${row.area}|${row.category}|${row.root}`;
      const current = map.get(key) || { ...row, total: 0 };
      current.total += 1;
      map.set(key, current);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [cgoReports]);

  const sortedCgoReports = useMemo(() =>
    [...cgoReports].sort((a, b) => {
      const dA = a.date_of_event ? new Date(a.date_of_event).getTime() : 0;
      const dB = b.date_of_event ? new Date(b.date_of_event).getTime() : 0;
      return dB - dA;
    }),
  [cgoReports]);
  const sectionAiContext = useMemo(() => ({
    section: 'CGO Cargo Report',
    title: 'CGO Cargo Report',
    chartType: 'section_cgo_cargo_report',
    chartData: [
      ...cgoMonthlyData.map((row) => ({ label: `Monthly ${row.month}`, value: row.count })),
      ...cgoCaseCategoryData.map((row) => ({ label: `Category ${row.name}`, value: row.value })),
      ...cgoAirlinesData.slice(0, 12).map((row) => ({ label: `Airline ${row.airline}`, value: row.count })),
      ...cgoBranchData.slice(0, 12).map((row) => ({ label: `Branch ${row.branch}`, value: row.count })),
      ...cgoApronAreaCategoryData.slice(0, 12).map((row) => ({ label: `Apron ${row.name}`, value: row.value })),
      ...cgoRootCauseRows.slice(0, 12).map((row) => ({ label: `Root ${row.branch} / ${row.airlines}`, value: row.total, secondary: `${row.category} - ${row.root}` })),
    ],
    featureHints: ['forecasting', 'seasonality', 'rootCause', 'riskScoring', 'summarization', 'actionRecommendation'],
  }), [cgoAirlinesData, cgoApronAreaCategoryData, cgoBranchData, cgoCaseCategoryData, cgoMonthlyData, cgoRootCauseRows]);

  // ── Empty State ──────────────────────────────────────────────────────────
  if (cgoReports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <BarChart3 className="w-12 h-12 text-[var(--text-muted)] opacity-30 mb-4" />
        <p className="text-sm font-medium text-[var(--text-muted)]">No CGO data for this period</p>
        <p className="text-xs text-[var(--text-muted)] opacity-60 mt-1">Try changing the filter or time period</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-10">
      <div className="flex flex-col gap-3 border-t border-[#d6ddd4] pt-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-11 w-1.5 bg-[var(--brand-emerald-700)]" aria-hidden="true" />
          <span className="h-11 w-1.5 bg-[#e49418]" aria-hidden="true" />
          <h2 className="min-w-0 text-[28px] font-black leading-tight tracking-[-0.04em] text-[#006b70] md:text-[34px]">
            CGO Cargo Report
          </h2>
        </div>
        <SectionAiSummaryInsightButton context={sectionAiContext} />
      </div>

      <CgoSection title="CGO CARGO REPORT">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CgoBarChartPanel
            title="Monthly Report"
            data={cgoMonthlyData}
            labelKey="month"
            valueKey="count"
            color="#08ad6f"
            context={cgoAiContext('Monthly Report', 'monthly_bar', cgoMonthlyData)}
            onBarClick={(data: any) => {
              if (!data || !data.key) return;
              const filtered = cgoReports.filter((r) => {
                const raw = r.date_of_event || r.event_date || r.created_at;
                if (!raw) return false;
                const d = new Date(raw);
                if (isNaN(d.getTime())) return false;
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === data.key;
              });
              openDrilldown(filtered, `Monthly: ${data.month}`);
            }}
          />
          <CgoPiePanel
            title="Report Category"
            data={cgoCaseCategoryData}
            context={cgoAiContext('Report Category', 'pie', cgoCaseCategoryData)}
            onSliceClick={(data: any) => {
              if (!data || !data.name) return;
              const filtered = cgoReports.filter((r) => (r.category || r.main_category || 'Unknown') === data.name);
              openDrilldown(filtered, `Category: ${data.name}`);
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CgoBarChartPanel
            title="Airlines Report"
            data={cgoAirlinesData}
            labelKey="airline"
            valueKey="count"
            color="#0f86c1"
            context={cgoAiContext('Airlines Report', 'airline_bar', cgoAirlinesData)}
            onBarClick={(data: any) => {
              if (!data || !data.airline) return;
              const filtered = cgoReports.filter((r) => String(r.airlines || r.airline || 'Unknown').trim() === data.airline);
              openDrilldown(filtered, `Airline: ${data.airline}`);
            }}
          />
          <CgoBarChartPanel
            title="Branch Reporting"
            data={cgoBranchData}
            labelKey="branch"
            valueKey="count"
            color="#48ad4f"
            context={cgoAiContext('Branch Reporting', 'branch_bar', cgoBranchData)}
            onBarClick={(data: any) => {
              if (!data || !data.branch) return;
              const filtered = cgoReports.filter((r) => (r.stations?.code || r.branch || r.station_code || 'Unknown') === data.branch);
              openDrilldown(filtered, `Branch: ${data.branch}`);
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CgoPanel title="Case Category by Branch" context={cgoAiContext('Case Category by Branch', 'branch_category_heatmap', cgoPivotByBranch)} bodyClassName="overflow-hidden">
            {(() => {
              const maxC = Math.max(...cgoPivotByBranch.map((row) => row.complaint), 1);
              const maxI = Math.max(...cgoPivotByBranch.map((row) => row.irregularity), 1);
              const maxCo = Math.max(...cgoPivotByBranch.map((row) => row.compliment), 1);
              const maxTot = Math.max(...cgoPivotByBranch.map((row) => row.total), 1);
              return (
                <div className={CGO_TABLE_VIEWPORT}>
                  <table className="min-w-full border-collapse text-[12px]">
                    <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Branch</th><th className="px-3 py-2 text-center font-black">Complaint</th><th className="px-3 py-2 text-center font-black">Irregularity</th><th className="px-3 py-2 text-center font-black">Compliment</th><th className="px-3 py-2 text-center font-black">Total</th></tr></thead>
                    <tbody>{cgoPivotByBranch.map((row) => { const cC = heatColor(row.complaint, maxC); const iC = heatColor(row.irregularity, maxI); const coC = heatColor(row.compliment, maxCo); const tC = heatColor(row.total, maxTot); return <tr key={row.branch} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-black text-[#263033]">{row.branch}</td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: cC.bg, color: cC.fg }}>{row.complaint || '-'}</td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: iC.bg, color: iC.fg }}>{row.irregularity || '-'}</td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: coC.bg, color: coC.fg }}>{row.compliment || '-'}</td><td className="px-3 py-2 text-center font-black" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td></tr>; })}</tbody>
                  </table>
                </div>
              );
            })()}
          </CgoPanel>
          <CgoPanel title="Case Category by Airlines" context={cgoAiContext('Case Category by Airlines', 'airline_category_heatmap', cgoPivotByAirlines)} bodyClassName="overflow-hidden">
            {(() => {
              const maxC = Math.max(...cgoPivotByAirlines.map((row) => row.complaint), 1);
              const maxI = Math.max(...cgoPivotByAirlines.map((row) => row.irregularity), 1);
              const maxCo = Math.max(...cgoPivotByAirlines.map((row) => row.compliment), 1);
              const maxTot = Math.max(...cgoPivotByAirlines.map((row) => row.total), 1);
              return (
                <div className={CGO_TABLE_VIEWPORT}>
                  <table className="min-w-full border-collapse text-[12px]">
                    <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Airlines</th><th className="px-3 py-2 text-center font-black">Complaint</th><th className="px-3 py-2 text-center font-black">Irregularity</th><th className="px-3 py-2 text-center font-black">Compliment</th><th className="px-3 py-2 text-center font-black">Total</th></tr></thead>
                    <tbody>{cgoPivotByAirlines.map((row) => { const cC = heatColor(row.complaint, maxC); const iC = heatColor(row.irregularity, maxI); const coC = heatColor(row.compliment, maxCo); const tC = heatColor(row.total, maxTot); return <tr key={row.airline} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-black text-[#263033]"><p className="line-clamp-2">{row.airline}</p></td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: cC.bg, color: cC.fg }}>{row.complaint || '-'}</td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: iC.bg, color: iC.fg }}>{row.irregularity || '-'}</td><td className="px-3 py-2 text-center font-bold" style={{ backgroundColor: coC.bg, color: coC.fg }}>{row.compliment || '-'}</td><td className="px-3 py-2 text-center font-black" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td></tr>; })}</tbody>
                  </table>
                </div>
              );
            })()}
          </CgoPanel>
        </div>

        <CgoBarListTable title="Apron Area Category Breakdown" header="Apron Area Category" data={cgoApronAreaCategoryData} context={cgoAiContext('Apron Area Category Breakdown', 'area_bar_list', cgoApronAreaCategoryData)} maxHeight={244} onRowClick={(item) => openDrilldown(cgoReports.filter((r) => String((r as any).apron_area_category || '').trim() === item.name), `Apron: ${item.name}`)} />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CgoPanel title="Area Report by Branch & Airlines" context={cgoAiContext('Area Report by Branch & Airlines', 'branch_airline_area_table', cgoCaseReportByArea)} bodyClassName="overflow-hidden">
            <div className={CGO_TABLE_VIEWPORT}>
              <table className="min-w-full border-collapse text-[12px]">
                <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Branch</th><th className="px-3 py-2 text-left font-black">Airlines</th><th className="px-2 py-2 text-center font-black">Terminal</th><th className="px-2 py-2 text-center font-black">Apron</th><th className="px-2 py-2 text-center font-black">General</th><th className="px-2 py-2 text-center font-black">Total</th></tr></thead>
                <tbody>{cgoCaseReportByArea.flatMap((branchRow) => branchRow.airlines.map((airline, index) => { const maxT = Math.max(...cgoCaseReportByArea.flatMap((row) => row.airlines.map((a) => a.terminal)), 1); const maxA = Math.max(...cgoCaseReportByArea.flatMap((row) => row.airlines.map((a) => a.apron)), 1); const maxG = Math.max(...cgoCaseReportByArea.flatMap((row) => row.airlines.map((a) => a.general)), 1); const maxTotal = Math.max(...cgoCaseReportByArea.flatMap((row) => row.airlines.map((a) => a.total)), 1); const tC = heatColor(airline.terminal, maxT); const aC = heatColor(airline.apron, maxA); const gC = heatColor(airline.general, maxG); const totalC = heatColor(airline.total, maxTotal); return <tr key={`${branchRow.branch}-${airline.name}`} className="border-b border-[#b9c5b8] hover:bg-[#eef7ed]"><td className="px-3 py-2 font-black text-[#263033]">{index === 0 ? branchRow.branch : ''}</td><td className="px-3 py-2 font-semibold text-[#263033]"><p className="line-clamp-2">{airline.name}</p></td><td className="px-2 py-2 text-center font-bold" style={{ backgroundColor: tC.bg, color: tC.fg }}>{airline.terminal || '-'}</td><td className="px-2 py-2 text-center font-bold" style={{ backgroundColor: aC.bg, color: aC.fg }}>{airline.apron || '-'}</td><td className="px-2 py-2 text-center font-bold" style={{ backgroundColor: gC.bg, color: gC.fg }}>{airline.general || '-'}</td><td className="px-2 py-2 text-center font-black" style={{ backgroundColor: totalC.bg, color: totalC.fg }}>{airline.total}</td></tr>; }))}</tbody>
              </table>
            </div>
          </CgoPanel>
          <CgoPanel title="Root Cause Summary" context={cgoAiContext('Root Cause Summary', 'root_cause_table', cgoRootCauseRows)} bodyClassName="overflow-hidden">
            <div className={CGO_TABLE_VIEWPORT}>
              <table className="min-w-full border-collapse text-[12px]">
                <thead className="sticky top-0 z-10"><tr className="bg-[#79c77b] text-[#17231c]"><th className="px-3 py-2 text-left font-black">Branch</th><th className="px-3 py-2 text-left font-black">Airlines</th><th className="px-3 py-2 text-left font-black">Classification / Root</th><th className="px-3 py-2 text-center font-black">Total</th></tr></thead>
                <tbody>{[...cgoRootCauseRows].sort((a, b) => a.branch.localeCompare(b.branch) || b.total - a.total).map((row, index, rows) => { const totalC = heatColor(row.total, Math.max(...cgoRootCauseRows.map((item) => item.total), 1)); const showBranch = index === 0 || rows[index - 1].branch !== row.branch; return <tr key={`${row.branch}-${row.airlines}-${index}`} className={`${showBranch && index > 0 ? 'border-t-2 border-t-[#7fa982]' : ''} border-b border-[#b9c5b8] hover:bg-[#eef7ed]`}><td className="px-3 py-2 font-black text-[#006b70]">{showBranch ? row.branch : ''}</td><td className="px-3 py-2 font-semibold text-[#263033]"><p className="line-clamp-2">{row.airlines}</p></td><td className="px-3 py-2 text-[#263033]"><p className="line-clamp-2"><span className="font-black">{row.category}</span> - {row.root}</p></td><td className="px-3 py-2 text-center font-black" style={{ backgroundColor: totalC.bg, color: totalC.fg }}>{row.total}</td></tr>; })}</tbody>
              </table>
            </div>
          </CgoPanel>
        </div>

        <CgoPanel title="Detail Report CGO Cargo" context={cgoAiContext('Detail Report CGO Cargo', 'detail_report_table', sortedCgoReports.slice(0, 20))} bodyClassName="p-3">
          <CGODetailReportTable data={sortedCgoReports} />
        </CgoPanel>
      </CgoSection>
      {DrilldownRenderer()}
    </div>
  );
}
