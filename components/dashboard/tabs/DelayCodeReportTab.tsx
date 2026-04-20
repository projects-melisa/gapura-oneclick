'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  BarChart, Bar, Cell, CartesianGrid, XAxis, YAxis, Tooltip,
  PieChart, Pie,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileStack,
  BarChart3,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Report } from '@/types';
import { SummarySectionCard } from './summary/SummarySectionCard';
import {
  CustomTooltip,
  WrappedYAxisTick,
  ResponsiveContainer,
  CategoryBarList,
  heatColor,
  StatusBadge,
  KpiCard,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
} from './shared/chart-ui';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface DelayCodeReportTabProps {
  reports: Report[];
}

// ── Local Sub-Components ─────────────────────────────────────────────────────

const DETAIL_PAGE_SIZE = 10;

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
      <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">{label}</p>
      <p className="text-sm leading-7 text-[var(--text-primary)]">{value}</p>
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

function DelayDetailReportTable({ data }: { data: Report[] }) {
  const [page, setPage] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const totalPages = Math.max(1, Math.ceil(data.length / DETAIL_PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = data.slice(safePage * DETAIL_PAGE_SIZE, safePage * DETAIL_PAGE_SIZE + DETAIL_PAGE_SIZE);
  const startIdx = data.length === 0 ? 0 : safePage * DETAIL_PAGE_SIZE + 1;
  const endIdx = Math.min(data.length, safePage * DETAIL_PAGE_SIZE + pageItems.length);

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  if (data.length === 0) {
    return <p className="text-xs text-[var(--text-muted)] text-center py-4">No delay-related data available</p>;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Date', 'Category', 'Branch', 'Airlines', 'Delay Code', 'Severity', 'Status', 'See Details'].map((label, index) => (
                <th key={label} className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${index >= 7 ? 'text-right' : ''}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageItems.map((r, idx) => {
              const rowId = String(r.id || idx);
              const isExpanded = Boolean(expandedIds[rowId]);
              const isLastRow = idx === pageItems.length - 1 && !isExpanded;
              const borderColor = !isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : '';
              const date = r.date_of_event
                ? new Date(r.date_of_event).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '-';
              const branch = r.stations?.code || r.branch || '-';
              return (
                <Fragment key={rowId}>
                  <tr className="hover:bg-[var(--surface-2)]/60">
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{date}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{r.category || r.main_category || '-'}</td>
                    <td className={`px-2 py-2 align-top font-semibold text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{branch}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{r.airlines || '-'}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap font-bold ${borderColor}`}>{(r as any).delay_code || '-'}</td>
                    <td className={`px-2 py-2 align-top whitespace-nowrap ${borderColor}`}><StatusBadge status={r.severity || '-'} /></td>
                    <td className={`px-2 py-2 align-top whitespace-nowrap ${borderColor}`}><StatusBadge status={r.status} /></td>
                    <td className={`px-2 py-2 text-right align-top ${borderColor}`}>
                      <button type="button" onClick={() => toggleRow(rowId)} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] transition-all ${isExpanded ? 'border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)]' : 'border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] text-white'}`}>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded ? (
                    <tr className="bg-[var(--surface-0)]/80">
                      <td colSpan={8} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <DetailBlock label="Report" value={(r as any).report || (r as any).description || '-'} />
                          <DetailBlock label="Root Caused" value={(r as any).root_caused || (r as any).identification_of_root || '-'} />
                          <DetailBlock label="Action Taken" value={(r as any).action_taken || '-'} />
                          <DetailBlock label="Delay Code / Duration" value={`${(r as any).delay_code || '-'} / ${(r as any).delay_duration || '-'}`} />
                          <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
                            <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Evidence Links</p>
                            <div className="space-y-2">
                              {(() => { const links = getEvidenceLinks(r); return links.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No evidence link.</p> : links.map((link, i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline">{link}</a>); })()}
                            </div>
                          </div>
                          <div className="flex items-center justify-between rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 px-4 py-3">
                            <div>
                              <p className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Status / Severity</p>
                              <p className="text-lg font-black text-[var(--text-primary)]"><StatusBadge status={r.status} /> / <StatusBadge status={r.severity || '-'} /></p>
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
      <div className="flex items-center justify-between border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
        <span>{startIdx}-{endIdx} of {data.length}</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPage((c) => Math.max(0, c - 1))} disabled={safePage === 0} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)] disabled:opacity-35"><ChevronLeft size={12} /></button>
          <span className="min-w-[4rem] text-center">{safePage + 1}/{totalPages}</span>
          <button type="button" onClick={() => setPage((c) => Math.min(totalPages - 1, c + 1))} disabled={safePage >= totalPages - 1} className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)] disabled:opacity-35"><ChevronRight size={12} /></button>
        </div>
      </div>
    </div>
  );
}

function EmptyChartPlaceholder({ title, dimension, metric }: { title: string; dimension: string; metric: string }) {
  return (
    <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col">
      <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">{title}</h3>
      <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Dimensi: {dimension} &middot; Metric: {metric}</p>
      <div className="flex-1 flex flex-col items-center justify-center min-h-[180px] border-2 border-dashed border-[oklch(0_0_0_/_0.08)] rounded-2xl bg-[oklch(0_0_0_/_0.01)]">
        <BarChart3 className="w-8 h-8 text-[var(--text-muted)] opacity-20 mb-3" />
        <p className="text-xs font-bold text-[var(--text-muted)] opacity-50">Awaiting Delay Code data</p>
        <p className="text-[10px] text-[var(--text-muted)] opacity-30 mt-1">Charts will populate when data is available</p>
      </div>
    </div>
  );
}

function EmptyTablePlaceholder({ title, rows, cols }: { title: string; rows: string; cols: string }) {
  return (
    <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden">
      <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">{title}</h3>
      <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Rows: {rows} &middot; Columns: {cols}</p>
      <div className="flex flex-col items-center justify-center min-h-[140px] border-2 border-dashed border-[oklch(0_0_0_/_0.08)] rounded-2xl bg-[oklch(0_0_0_/_0.01)]">
        <BarChart3 className="w-6 h-6 text-[var(--text-muted)] opacity-20 mb-2" />
        <p className="text-xs font-bold text-[var(--text-muted)] opacity-50">Awaiting Delay Code data</p>
      </div>
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export function DelayCodeReportTab({ reports }: DelayCodeReportTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  const delayCodeReports = useMemo(() =>
    reports.filter(r => {
      const dc = String((r as any).delay_code || '').trim();
      return dc !== '' && dc !== '#N/A' && dc !== '-';
    }),
  [reports]);

  const severityReports = useMemo(() =>
    reports.filter(r => {
      const sev = String(r.severity || '').trim();
      return sev !== '' && sev !== '#N/A' && sev !== '-';
    }),
  [reports]);

  const severityDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    severityReports.forEach(r => {
      const sev = String(r.severity || '').trim();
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
      const airline = String(r.airlines || (r as any).airline || 'Unknown').trim() || 'Unknown';
      map[airline] = (map[airline] || 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [severityReports]);

  const severityByCategory = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    severityReports.forEach(r => {
      const cat = String(r.category || r.main_category || 'Unknown').trim();
      const sev = String(r.severity || 'Unknown').trim();
      if (!map[cat]) map[cat] = {};
      map[cat][sev] = (map[cat][sev] || 0) + 1;
    });
    return Object.entries(map)
      .map(([category, sevs]) => ({ category, ...sevs, total: Object.values(sevs).reduce((s, v) => s + v, 0) }))
      .sort((a, b) => b.total - a.total);
  }, [severityReports]);

  const sortedSeverityReports = useMemo(() =>
    [...severityReports].sort((a, b) => {
      const dA = a.date_of_event ? new Date(a.date_of_event).getTime() : 0;
      const dB = b.date_of_event ? new Date(b.date_of_event).getTime() : 0;
      return dB - dA;
    }),
  [severityReports]);

  if (reports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <BarChart3 className="w-12 h-12 text-[var(--text-muted)] opacity-30 mb-4" />
        <p className="text-sm font-medium text-[var(--text-muted)]">Tidak ada data untuk periode ini</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 1 — Executive Summary
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="Delay Code Report"
        title="Executive Summary"
        subtitle="Ringkasan coverage field Delay Code dan Severity Level — framework charts akan terisi otomatis saat data tersedia."
      >
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
          <KpiCard label="Total Reports" value={reports.length} icon={FileStack} accent="oklch(0.55 0.14 240)" />
          <KpiCard label="With Delay Code" value={delayCodeReports.length} icon={CheckCircle2} accent="oklch(0.55 0.18 145)" />
          <KpiCard label="Delay Coverage" value={`${reports.length > 0 ? ((delayCodeReports.length / reports.length) * 100).toFixed(1) : 0}%`} icon={BarChart3} accent="oklch(0.6 0.18 25)" />
          <KpiCard label="With Severity" value={severityReports.length} icon={AlertTriangle} accent="oklch(0.72 0.16 80)" />
        </div>

        <div className="rounded-[26px] border border-[oklch(0.84_0.06_78_/_0.7)] bg-[oklch(0.98_0.03_92_/_0.78)] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 shrink-0 text-[oklch(0.66_0.16_72)]" size={18} />
            <div className="space-y-2">
              <div className="text-sm font-black uppercase tracking-[0.18em] text-[oklch(0.48_0.12_72)]">Delay Code Field Status</div>
              <p className="text-sm leading-6 text-[var(--text-primary)]">
                Kolom <span className="font-black">Delay Code</span> tersedia di Google Sheets header tetapi saat ini <span className="font-black">{delayCodeReports.length} / {reports.length}</span> terisi.
                Charts di Section 2 menampilkan kerangka kosong yang akan terisi otomatis saat data Delay Code dimasukkan ke Google Sheets.
              </p>
              <p className="text-sm leading-6 text-[var(--text-secondary)]">
                Section 3 (Severity Level) sudah menampilkan data live dari <span className="font-bold">{severityReports.length}</span> reports yang memiliki Severity Level.
              </p>
            </div>
          </div>
        </div>
      </SummarySectionCard>

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 2 — Delay Code Analysis (framework — empty until data arrives)
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="Delay Code Report"
        title="Delay Code Analysis"
        subtitle="Charts di bawah ini akan terisi secara otomatis saat kolom Delay Code di Google Sheets mulai diisi. Saat ini menampilkan kerangka kosong."
      >
        {/* Row 1: Donut + Top Codes */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <EmptyChartPlaceholder title="Delay Code Distribution" dimension="Delay Code" metric="Count" />
          <EmptyChartPlaceholder title="Top Delay Codes" dimension="Delay Code" metric="Count" />
        </div>

        {/* Row 2: By Branch + By Airlines */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <EmptyChartPlaceholder title="Delay Code by Branch" dimension="Branch" metric="Count" />
          <EmptyChartPlaceholder title="Delay Code by Airlines" dimension="Airlines" metric="Count" />
        </div>

        {/* Row 3: Monthly Trend + Pivot Table */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <EmptyChartPlaceholder title="Monthly Delay Trend" dimension="Month" metric="Count" />
          <EmptyTablePlaceholder title="Delay Code × Report Category" rows="Delay Code" cols="Complaint / Irregularity / Compliment" />
        </div>
      </SummarySectionCard>

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 3 — Severity Level Analysis (LIVE DATA)
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="Delay Code Report"
        title="Severity Level Analysis"
        subtitle="Data live dari Severity Level yang sudah terisi di Google Sheets."
      >
        {/* Severity Distribution Donut + By Branch */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Severity Distribution</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Dimensi: Severity Level &middot; Metric: Total</p>
            {severityDistribution.length === 0 ? (
              <div className="flex-1 flex items-center justify-center min-h-[180px] text-sm text-gray-400">No severity data</div>
            ) : (
              <>
                <div className="flex-1 flex items-center justify-center min-h-[200px]">
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie
                        data={severityDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={3}
                        strokeWidth={0}
                        dataKey="value"
                        nameKey="name"
                        label={renderPieLabel}
                        labelLine={PIE_LABEL_LINE_PROPS}
                        className="cursor-pointer"
                        onClick={(data: any) => {
                          if (!data || !data.name) return;
                          const filtered = severityReports.filter(r => String(r.severity || '').trim() === data.name);
                          openDrilldown(filtered, `Severity: ${data.name}`);
                        }}
                      >
                        {severityDistribution.map((entry, idx) => (
                          <Cell key={`sev-${idx}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 mt-2">
                  {severityDistribution.map((item) => {
                    const total = severityDistribution.reduce((s, d) => s + d.value, 0);
                    const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                    return (
                      <div key={item.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                          <span className="text-[10px] font-bold text-[var(--text-secondary)] truncate">{item.name}</span>
                        </div>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className="text-sm font-black text-[var(--text-primary)]">{item.value}</span>
                          <span className="text-[9px] font-bold text-[var(--text-muted)]">({pct}%)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Severity by Branch */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Severity by Branch</h3>
            {severityByBranch.length === 0 ? (
              <div className="flex items-center justify-center h-[200px] text-sm text-gray-400">No data</div>
            ) : (
              <CategoryBarList
                data={severityByBranch}
                color="oklch(0.6 0.14 240)"
                onClick={(item) => {
                  const filtered = severityReports.filter(r => String(r.stations?.code || r.branch || r.station_code || 'Unknown').trim() === item.name);
                  openDrilldown(filtered, `Severity by Branch: ${item.name}`);
                }}
              />
            )}
          </div>

          {/* Severity by Airlines */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Severity by Airlines</h3>
            {severityByAirline.length === 0 ? (
              <div className="flex items-center justify-center h-[200px] text-sm text-gray-400">No data</div>
            ) : (
              <CategoryBarList
                data={severityByAirline}
                color="oklch(0.55 0.14 240)"
                onClick={(item) => {
                  const filtered = severityReports.filter(r => String(r.airlines || (r as any).airline || 'Unknown').trim() === item.name);
                  openDrilldown(filtered, `Severity by Airline: ${item.name}`);
                }}
              />
            )}
          </div>
        </div>

        {/* Severity by Report Category */}
        <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden">
          <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Severity by Report Category</h3>
          <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Rows: Report Category &middot; Columns: Severity Level</p>
          {severityByCategory.length === 0 ? (
            <div className="flex items-center justify-center h-[140px] text-sm text-gray-400">No data</div>
          ) : (
            (() => {
              const allSeverities = new Set<string>();
              severityByCategory.forEach(row => {
                Object.keys(row).forEach(k => { if (k !== 'category' && k !== 'total') allSeverities.add(k); });
              });
              const sevColumns = Array.from(allSeverities).sort();
              const maxTotal = Math.max(...severityByCategory.map(r => r.total), 1);
              const sevMaxes: Record<string, number> = {};
              sevColumns.forEach(sev => { sevMaxes[sev] = Math.max(...severityByCategory.map(r => (r[sev] as number) || 0), 1); });
              const sevColorMap: Record<string, string> = { 'TOP RISK': '#dc2626', 'HIGH RISK': '#ea580c', 'HIGH': '#f59e0b', 'MEDIUM': '#2563eb', 'LOW': '#10b981' };

              return (
                <div className="overflow-x-auto">
                  <div className="max-h-[260px] overflow-y-auto">
                    <table className="w-full text-xs min-w-[400px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-100 text-black border-b border-gray-300">
                          <th className="text-left py-2 px-3 font-black uppercase tracking-widest text-[9px]">Category</th>
                          {sevColumns.map(sev => (
                            <th key={sev} className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">{sev}</th>
                          ))}
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {severityByCategory.map(row => {
                          const tC = heatColor(row.total, maxTotal);
                          return (
                            <tr key={row.category} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-1.5 px-2 font-medium text-gray-800">{row.category}</td>
                              {sevColumns.map(sev => {
                                const val = (row[sev] as number) || 0;
                                const c = heatColor(val, sevMaxes[sev]);
                                return (
                                  <td key={sev} className={`py-1.5 px-2 text-center font-medium ${val > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: c.bg, color: c.fg }} onClick={() => {
                                    if (val > 0) {
                                      const filtered = severityReports.filter(r => String(r.category || r.main_category || '').trim() === row.category && String(r.severity || '').trim() === sev);
                                      openDrilldown(filtered, `${row.category} — ${sev}`);
                                    }
                                  }}>{val || '-'}</td>
                                );
                              })}
                              <td className="py-1.5 px-2 text-center font-bold" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </SummarySectionCard>

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 4 — Detail Archive
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="Delay Code Report"
        title="Detail Archive"
        subtitle="Arsip lengkap reports yang memiliki Delay Code atau Severity Level."
      >
        <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl">
          <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Delay Code & Severity Records</h3>
          <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Menampilkan {Math.min(sortedSeverityReports.length, reports.length)} records (sorted by newest)</p>
          <DelayDetailReportTable data={sortedSeverityReports} />
        </div>
      </SummarySectionCard>
      {DrilldownRenderer()}
    </div>
  );
}
