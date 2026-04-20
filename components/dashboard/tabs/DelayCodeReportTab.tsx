'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  Cell,
  Tooltip,
  PieChart, Pie,
  
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  FileStack,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { Report } from '@/types';
import { SummarySectionCard } from './summary/SummarySectionCard';
import {
  ResponsiveContainer,
  CategoryBarList,
  heatColor,
  StatusBadge,
  KpiCard,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
  CustomTooltip,
} from './shared/chart-ui';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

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

function DelayDetailReportTable({ data }: { data: Report[] }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  if (data.length === 0) {
    return <p className="text-xs text-[var(--text-muted)] text-center py-4">No delay-related data available</p>;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
      <div className="max-h-[480px] overflow-y-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[11px]">
          <thead className="sticky top-0 z-20 bg-white">
            <tr>
              {['Date', 'Category', 'Branch', 'Airlines', 'Delay Code', 'Severity', 'Status', 'See Details'].map((label, index) => (
                <th key={label} className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${index >= 7 ? 'text-right' : ''}`}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r, idx) => {
              const rowId = String(r.id || idx);
              const isExpanded = Boolean(expandedIds[rowId]);
              const isLastRow = idx === data.length - 1 && !isExpanded;
              const borderColor = !isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : '';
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
                  <tr className="hover:bg-[var(--surface-2)]/60">
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{date}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{category}</td>
                    <td className={`px-2 py-2 align-top font-semibold text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{branch}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap ${borderColor}`}>{airline}</td>
                    <td className={`px-2 py-2 align-top text-[var(--text-primary)] whitespace-nowrap font-bold ${borderColor}`}>{delayCode}</td>
                    <td className={`px-2 py-2 align-top whitespace-nowrap ${borderColor}`}><SeverityBadge severity={severityLevel} /></td>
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
                          <DetailBlock label="Report" value={readMappedValue(r, ['report', 'description'])} />
                          <DetailBlock label="Root Caused" value={readMappedValue(r, ['root_caused'], resolveIdentification(r))} />
                          <DetailBlock label="Action Taken" value={readMappedValue(r, ['action_taken'])} />
                          <DetailBlock label="Delay Code / Duration" value={`${delayCode} / ${resolveDelayDuration(r)}`} />
                          <DetailBlock label="Case Classification" value={resolveCaseClassification(r)} />
                          <DetailBlock label="Issue / Breakdown Caused" value={`${resolveIssueCause(r)} / ${resolveBreakdownCause(r)}`} />
                          <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
                            <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Evidence Links</p>
                            <div className="space-y-2">
                              {(() => { const links = getEvidenceLinks(r); return links.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No evidence link.</p> : links.map((link, i) => <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline">{link}</a>); })()}
                            </div>
                          </div>
                          <div className="flex items-center justify-between rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 px-4 py-3">
                            <div>
                              <p className="text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">Status / Severity</p>
                              <p className="text-lg font-black text-[var(--text-primary)]"><StatusBadge status={r.status} /> / <SeverityBadge severity={severityLevel} /></p>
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
      <div className="border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
        {data.length} records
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
    <div className="space-y-6">

      {/* ═══════════════════════════════════════════════════════════════════════
          SECTION 1 — Executive Summary
          ═══════════════════════════════════════════════════════════════════ */}
      <SummarySectionCard
        badge="Delay Code Report"
        title="Executive Summary"
        subtitle="Ringkasan coverage field Delay Code dan Severity Level berdasarkan data live Google Sheets."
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
                Section 2 menampilkan mapping aktual per subsection (distribution, branch, airlines, trend, dan pivot category).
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
        subtitle="Breakdown live Delay Code lintas subsection: distribution, branch/airline, tren bulanan, dan pivot category."
      >
        {delayCodeReports.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">
            <EmptyChartPlaceholder title="Delay Code Distribution" dimension="Delay Code" metric="Count" />
            <EmptyTablePlaceholder title="Delay Code × Report Category" rows="Delay Code" cols="Report Category" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">
              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Delay Code Distribution</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Dimensi: Delay Code · Metric: Total</p>
                <div className="h-[190px] sm:h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={delayCodeDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={78}
                        dataKey="value"
                        nameKey="name"
                        paddingAngle={3}
                        label={renderPieLabel}
                        labelLine={PIE_LABEL_LINE_PROPS}
                        onClick={(datum) => {
                          if (!datum?.name) return;
                          const filtered = delayCodeReports.filter((report) => resolveDelayCode(report) === datum.name);
                          openDrilldown(filtered, `Delay Code: ${datum.name}`);
                        }}
                      >
                        {delayCodeDistribution.map((_, index) => (
                          <Cell key={`delay-code-pie-${index}`} fill={index % 2 === 0 ? 'oklch(0.63 0.18 152)' : 'oklch(0.58 0.15 235)'} />
                        ))}
                      </Pie>
                      <Tooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Top Delay Codes</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Dimensi: Delay Code · Top 10</p>
                <CategoryBarList
                  data={topDelayCodes}
                  color="oklch(0.64 0.18 152)"
                  onClick={(item) => {
                    const filtered = delayCodeReports.filter((report) => resolveDelayCode(report) === item.name);
                    openDrilldown(filtered, `Top Delay Code: ${item.name}`);
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">
              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Delay Code by Branch</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Dimensi: Branch · Metric: Total Delay Reports</p>
                <CategoryBarList
                  data={delayByBranch}
                  color="oklch(0.61 0.13 236)"
                  onClick={(item) => {
                    const filtered = delayCodeReports.filter((report) => resolveBranch(report) === item.name);
                    openDrilldown(filtered, `Delay by Branch: ${item.name}`);
                  }}
                />
              </div>

              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Delay Code by Airlines</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Dimensi: Airlines · Metric: Total Delay Reports</p>
                <CategoryBarList
                  data={delayByAirline}
                  color="oklch(0.73 0.14 82)"
                  onClick={(item) => {
                    const filtered = delayCodeReports.filter((report) => resolveAirline(report) === item.name);
                    openDrilldown(filtered, `Delay by Airlines: ${item.name}`);
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-4 mb-3 sm:mb-4">
              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Monthly Delay Trend</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Bar: Delay Reports · Line: Avg Delay Duration (minutes)</p>
                <div className="h-[220px] sm:h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={delayMonthlyTrend} margin={{ top: 12, right: 12, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.9 0.01 145 / 0.7)" />
                      <XAxis dataKey="month" tick={{ fontSize: 10, fontWeight: 700 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10 }} allowDecimals={false} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} allowDecimals={false} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar
                        yAxisId="left"
                        dataKey="total"
                        name="Delay Reports"
                        radius={[4, 4, 0, 0]}
                        fill="oklch(0.62 0.16 155)"
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="avgDuration"
                        name="Avg Duration (min)"
                        stroke="oklch(0.59 0.15 236)"
                        strokeWidth={2}
                        dot={{ r: 2.5 }}
                        activeDot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card-glass p-3 sm:p-5 transition-all duration-300 hover:shadow-2xl overflow-hidden">
                <h3 className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)] mb-1">Delay Code × Report Category</h3>
                <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-2.5 sm:mb-3">Rows: Delay Code · Columns: Report Category</p>
                <div className="max-h-[250px] sm:max-h-[300px] overflow-auto rounded-xl border border-[oklch(0.9_0.02_145_/_0.7)]">
                  <table className="min-w-full text-[9px] sm:text-[10px]">
                    <thead className="sticky top-0 z-10 bg-[oklch(0.985_0.01_145)]">
                      <tr>
                        <th className="px-1.5 sm:px-2 py-1.5 sm:py-2 text-left font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Delay Code</th>
                        {delayByCategoryPivot.categories.map((category) => (
                          <th key={category} className="px-1.5 sm:px-2 py-1.5 sm:py-2 text-center font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap">{category}</th>
                        ))}
                        <th className="px-1.5 sm:px-2 py-1.5 sm:py-2 text-right font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {delayByCategoryPivot.rows.map((row) => (
                        <tr key={row.code} className="border-t border-[oklch(0.9_0.01_145_/_0.5)] hover:bg-[var(--surface-2)]/45">
                          <td className="px-1.5 sm:px-2 py-1 sm:py-1.5 font-bold text-[var(--text-primary)] whitespace-nowrap">{row.code}</td>
                          {delayByCategoryPivot.categories.map((category) => {
                            const value = row.values[category] || 0;
                            const tone = heatColor(value, delayByCategoryPivot.maxByCategory[category]);
                            const isClickable = value > 0;
                            return (
                              <td
                                key={`${row.code}-${category}`}
                                className={`px-1.5 sm:px-2 py-1 sm:py-1.5 text-center font-semibold ${isClickable ? 'cursor-pointer transition-transform hover:scale-[1.04]' : ''}`}
                                style={{ backgroundColor: tone.bg, color: tone.fg }}
                                onClick={() => {
                                  if (!isClickable) return;
                                  const filtered = delayCodeReports.filter(
                                    (report) => resolveDelayCode(report) === row.code && resolveCategory(report) === category
                                  );
                                  openDrilldown(filtered, `${row.code} — ${category}`);
                                }}
                              >
                                {value > 0 ? value : '-'}
                              </td>
                            );
                          })}
                          <td className="px-1.5 sm:px-2 py-1 sm:py-1.5 text-right font-black text-[var(--text-primary)]">{row.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 mb-3 sm:mb-4">
          <div className="card-glass p-3 sm:p-6 group transition-all duration-500 hover:shadow-2xl flex flex-col">
            <h3 className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Severity Distribution</h3>
            <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-3 sm:mb-4">Dimensi: Severity Level &middot; Metric: Total</p>
            {severityDistribution.length === 0 ? (
              <div className="flex-1 flex items-center justify-center min-h-[180px] text-sm text-gray-400">No severity data</div>
            ) : (
              <>
                <div className="flex-1 flex items-center justify-center min-h-[170px] sm:min-h-[200px]">
                  <ResponsiveContainer width="100%" height={200}>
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
                        onClick={(data) => {
                          if (!data || !data.name) return;
                          const filtered = severityReports.filter(r => resolveSeverityLevel(r) === data.name);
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
                <div className="grid gap-1.5 sm:gap-2 sm:grid-cols-2 mt-2">
                  {severityDistribution.map((item) => {
                    const total = severityDistribution.reduce((s, d) => s + d.value, 0);
                    const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                    return (
                      <div key={item.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-2.5 sm:px-3 py-2 sm:py-2.5">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                          <span className="text-[9px] sm:text-[10px] font-bold text-[var(--text-secondary)] truncate">{item.name}</span>
                        </div>
                        <div className="mt-1 flex items-baseline gap-1">
                          <span className="text-[13px] sm:text-sm font-black text-[var(--text-primary)]">{item.value}</span>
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
          <div className="card-glass p-3 sm:p-6 group transition-all duration-500 hover:shadow-2xl">
            <h3 className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-3 sm:mb-6 opacity-70">Severity by Branch</h3>
            {severityByBranch.length === 0 ? (
              <div className="flex items-center justify-center h-[170px] sm:h-[200px] text-sm text-gray-400">No data</div>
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
          <div className="card-glass p-3 sm:p-6 group transition-all duration-500 hover:shadow-2xl">
            <h3 className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-3 sm:mb-6 opacity-70">Severity by Airlines</h3>
            {severityByAirline.length === 0 ? (
              <div className="flex items-center justify-center h-[170px] sm:h-[200px] text-sm text-gray-400">No data</div>
            ) : (
              <CategoryBarList
                data={severityByAirline}
                color="oklch(0.55 0.14 240)"
                onClick={(item) => {
                  const filtered = severityReports.filter(r => resolveAirline(r) === item.name);
                  openDrilldown(filtered, `Severity by Airline: ${item.name}`);
                }}
              />
            )}
          </div>
        </div>

        {/* Severity by Report Category */}
        <div className="card-glass p-3 sm:p-6 group transition-all duration-500 hover:shadow-2xl overflow-hidden">
          <h3 className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Severity by Report Category</h3>
          <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-3 sm:mb-6">Rows: Report Category &middot; Columns: Severity Level</p>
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

              return (
                <div className="overflow-x-auto">
                  <div className="max-h-[220px] sm:max-h-[260px] overflow-y-auto">
                    <table className="w-full text-[9px] sm:text-xs min-w-[360px] sm:min-w-[400px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-slate-100 text-black border-b border-gray-300">
                          <th className="text-left py-1.5 sm:py-2 px-2 sm:px-3 font-black uppercase tracking-widest text-[9px]">Category</th>
                          {sevColumns.map(sev => (
                            <th key={sev} className="text-center py-1.5 sm:py-2 px-1.5 sm:px-2 font-black uppercase tracking-widest text-[9px]">{sev}</th>
                          ))}
                          <th className="text-center py-1.5 sm:py-2 px-1.5 sm:px-2 font-black uppercase tracking-widest text-[9px]">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {severityByCategory.map(row => {
                          const tC = heatColor(row.total, maxTotal);
                          return (
                            <tr key={row.category} className="border-b border-gray-100 hover:bg-gray-50">
                              <td className="py-1 sm:py-1.5 px-1.5 sm:px-2 font-medium text-gray-800">{row.category}</td>
                              {sevColumns.map(sev => {
                                const val = (row[sev] as number) || 0;
                                const c = heatColor(val, sevMaxes[sev]);
                                return (
                                  <td key={sev} className={`py-1 sm:py-1.5 px-1.5 sm:px-2 text-center font-medium ${val > 0 ? 'cursor-pointer hover:scale-105 transition-all' : ''}`} style={{ backgroundColor: c.bg, color: c.fg }} onClick={() => {
                                    if (val > 0) {
                                      const filtered = severityReports.filter(r => String(r.category || r.main_category || '').trim() === row.category && resolveSeverityLevel(r) === sev);
                                      openDrilldown(filtered, `${row.category} — ${sev}`);
                                    }
                                  }}>{val || '-'}</td>
                                );
                              })}
                              <td className="py-1 sm:py-1.5 px-1.5 sm:px-2 text-center font-bold" style={{ backgroundColor: tC.bg, color: tC.fg }}>{row.total}</td>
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
        subtitle="Arsip lengkap reports yang memiliki Delay Code dan/atau Severity Level (deduplicated)."
      >
        <div className="card-glass p-3 sm:p-6 group transition-all duration-500 hover:shadow-2xl">
          <h3 className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-[var(--text-muted)] mb-1 opacity-70">Delay Code & Severity Records</h3>
          <p className="text-[9px] sm:text-[10px] font-medium text-[var(--text-muted)] mb-3 sm:mb-6">Menampilkan {Math.min(archiveReports.length, reports.length)} records (sorted by newest)</p>
          <DelayDetailReportTable data={archiveReports} />
        </div>
      </SummarySectionCard>
      {DrilldownRenderer()}
    </div>
  );
}
