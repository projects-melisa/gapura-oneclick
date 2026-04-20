'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  BarChart, Bar, Cell, LabelList, CartesianGrid, XAxis, YAxis, Tooltip,
  PieChart, Pie,
} from 'recharts';
import {
  CheckCircle2,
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
  CHART_PALETTE,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
} from './shared/chart-ui';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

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

function getEvidenceLinks(report: Report) {
  const links = [
    ...((report.evidence_urls || []).filter(Boolean) as string[]),
    ...(report.evidence_url ? [report.evidence_url] : []),
  ].map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
  return Array.from(new Set(links));
}

function CGODetailReportTable({ data }: { data: Report[] }) {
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
    return <p className="text-xs text-[var(--text-muted)] text-center py-4">Tidak ada data</p>;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Date', 'Category', 'Branch', 'Airlines', 'Flight', 'Case Classification', 'Root Caused', 'Status', 'See Details'].map((label, index) => (
                <th
                  key={label}
                  className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${index >= 7 ? 'text-right' : ''}`}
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
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{(r as any).flight_number || (r as any).flight || '-'}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{r.case_classification || '-'}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] max-w-[180px] ${borderColor}`}>
                      <p className="whitespace-pre-wrap break-words leading-snug">{(r as any).root_caused || (r as any).identification_of_root || '-'}</p>
                    </td>
                    <td className={`px-2 py-2 align-top whitespace-nowrap ${borderColor}`}><StatusBadge status={r.status} /></td>
                    <td className={`px-2 py-2 text-right align-top ${borderColor}`}>
                      <button
                        type="button"
                        onClick={() => toggleRow(rowId)}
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
                      <td colSpan={9} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          <DetailBlock label="Report / Description" value={(r as any).description || (r as any).report || '-'} />
                          <DetailBlock label="Root Caused / Identification of Root" value={(r as any).root_caused || (r as any).identification_of_root || (r as any).root_cause || '-'} />
                          <DetailBlock label="Action Taken" value={(r as any).action_taken || '-'} />
                          <DetailBlock label="Preventive Action" value={(r as any).preventive_action || '-'} />
                          <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
                            <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
                              Evidence Links
                            </p>
                            <div className="space-y-2">
                              {(() => { const links = getEvidenceLinks(r); return links.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No evidence link.</p> : links.map((link, i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline">{link}</a>); })()}
                            </div>
                          </div>
                          <div className="flex items-center justify-between rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 px-4 py-3">
                            <div>
                              <p className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Status</p>
                              <p className="text-lg font-black text-[var(--text-primary)]"><StatusBadge status={r.status} /></p>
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
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(0, current - 1))}
            disabled={safePage === 0}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[oklch(0.9_0.01_90_/_0.9)] bg-white text-[var(--text-secondary)] disabled:opacity-35"
          >
            <ChevronLeft size={12} />
          </button>
          <span className="min-w-[4rem] text-center">{safePage + 1}/{totalPages}</span>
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

  const cgoSupportingEvidenceData = useMemo(() => {
    const map: Record<string, number> = {};
    cgoReports.forEach((r) => {
      const v = String((r as any)['Supporting Evidence'] || (r as any).supporting_evidence || '').trim();
      if (v) map[v] = (map[v] || 0) + 1;
    });
    const colorMap: Record<string, string> = {
      'Cargo Problems': '#2563eb',
      'Operation': '#f59e0b',
      'Baggage Handling': '#ef4444',
      'GSE': '#8b5cf6',
    };
    return Object.entries(map)
      .map(([name, value]) => ({ name, value, color: colorMap[name] || '#94a3b8' }))
      .sort((a, b) => b.value - a.value);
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

  // ── Empty State ──────────────────────────────────────────────────────────
  if (cgoReports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <BarChart3 className="w-12 h-12 text-[var(--text-muted)] opacity-30 mb-4" />
        <p className="text-sm font-medium text-[var(--text-muted)]">Tidak ada data CGO untuk periode ini</p>
        <p className="text-xs text-[var(--text-muted)] opacity-60 mt-1">Coba ubah filter atau periode waktu</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 1 — Executive Summary
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="CGO Cargo Report"
        title="Executive Summary"
        subtitle="Ringkasan laporan CGO Cargo — total laporan (semua Closed), tren bulanan, dan distribusi kategori kasus."
      >
        {/* Simplified KPI Row */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <KpiCard label="Total Reports" value={cgoReports.length} icon={FileStack} accent="oklch(0.55 0.14 240)" />
          <KpiCard label="Status" value="All Closed" icon={CheckCircle2} accent="oklch(0.55 0.18 145)" />
        </div>

        {/* Monthly Trend + Report Category Donut */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Monthly Trend */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col border-t-2 border-t-[oklch(0.7_0.2_330)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Monthly Report</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Y: Date of Event &middot; X: Count distinct &middot; No filter</p>
            <div className="max-h-[320px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
              <div style={{ height: Math.max(200, cgoMonthlyData.length * 44) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cgoMonthlyData} layout="vertical" margin={{ top: 4, right: 40, left: 10, bottom: 4 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="month" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={80} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="count"
                      name="Laporan"
                      fill={CHART_PALETTE[2]}
                      radius={[0, 4, 4, 0]}
                      maxBarSize={20}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: any) => {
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
                    >
                      <LabelList dataKey="count" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Report Category Donut */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col border-t-2 border-t-[oklch(0.65_0.18_160)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Report Category</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Dimensi: Case Category &middot; Metric: Total</p>
            <div className="flex-1 flex items-center justify-center min-h-[200px]">
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={cgoCaseCategoryData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    strokeWidth={0}
                    dataKey="value"
                    nameKey="name"
                    label={renderPieLabel}
                    labelLine={PIE_LABEL_LINE_PROPS}
                    className="cursor-pointer"
                    onClick={(data: any) => {
                      if (!data || !data.name) return;
                      const filtered = cgoReports.filter(r => (r.category || r.main_category || 'Unknown') === data.name);
                      openDrilldown(filtered, `Category: ${data.name}`);
                    }}
                  >
                    {cgoCaseCategoryData.map((entry, idx) => (
                      <Cell key={`pie-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 mt-2">
              {cgoCaseCategoryData.map((item) => {
                const total = cgoCaseCategoryData.reduce((s, d) => s + d.value, 0);
                const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                return (
                  <div key={item.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                    <div className="flex items-center gap-2 overflow-hidden">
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
          </div>
        </div>
      </SummarySectionCard>

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 2 — Distribution Analysis
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="CGO Cargo Report"
        title="Distribution Analysis"
        subtitle="Distribusi laporan berdasarkan maskapai dan cabang — dilengkapi tabel pivot untuk cross-analysis per kategori kasus."
      >
        {/* Airlines + Branch Bar Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          {/* Airlines Report */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col border-t-2 border-t-[oklch(0.6_0.18_25)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Airlines Report</h3>
            <div className="max-h-[320px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
              <div style={{ height: Math.max(200, cgoAirlinesData.length * 44) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cgoAirlinesData} layout="vertical" margin={{ top: 4, right: 40, left: 10, bottom: 4 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="airline" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={110} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="count"
                      name="Laporan"
                      fill="#4fc3f7"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={18}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: any) => {
                        if (!data || !data.airline) return;
                        const filtered = cgoReports.filter((r) => {
                          const airline = ((r.airlines || (r as any).airline || 'Unknown') as string).trim() || 'Unknown';
                          return airline === data.airline;
                        });
                        openDrilldown(filtered, `Airline: ${data.airline}`);
                      }}
                    >
                      <LabelList dataKey="count" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Branch Reporting */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col border-t-2 border-t-[oklch(0.55_0.14_240)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Branch Reporting</h3>
            <div className="max-h-[320px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
              <div style={{ height: Math.max(200, cgoBranchData.length * 44) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cgoBranchData} layout="vertical" margin={{ top: 4, right: 40, left: 10, bottom: 4 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="branch" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={80} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="count"
                      name="Laporan"
                      fill="#81c784"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={18}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: any) => {
                        if (!data || !data.branch) return;
                        const filtered = cgoReports.filter((r) => {
                          const branch = r.stations?.code || r.branch || r.station_code || 'Unknown';
                          return branch === data.branch;
                        });
                        openDrilldown(filtered, `Branch: ${data.branch}`);
                      }}
                    >
                      <LabelList dataKey="count" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* Pivot Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Case Category by Branch */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden border-t-2 border-t-[oklch(0.65_0.18_160)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Case Category by Branch</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Report Category / Record Count</p>
            {(() => {
              const maxC = Math.max(...cgoPivotByBranch.map(r => r.complaint), 1);
              const maxI = Math.max(...cgoPivotByBranch.map(r => r.irregularity), 1);
              const maxCo = Math.max(...cgoPivotByBranch.map(r => r.compliment), 1);
              const maxTot = Math.max(...cgoPivotByBranch.map(r => r.total), 1);
              return (
                <div className="overflow-x-auto">
                  <div className="max-h-[240px] overflow-y-auto">
                    <table className="w-full text-xs min-w-[320px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-100 text-black border-b border-gray-300">
                          <th className="text-left py-2 px-3 font-black uppercase tracking-widest text-[9px] w-32">Branch</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Complaint</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Irregularity</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Compliment</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cgoPivotByBranch.map(row => {
                          const cC = heatColor(row.complaint, maxC);
                          const iC = heatColor(row.irregularity, maxI);
                          const coC = heatColor(row.compliment, maxCo);
                          const tC = heatColor(row.total, maxTot);
                          return (
                            <tr key={row.branch} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-1.5 px-2 font-medium text-gray-800">{row.branch}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.complaint > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: cC.bg, color: cC.fg }} onClick={() => { if (row.complaint > 0) { const f = cgoReports.filter(r => (r.stations?.code || r.branch || r.station_code || 'Unknown') === row.branch && (r.category || r.main_category || '').toLowerCase() === 'complaint'); openDrilldown(f, `${row.branch} — Complaint`); } }}>{row.complaint || '-'}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.irregularity > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: iC.bg, color: iC.fg }} onClick={() => { if (row.irregularity > 0) { const f = cgoReports.filter(r => (r.stations?.code || r.branch || r.station_code || 'Unknown') === row.branch && (r.category || r.main_category || '').toLowerCase() === 'irregularity'); openDrilldown(f, `${row.branch} — Irregularity`); } }}>{row.irregularity || '-'}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.compliment > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: coC.bg, color: coC.fg }} onClick={() => { if (row.compliment > 0) { const f = cgoReports.filter(r => (r.stations?.code || r.branch || r.station_code || 'Unknown') === row.branch && (r.category || r.main_category || '').toLowerCase() === 'compliment'); openDrilldown(f, `${row.branch} — Compliment`); } }}>{row.compliment || '-'}</td>
                              <td className="py-1.5 px-2 text-center font-bold" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <table className="w-full text-xs min-w-[320px] border-t-2 border-gray-300">
                    <tbody>
                      <tr className="bg-gray-100 font-bold">
                        <td className="py-1.5 px-2 text-gray-800">Grand total</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByBranch.reduce((s, r) => s + r.complaint, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByBranch.reduce((s, r) => s + r.irregularity, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByBranch.reduce((s, r) => s + r.compliment, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByBranch.reduce((s, r) => s + r.total, 0)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>

          {/* Case Category by Airlines */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden border-t-2 border-t-[oklch(0.6_0.14_240)]">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Case Category by Airlines</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Report Category / Record Count</p>
            {(() => {
              const maxC = Math.max(...cgoPivotByAirlines.map(r => r.complaint), 1);
              const maxI = Math.max(...cgoPivotByAirlines.map(r => r.irregularity), 1);
              const maxCo = Math.max(...cgoPivotByAirlines.map(r => r.compliment), 1);
              const maxTot = Math.max(...cgoPivotByAirlines.map(r => r.total), 1);
              return (
                <div className="overflow-x-auto">
                  <div className="max-h-[240px] overflow-y-auto">
                    <table className="w-full text-xs min-w-[340px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-100 text-black border-b border-gray-300">
                          <th className="text-left py-2 px-3 font-black uppercase tracking-widest text-[9px] w-32">Airlines</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Complaint</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Irregularity</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Compliment</th>
                          <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[9px]">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cgoPivotByAirlines.map(row => {
                          const cC = heatColor(row.complaint, maxC);
                          const iC = heatColor(row.irregularity, maxI);
                          const coC = heatColor(row.compliment, maxCo);
                          const tC = heatColor(row.total, maxTot);
                          return (
                            <tr key={row.airline} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-1.5 px-2 font-medium text-gray-800 whitespace-nowrap">{row.airline}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.complaint > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: cC.bg, color: cC.fg }} onClick={() => { if (row.complaint > 0) { const f = cgoReports.filter(r => ((r.airlines || (r as any).airline || 'Unknown') as string).trim() === row.airline && (r.category || r.main_category || '').toLowerCase() === 'complaint'); openDrilldown(f, `${row.airline} — Complaint`); } }}>{row.complaint || '-'}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.irregularity > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: iC.bg, color: iC.fg }} onClick={() => { if (row.irregularity > 0) { const f = cgoReports.filter(r => ((r.airlines || (r as any).airline || 'Unknown') as string).trim() === row.airline && (r.category || r.main_category || '').toLowerCase() === 'irregularity'); openDrilldown(f, `${row.airline} — Irregularity`); } }}>{row.irregularity || '-'}</td>
                              <td className={`py-1.5 px-2 text-center font-medium ${row.compliment > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: coC.bg, color: coC.fg }} onClick={() => { if (row.compliment > 0) { const f = cgoReports.filter(r => ((r.airlines || (r as any).airline || 'Unknown') as string).trim() === row.airline && (r.category || r.main_category || '').toLowerCase() === 'compliment'); openDrilldown(f, `${row.airline} — Compliment`); } }}>{row.compliment || '-'}</td>
                              <td className="py-1.5 px-2 text-center font-bold" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <table className="w-full text-xs min-w-[340px] border-t-2 border-gray-300">
                    <tbody>
                      <tr className="bg-gray-100 font-bold">
                        <td className="py-1.5 px-2 text-gray-800">Grand total</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByAirlines.reduce((s, r) => s + r.complaint, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByAirlines.reduce((s, r) => s + r.irregularity, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByAirlines.reduce((s, r) => s + r.compliment, 0)}</td>
                        <td className="py-1.5 px-2 text-center text-gray-800">{cgoPivotByAirlines.reduce((s, r) => s + r.total, 0)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      </SummarySectionCard>

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 3 — Root Cause & Detail Report
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="CGO Cargo Report"
        title="Root Cause & Detail Report"
        subtitle="Analisis akar masalah berdasarkan Apron Area Category (99% area), distribusi evidence, serta arsip laporan lengkap."
      >
        {/* Apron Area Category + Supporting Evidence */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          {/* Apron Area Category Breakdown */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl lg:col-span-2">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-6 opacity-70">Apron Area Category Breakdown</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Dimensi: Apron Area Category &middot; Metric: Total &middot; Filter: exclude Apron Area Category is null</p>
            <CategoryBarList
              data={cgoApronAreaCategoryData}
              color="oklch(0.6 0.14 240)"
              onClick={(item) => {
                const filtered = cgoReports.filter(r => String((r as any).apron_area_category || '').trim() === item.name);
                openDrilldown(filtered, `Apron: ${item.name}`);
              }}
            />
          </div>

          {/* Supporting Evidence */}
          <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col">
            <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Supporting Evidence</h3>
            <p className="text-[10px] font-medium text-[var(--text-muted)] mb-4">Evidence Type Distribution</p>
            {cgoSupportingEvidenceData.length === 0 ? (
              <div className="flex items-center justify-center flex-1 text-sm text-gray-400">No data</div>
            ) : (
              <div className="flex-1 flex items-center justify-center">
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={cgoSupportingEvidenceData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      paddingAngle={3}
                      strokeWidth={0}
                      dataKey="value"
                      nameKey="name"
                      label={renderPieLabel}
                      labelLine={PIE_LABEL_LINE_PROPS}
                      className="cursor-pointer"
                      onClick={(data: any) => {
                        if (!data || !data.name) return;
                        const filtered = cgoReports.filter(r => {
                          const v = String((r as any)['Supporting Evidence'] || (r as any).supporting_evidence || '').trim();
                          return v === data.name;
                        });
                        openDrilldown(filtered, `Evidence: ${data.name}`);
                      }}
                    >
                      {cgoSupportingEvidenceData.map((entry, idx) => (
                        <Cell key={`ev-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2 mt-2">
              {cgoSupportingEvidenceData.map((item) => {
                const total = cgoSupportingEvidenceData.reduce((s, d) => s + d.value, 0);
                const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                return (
                  <div key={item.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                    <div className="flex items-center gap-2 overflow-hidden">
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
          </div>
        </div>

        {/* Area Report by Branch & Airlines */}
        <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden mb-6">
          <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Area Report by Branch & Airlines</h3>
          <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Distribusi Terminal Area, Apron Area, dan General per cabang dan maskapai</p>
          {cgoCaseReportByArea.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">Tidak ada data</p>
          ) : (
            <div className="overflow-x-auto">
              <div className="max-h-[260px] overflow-y-auto">
                <table className="w-full text-xs min-w-[320px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-100 text-black border-b border-gray-300">
                      <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Branch</th>
                      <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Airlines</th>
                      <th className="text-center py-2 px-1 font-black uppercase tracking-widest text-[8px]">Terminal<br/>Area</th>
                      <th className="text-center py-2 px-1 font-black uppercase tracking-widest text-[8px]">Apron<br/>Area</th>
                      <th className="text-center py-2 px-1 font-black uppercase tracking-widest text-[8px]">General</th>
                      <th className="text-center py-2 px-1 font-black uppercase tracking-widest text-[8px]">Grand<br/>total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const allRows = cgoCaseReportByArea.flatMap(b => b.airlines);
                      const maxT = Math.max(...allRows.map(a => a.terminal), 1);
                      const maxA = Math.max(...allRows.map(a => a.apron), 1);
                      const maxG = Math.max(...allRows.map(a => a.general), 1);
                      const maxTotal = Math.max(...allRows.map(a => a.total), 1);
                      return cgoCaseReportByArea.flatMap((branchRow) =>
                        branchRow.airlines.map((airline, aIdx) => {
                          const tC = heatColor(airline.terminal, maxT);
                          const aC = heatColor(airline.apron, maxA);
                          const gC = heatColor(airline.general, maxG);
                          const totC = heatColor(airline.total, maxTotal);
                          return (
                            <tr key={`${branchRow.branch}-${airline.name}`} className={`border-b border-gray-100 hover:bg-gray-50${aIdx === 0 ? ' border-t border-t-gray-300' : ''}`}>
                              <td className="py-1.5 px-1.5 font-bold text-gray-800 border-r border-gray-100 whitespace-nowrap">{aIdx === 0 ? branchRow.branch : ''}</td>
                              <td className="py-1.5 px-1.5 text-gray-700 whitespace-nowrap">{airline.name}</td>
                              <td className={`py-1.5 px-1.5 text-center font-medium ${airline.terminal > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: tC.bg, color: tC.fg }} onClick={() => { if (airline.terminal > 0) { const f = cgoReports.filter(r => { const b = String(r.stations?.code || r.branch || r.station_code || 'Unknown').trim() || 'Unknown'; const a = String(r.airlines || r.airline || 'Unknown').trim() || 'Unknown'; return b === branchRow.branch && a === airline.name && (r.terminal_area_category ? String(r.terminal_area_category).trim() !== '' : (r.area || '').toString().trim().toLowerCase().includes('terminal')); }); openDrilldown(f, `${branchRow.branch} / ${airline.name} — Terminal Area`); } }}>{airline.terminal || '-'}</td>
                              <td className={`py-1.5 px-1.5 text-center font-medium ${airline.apron > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: aC.bg, color: aC.fg }} onClick={() => { if (airline.apron > 0) { const f = cgoReports.filter(r => { const b = String(r.stations?.code || r.branch || r.station_code || 'Unknown').trim() || 'Unknown'; const a = String(r.airlines || r.airline || 'Unknown').trim() || 'Unknown'; return b === branchRow.branch && a === airline.name && (r.apron_area_category ? String(r.apron_area_category).trim() !== '' : (r.area || '').toString().trim().toLowerCase().includes('apron')); }); openDrilldown(f, `${branchRow.branch} / ${airline.name} — Apron Area`); } }}>{airline.apron || '-'}</td>
                              <td className={`py-1.5 px-1.5 text-center font-medium ${airline.general > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: gC.bg, color: gC.fg }} onClick={() => { if (airline.general > 0) { const f = cgoReports.filter(r => { const b = String(r.stations?.code || r.branch || r.station_code || 'Unknown').trim() || 'Unknown'; const a = String(r.airlines || r.airline || 'Unknown').trim() || 'Unknown'; return b === branchRow.branch && a === airline.name && (r.general_category ? String(r.general_category).trim() !== '' : (r.area || '').toString().trim().toLowerCase().includes('general')); }); openDrilldown(f, `${branchRow.branch} / ${airline.name} — General`); } }}>{airline.general || '-'}</td>
                              <td className="py-1.5 px-1.5 text-center font-bold" style={{ backgroundColor: totC.bg, color: totC.fg }}>{airline.total}</td>
                            </tr>
                          );
                        })
                      );
                    })()}
                  </tbody>
                </table>
              </div>
              <table className="w-full text-xs min-w-[320px] border-t-2 border-gray-300">
                <tbody>
                  <tr className="bg-gray-100 font-bold">
                    <td className="py-1.5 px-1.5 text-gray-800" colSpan={2}>Grand total</td>
                    <td className="py-1.5 px-1.5 text-center text-gray-800">{cgoCaseReportByArea.reduce((s, b) => s + b.totalTerminal, 0)}</td>
                    <td className="py-1.5 px-1.5 text-center text-gray-800">{cgoCaseReportByArea.reduce((s, b) => s + b.totalApron, 0)}</td>
                    <td className="py-1.5 px-1.5 text-center text-gray-800">{cgoCaseReportByArea.reduce((s, b) => s + b.totalGeneral, 0)}</td>
                    <td className="py-1.5 px-1.5 text-center text-gray-800">{cgoCaseReportByArea.reduce((s, b) => s + b.grandTotal, 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Root Cause Summary */}
        <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden mb-6">
          <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Root Cause Summary</h3>
          <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Analisis klasifikasi kasus dan identifikasi akar masalah per cabang dan maskapai</p>
          <div className="overflow-x-auto">
            <div className="max-h-[270px] overflow-y-auto">
              <table className="w-full text-xs min-w-[760px]">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100 text-black border-b border-gray-300">
                    <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Branch</th>
                    <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Airlines</th>
                    <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Case Classification</th>
                    <th className="text-left py-2 px-2 font-black uppercase tracking-widest text-[8px]">Identification of Root</th>
                    <th className="text-center py-2 px-2 font-black uppercase tracking-widest text-[8px]">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const maxTotal = Math.max(...cgoRootCauseRows.map((item) => item.total), 1);
                    let prevBranch = '';
                    return cgoRootCauseRows.map((row, index) => {
                      const totalColor = heatColor(row.total, maxTotal);
                      const showBranch = row.branch !== prevBranch;
                      prevBranch = row.branch;
                      return (
                        <tr key={`${row.branch}-${row.airlines}-${row.category}-${index}`} className={`border-b border-gray-100 hover:bg-gray-50 cursor-pointer${showBranch && index > 0 ? ' border-t-2 border-t-gray-300' : ''}`} onClick={() => {
                          const filtered = cgoReports.filter(r => {
                            const b = String(r.stations?.code || r.branch || '-').trim() || '-';
                            const a = String(r.airlines || r.airline || '-').trim() || '-';
                            const cat = String(r.terminal_area_category || r.apron_area_category || r.general_category || r.remarks_case || r.case_classification || '-').trim() || '-';
                            const root = String(r.root_caused || r.identification_of_root || r.root_cause || '-').trim() || '-';
                            return b === row.branch && a === row.airlines && cat === row.category && root === row.root;
                          });
                          openDrilldown(filtered, `${row.branch} / ${row.airlines} — ${row.category}`);
                        }}>
                          <td className="py-1.5 px-2 text-gray-800 whitespace-nowrap font-bold">{showBranch ? row.branch : ''}</td>
                          <td className="py-1.5 px-2 text-gray-800 whitespace-nowrap">{row.airlines}</td>
                          <td className="py-1.5 px-2 text-gray-700 max-w-[220px]"><p className="line-clamp-2">{row.category}</p></td>
                          <td className="py-1.5 px-2 text-gray-700 max-w-[240px]"><p className="line-clamp-2">{row.root}</p></td>
                          <td className="py-1.5 px-2 text-center font-bold" style={{ backgroundColor: totalColor.bg, color: totalColor.fg }}>{row.total}</td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Full Detail Report Table */}
        <div className="card-glass p-6 group transition-all duration-500 hover:shadow-2xl">
          <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Detail Report CGO Cargo</h3>
          <p className="text-[10px] font-medium text-[var(--text-muted)] mb-6">Arsip laporan cargo dari sheet CGO, diurutkan berdasarkan tanggal terbaru</p>
          <CGODetailReportTable data={sortedCgoReports} />
        </div>
      </SummarySectionCard>
      {DrilldownRenderer()}
    </div>
  );
}
