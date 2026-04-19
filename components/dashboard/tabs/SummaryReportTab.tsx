'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileStack,
  Plane,
  Shapes,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import type { ComparisonData, Report } from '@/types';
import { ExecutiveSummaryTables } from '@/components/dashboard/analyst/ExecutiveSummaryTables';
import { calculateComparisonData } from '@/lib/utils/comparison-utils';
import { SummarySectionCard } from './summary/SummarySectionCard';
import { SummaryDenseTable } from './summary/SummaryDenseTable';
import { SummaryDetailArchive } from './summary/SummaryDetailArchive';
import { MonthlyAreaWorkbookTable, type MonthlyAreaWorkbookRow } from './summary/MonthlyAreaWorkbookTable';
import { SummaryMatrixTable } from './summary/SummaryMatrixTable';
import {
  ChartCard,
  CustomTooltip,
  WrappedYAxisTick,
  ResponsiveContainer,
  KpiCard,
  CategoryBarList,
  REFERENCE_COLORS,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
} from './shared/chart-ui';
import type {
  SummaryAirlineRow,
  SummaryAreaRow,
  SummaryCategorySlice,
  SummaryDetailRow,
  SummaryKpiItem,
  SummaryMatrixData,
  SummaryMatrixRow,
  SummaryMetricRow,
  SummaryMonthlyRow,
  SummaryRootCauseAreaRow,
} from './summary/types';
import { normalizeText } from './summary/summary-utils';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

interface SummaryReportTabProps {
  reports: Report[];
}

const CATEGORY_FILLS = {
  accident: 'oklch(0.55 0.18 25)',
  complaint: 'oklch(0.62 0.2 25)',
  irregularity: 'oklch(0.68 0.17 165)',
  compliment: 'oklch(0.68 0.16 205)',
};

const MATRIX_MODES = [
  { id: 'branch', label: 'By Branch' },
  { id: 'airline', label: 'By Airline' },
] as const;

type MatrixMode = (typeof MATRIX_MODES)[number]['id'];

const SCHEMA_TABS = [
  { id: 'category_area', label: 'Category Area' },
  { id: 'identification_root', label: 'Identification of Root' },
] as const;

type SchemaTab = (typeof SCHEMA_TABS)[number]['id'];

export function SummaryReportTab({ reports }: SummaryReportTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();
  const deferredReports = useDeferredValue(reports);
  const [matrixMode, setMatrixMode] = useState<MatrixMode>('branch');
  const [schemaTab, setSchemaTab] = useState<SchemaTab>('category_area');
  const [comparisonBranch, setComparisonBranch] = useState('all');
  const [comparisonAirline, setComparisonAirline] = useState('all');
  const [comparisonArea, setComparisonArea] = useState('all');

  const kpis = useMemo<SummaryKpiItem[]>(() => {
    const branches = new Set(deferredReports.map((report) => report.stations?.code || report.branch).filter(Boolean));
    const airlines = new Set(deferredReports.map((report) => report.airlines || report.airline).filter(Boolean));
    const complaints = deferredReports.filter((report) => report.category === 'Complaint').length;
    const compliments = deferredReports.filter((report) => report.category === 'Compliment').length;
    const open = deferredReports.filter((report) => report.status === 'OPEN').length;
    const closed = deferredReports.filter((report) => report.status === 'CLOSED').length;

    return [
      { key: 'total', label: 'Reports', value: deferredReports.length, description: '', tone: 'volume' },
      { key: 'branches', label: 'Branch', value: branches.size, description: '', tone: 'volume' },
      { key: 'airlines', label: 'Airlines', value: airlines.size, description: '', tone: 'volume' },
      { key: 'complaints', label: 'Complaint', value: complaints, description: '', tone: 'mix' },
      { key: 'compliments', label: 'Compliment Report', value: compliments, description: '', tone: 'mix' },
      { key: 'open', label: 'Report Open', value: open, description: '', tone: 'workflow' },
      { key: 'closed', label: 'Report Closed', value: closed, description: '', tone: 'workflow' },
    ];
  }, [deferredReports]);

  const categoryData = useMemo<SummaryCategorySlice[]>(() => {
    const counts = {
      accident: 0,
      complaint: 0,
      irregularity: 0,
      compliment: 0,
    };

    deferredReports.forEach((report) => {
      const category = (report.category || '').toLowerCase();
      if (category.includes('complai')) counts.complaint += 1;
      else if (category.includes('irreg')) counts.irregularity += 1;
      else if (category.includes('complim')) counts.compliment += 1;
      else if (category.includes('accid') || report.accident_incident) counts.accident += 1;
    });

    return [
      { name: 'Accident / Incident', value: counts.accident, fill: CATEGORY_FILLS.accident },
      { name: 'Complaint', value: counts.complaint, fill: CATEGORY_FILLS.complaint },
      { name: 'Irregularity', value: counts.irregularity, fill: CATEGORY_FILLS.irregularity },
      { name: 'Compliment', value: counts.compliment, fill: CATEGORY_FILLS.compliment },
    ].filter((item) => item.value > 0);
  }, [deferredReports]);

  const monthlyData = useMemo<SummaryMonthlyRow[]>(() => {
    const counts: Record<string, { month: string; shortMonth: string; value: number; year: number; monthIndex: number }> = {};

    deferredReports.forEach((report) => {
      const dateStr = report.date_of_event || report.created_at;
      if (!dateStr) return;

      let d: Date;
      if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        // Pure date string (YYYY-MM-DD) — parse without timezone shift
        const [y, m, day] = dateStr.split('-').map(Number);
        d = new Date(y, m - 1, day);
      } else {
        // ISO string or other format — extract date parts to avoid timezone issues
        const parsed = new Date(dateStr);
        if (Number.isNaN(parsed.getTime())) return;
        // Use UTC getters to preserve the original calendar date from the API
        d = new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
      }
      if (Number.isNaN(d.getTime())) return;

      const year = d.getFullYear();
      const monthIndex = d.getMonth();
      const monthName = d.toLocaleString('en-US', { month: 'long' });
      const twoDigitYear = String(year).slice(-2);
      const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      const label = `${monthName} ${year}`;

      if (!counts[key]) {
        counts[key] = {
          month: label,
          shortMonth: `${monthName.slice(0, 3).toUpperCase()} '${twoDigitYear}`,
          value: 0,
          year,
          monthIndex,
        };
      }
      counts[key].value += 1;
    });

    // Sort ascending: oldest month first (top of chart = oldest)
    return Object.values(counts)
      .sort((left, right) => {
        if (left.year !== right.year) return left.year - right.year;
        return left.monthIndex - right.monthIndex;
      });
  }, [deferredReports]);

  const airlineRows = useMemo<SummaryAirlineRow[]>(() => {
    const grouped: Record<string, SummaryAirlineRow> = {};

    deferredReports.forEach((report) => {
      const branch = normalizeText(report.stations?.code || report.branch || 'Unknown');
      const airline = normalizeText(report.airlines || report.airline || 'Unknown');
      const key = `${branch}::${airline}`;

      if (!grouped[key]) {
        grouped[key] = {
          id: key,
          branch,
          airline,
          accident: 0,
          complaint: 0,
          irregularity: 0,
          compliment: 0,
          total: 0,
        };
      }

      const category = (report.category || '').toLowerCase();
      if (category.includes('accid') || report.accident_incident) grouped[key].accident += 1;
      else if (category.includes('complai')) grouped[key].complaint += 1;
      else if (category.includes('irreg')) grouped[key].irregularity += 1;
      else if (category.includes('complim')) grouped[key].compliment += 1;

      grouped[key].total += 1;
    });

    return Object.values(grouped).sort((left, right) => right.total - left.total);
  }, [deferredReports]);

  const caseClassificationRows = useMemo<SummaryMetricRow[]>(
    () => aggregateMetricRows(deferredReports, 'case_classification'),
    [deferredReports]
  );

  const rootCauseRows = useMemo<SummaryMetricRow[]>(
    () => aggregateMetricRows(deferredReports, 'identification_of_root'),
    [deferredReports]
  );

  const areaPanels = useMemo(
    () => ({
      landside: aggregateAreaRows(
        deferredReports,
        (report) => Boolean(report.terminal_area_category) || String(report.area || '').toLowerCase().includes('terminal'),
        'terminal_area_category'
      ),
      airside: aggregateAreaRows(
        deferredReports,
        (report) => Boolean(report.apron_area_category) || String(report.area || '').toLowerCase().includes('apron'),
        'apron_area_category'
      ),
      general: aggregateAreaRows(
        deferredReports,
        (report) => Boolean(report.general_category) || String(report.area || '').toLowerCase().includes('general'),
        'general_category'
      ),
    }),
    [deferredReports]
  );

  const workbookTables = useMemo(
    () => ({
      landside: aggregateWorkbookRowsByArea(
        deferredReports,
        (report) => Boolean(report.terminal_area_category) || String(report.area || '').toLowerCase().includes('terminal'),
        'terminal_area_category'
      ),
      airside: aggregateWorkbookRowsByArea(
        deferredReports,
        (report) => Boolean(report.apron_area_category) || String(report.area || '').toLowerCase().includes('apron'),
        'apron_area_category'
      ),
      general: aggregateWorkbookRowsByArea(
        deferredReports,
        (report) => Boolean(report.general_category) || String(report.area || '').toLowerCase().includes('general'),
        'general_category'
      ),
    }),
    [deferredReports]
  );

  const rootCauseAreaPanels = useMemo(
    () => ({
      landside: aggregateRootCauseByArea(
        deferredReports,
        (report) => Boolean(report.terminal_area_category && String(report.terminal_area_category).trim()),
        'terminal_area_category'
      ),
      airside: aggregateRootCauseByArea(
        deferredReports,
        (report) => Boolean(report.apron_area_category && String(report.apron_area_category).trim()),
        'apron_area_category'
      ),
      general: aggregateRootCauseByArea(
        deferredReports,
        (report) => Boolean(report.general_category && String(report.general_category).trim()),
        'general_category'
      ),
    }),
    [deferredReports]
  );

  const rootWorkbookTables = useMemo(
    () => ({
      primaryIndicators: aggregateRootWorkbookRows(
        deferredReports,
        (report) => resolvePrimaryIndicatorLabel(report)
      ),
      rootCauseResult: aggregateRootWorkbookRows(
        deferredReports,
        (report) => resolveRootCauseResultLabel(report)
      ),
    }),
    [deferredReports]
  );

  const matrices = useMemo<{ branch: SummaryMatrixData; airline: SummaryMatrixData }>(() => {
    const branchBuckets: Record<string, Record<string, number>> = {};
    const branchColumnTotals: Record<string, number> = {};
    const airlineBuckets: Record<string, Record<string, number>> = {};
    const airlineColumnTotals: Record<string, number> = {};

    deferredReports.forEach((report) => {
      const label = normalizeText(report.case_classification);
      if (!label || label === '-' || label.toLowerCase() === 'unknown') return;
      const branch = normalizeText(report.stations?.code || report.branch || 'Unknown').toUpperCase();
      const airline = normalizeText(report.airlines || report.airline || 'Unknown');

      if (!branchBuckets[label]) branchBuckets[label] = {};
      if (!airlineBuckets[label]) airlineBuckets[label] = {};

      branchBuckets[label][branch] = (branchBuckets[label][branch] || 0) + 1;
      airlineBuckets[label][airline] = (airlineBuckets[label][airline] || 0) + 1;

      branchColumnTotals[branch] = (branchColumnTotals[branch] || 0) + 1;
      airlineColumnTotals[airline] = (airlineColumnTotals[airline] || 0) + 1;
    });

    return {
      branch: createMatrixData(branchBuckets, branchColumnTotals),
      airline: createMatrixData(airlineBuckets, airlineColumnTotals),
    };
  }, [deferredReports]);

  const detailRows = useMemo<SummaryDetailRow[]>(() => {
    return deferredReports.map((report) => {
      const dateSource = report.date_of_event || report.created_at;
      const parsedDate = new Date(dateSource);
      const rawDate = Number.isNaN(parsedDate.getTime()) ? 0 : parsedDate.getTime();

      return {
        id: report.id,
        date: rawDate > 0 ? parsedDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-',
        rawDate,
        branch: normalizeText(report.stations?.code || report.branch || '-').toUpperCase(),
        airline: normalizeText(report.airlines || report.airline || 'Non Airline Case'),
        flight: normalizeText(report.flight_number || '#N/A'),
        category: normalizeText(report.category || '-'),
        breakdown: normalizeText(report.breakdown_caused || '-'),
        rootSummary: normalizeText(report.identification_of_root || '-'),
        detail: normalizeText(report.description || report.report || '-'),
        detailRoot: normalizeText(report.root_caused || report.identification_of_root || '-'),
        action: normalizeText(report.action_taken || '-'),
        preventive: normalizeText(report.preventive_action || '-'),
        status: normalizeText(report.status || '-'),
      };
    });
  }, [deferredReports]);

  const comparisonBranchOptions = useMemo(
    () =>
      Array.from(new Set(deferredReports.map((report) => normalizeText(report.stations?.code || report.branch || '')).filter(Boolean))).sort(),
    [deferredReports]
  );

  const comparisonAirlineOptions = useMemo(
    () =>
      Array.from(new Set(deferredReports.map((report) => normalizeText(report.airlines || report.airline || '')).filter(Boolean))).sort(),
    [deferredReports]
  );

  const comparisonAreaOptions = useMemo(
    () => Array.from(new Set(deferredReports.map((report) => normalizeText(report.area || '')).filter(Boolean))).sort(),
    [deferredReports]
  );

  const filteredComparisonReports = useMemo(() => {
    let nextReports = [...deferredReports];

    if (comparisonBranch !== 'all') {
      nextReports = nextReports.filter(
        (report) => normalizeText(report.stations?.code || report.branch || '') === comparisonBranch
      );
    }

    if (comparisonAirline !== 'all') {
      nextReports = nextReports.filter(
        (report) => normalizeText(report.airlines || report.airline || '') === comparisonAirline
      );
    }

    if (comparisonArea !== 'all') {
      nextReports = nextReports.filter((report) => normalizeText(report.area || '') === comparisonArea);
    }

    return nextReports;
  }, [
    deferredReports,
    comparisonAirline,
    comparisonArea,
    comparisonBranch,
  ]);

  const comparisonData = useMemo<ComparisonData>(() => calculateComparisonData(filteredComparisonReports), [filteredComparisonReports]);

  const activeMatrix = matrixMode === 'branch' ? matrices.branch : matrices.airline;
  const totalCategoryCount = categoryData.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="space-y-6">
      {/* ── Section 1: Executive Overview ── */}
      <SummarySectionCard
        title="Overview"
        subtitle="Executive summary — key metrics and current operational snapshot"
      >
        <div className="space-y-6">
          {/* KPI Row — CGO-style KpiCard grid */}
          <div className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
            <KpiCard label="Total Reports" value={kpis.find((k) => k.key === 'total')?.value ?? 0} icon={FileStack} accent="oklch(0.55 0.14 240)" />
            <KpiCard label="Branches" value={kpis.find((k) => k.key === 'branches')?.value ?? 0} icon={Building2} accent="oklch(0.65 0.18 160)" />
            <KpiCard label="Airlines" value={kpis.find((k) => k.key === 'airlines')?.value ?? 0} icon={Plane} accent="oklch(0.6 0.14 240)" />
            <KpiCard label="Complaints" value={kpis.find((k) => k.key === 'complaints')?.value ?? 0} icon={AlertCircle} accent="oklch(0.6 0.18 25)" />
            <KpiCard label="Compliments" value={kpis.find((k) => k.key === 'compliments')?.value ?? 0} icon={Shapes} accent="oklch(0.8 0.15 80)" />
            <KpiCard label="Report Open" value={kpis.find((k) => k.key === 'open')?.value ?? 0} icon={Clock} accent="oklch(0.72 0.16 80)" />
            <KpiCard label="Report Closed" value={kpis.find((k) => k.key === 'closed')?.value ?? 0} icon={CheckCircle2} accent="oklch(0.55 0.18 145)" />
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Category Distribution — Pie Chart */}
            <ChartCard title="Category Distribution" accent="oklch(0.65 0.18 160)">
              <div className="h-[220px] sm:h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={72}
                      outerRadius={98}
                      strokeWidth={0}
                      paddingAngle={2}
                      label={renderPieLabel}
                      labelLine={PIE_LABEL_LINE_PROPS}
                      onClick={(data: any) => {
                        const name = data.name || data.payload?.name;
                        if (!name) return;
                        const filtered = deferredReports.filter(r => {
                            const cat = (r.category || '').toLowerCase();
                            if (name === 'Accident / Incident') return cat.includes('accid') || r.accident_incident;
                            if (name === 'Complaint') return cat.includes('complai');
                            if (name === 'Irregularity') return cat.includes('irreg');
                            if (name === 'Compliment') return cat.includes('complim');
                            return false;
                        });
                        openDrilldown(filtered, `Category: ${name}`);
                      }}
                      className="cursor-pointer"
                    >
                      {categoryData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <text
                      x="50%"
                      y="48%"
                      textAnchor="middle"
                      className="fill-[var(--text-muted)] text-[11px] font-black uppercase tracking-[0.24em]"
                    >
                      TOTAL
                    </text>
                    <text
                      x="50%"
                      y="57%"
                      textAnchor="middle"
                      className="fill-[var(--text-primary)] text-[28px] font-black"
                    >
                      {totalCategoryCount}
                    </text>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {categoryData.map((item) => {
                  const share = totalCategoryCount > 0 ? Math.round((item.value / totalCategoryCount) * 100) : 0;

                  return (
                    <div key={item.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.fill }} />
                        <span className="min-w-0 break-words text-[0.74rem] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                          {item.name}
                        </span>
                      </div>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="font-mono text-lg font-black text-[var(--text-primary)]">{item.value}</span>
                        <span className="text-[0.72rem] font-semibold text-[var(--text-muted)]">{share}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ChartCard>

            {/* Monthly Trend — Bar Chart (CGO style) */}
            <ChartCard title="Monthly Trend" accent="oklch(0.6 0.14 240)">
              <div className="max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
                <div style={{ height: Math.max(200, monthlyData.length * 50) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyData}
                      layout="vertical"
                      margin={{ top: 4, right: 40, left: 40, bottom: 4 }}
                      barCategoryGap="30%"
                    >
                      <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                      <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="shortMonth" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={110} interval={0} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar 
                        dataKey="value" 
                        name="Count" 
                        fill={REFERENCE_COLORS.irregularity} 
                        radius={[0, 4, 4, 0]} 
                        maxBarSize={28}
                        onClick={(data: any) => {
                          if (!data || !data.shortMonth) return;
                          const filtered = deferredReports.filter((report) => {
                            const dateStr = report.date_of_event || report.created_at;
                            if (!dateStr) return false;
                            
                            let d: Date;
                            if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
                              const [y, m, day] = dateStr.split('-').map(Number);
                              d = new Date(y, m - 1, day);
                            } else {
                              const parsed = new Date(dateStr);
                              if (Number.isNaN(parsed.getTime())) return false;
                              d = new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
                            }
                            
                            const monthName = d.toLocaleString('en-US', { month: 'long' });
                            const shortMonthStr = `${monthName.slice(0, 3).toUpperCase()} '${String(d.getFullYear()).slice(-2)}`;
                            return shortMonthStr === data.shortMonth;
                          });
                          openDrilldown(filtered, `Tingkat Laporan: ${data.shortMonth}`);
                        }}
                        className="cursor-pointer hover:opacity-80 transition-opacity"
                      >
                        <LabelList dataKey="value" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </ChartCard>
          </div>

          {/* Airline Category Breakdown — DenseTable wrapped in ChartCard */}
          <ChartCard title="Airline Category Breakdown" accent="oklch(0.6 0.2 25)">
            <div className="h-[340px] sm:h-[460px] min-h-0">
              <SummaryDenseTable
                data={airlineRows}
                rowKey={(row) => row.id}
                itemsPerPage={7}
                initialSort={{ columnId: 'total', direction: 'desc' }}
                columns={[
                  {
                    id: 'branch',
                    header: 'Branch',
                    accessor: (row) => <span className="font-mono font-bold">{row.branch}</span>,
                    sortValue: (row) => row.branch,
                    minWidth: '88px',
                  },
                  {
                    id: 'airline',
                    header: 'Airline',
                    accessor: (row) => <span title={row.airline}>{row.airline}</span>,
                    sortValue: (row) => row.airline,
                    minWidth: '180px',
                  },
                  {
                    id: 'accident',
                    header: 'Accident / Incident',
                    accessor: (row) => row.accident || '\u2013',
                    sortValue: (row) => row.accident,
                    align: 'right',
                  },
                  {
                    id: 'complaint',
                    header: 'Complaint',
                    accessor: (row) => row.complaint || '\u2013',
                    sortValue: (row) => row.complaint,
                    align: 'right',
                  },
                  {
                    id: 'irregularity',
                    header: 'Irregularity',
                    accessor: (row) => row.irregularity || '\u2013',
                    sortValue: (row) => row.irregularity,
                    align: 'right',
                  },
                  {
                    id: 'compliment',
                    header: 'Compliment',
                    accessor: (row) => row.compliment || '\u2013',
                    sortValue: (row) => row.compliment,
                    align: 'right',
                  },
                  {
                    id: 'total',
                    header: 'Total',
                    accessor: (row) => <span className="font-mono font-black text-[var(--brand-emerald-700)]">{row.total}</span>,
                    sortValue: (row) => row.total,
                    align: 'right',
                  },
                ]}
              />
            </div>
          </ChartCard>
        </div>
      </SummarySectionCard>

      {/* ── Section 1.5: Trend Analysis (MoM & YoY) ── */}
      <SummarySectionCard
        title="Trend Analysis"
        subtitle="Month-over-Month and Year-over-Year"
      >
        <div className="space-y-6">
          {/* Simplified Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                Branch
              </label>
              <select
                value={comparisonBranch}
                onChange={(event) => setComparisonBranch(event.target.value)}
                className="h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 outline-none transition-colors focus:border-emerald-500"
              >
                <option value="all">All Branches</option>
                {comparisonBranchOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                Airline
              </label>
              <select
                value={comparisonAirline}
                onChange={(event) => setComparisonAirline(event.target.value)}
                className="h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 outline-none transition-colors focus:border-emerald-500"
              >
                <option value="all">All Airlines</option>
                {comparisonAirlineOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                Area
              </label>
              <select
                value={comparisonArea}
                onChange={(event) => setComparisonArea(event.target.value)}
                className="h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 outline-none transition-colors focus:border-emerald-500"
              >
                <option value="all">All Areas</option>
                {comparisonAreaOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Simplified Trend Line Chart - Responsive with horizontal scroll */}
          <div className="rounded-2xl border border-slate-200/70 bg-white p-3 sm:p-4 shadow-sm overflow-hidden">
            {/* Horizontal scroll container for chart */}
            <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-slate-50">
              <div className="min-w-[600px] h-[180px] sm:h-[250px] md:h-[300px] lg:min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={comparisonData.monthlyTrend} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.92 0.02 90)" />
                    <XAxis 
                      dataKey="month" 
                      tick={{ fontSize: 10, fill: 'oklch(0.5 0.03 250)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'oklch(0.88 0.02 90)' }}
                      interval={0}
                      angle={-45}
                      textAnchor="end"
                      height={50}
                    />
                    <YAxis 
                      tick={{ fontSize: 10, fill: 'oklch(0.5 0.03 250)' }}
                      tickLine={false}
                      axisLine={{ stroke: 'oklch(0.88 0.02 90)' }}
                      width={35}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: 'oklch(0.99 0.01 90)',
                        border: '1px solid oklch(0.9 0.02 90)',
                        borderRadius: '12px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend 
                      wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
                      iconType="line"
                      iconSize={12}
                    />
                    {/* Total - Dashed line (Slate - neutral aggregate) */}
                    <Line 
                      type="monotone" 
                      dataKey="total" 
                      name="Total"
                      stroke="#64748b"
                      strokeWidth={2.5}
                      strokeDasharray="8 4"
                      dot={{ fill: '#64748b', strokeWidth: 2, r: 4 }}
                      activeDot={{ r: 5, strokeWidth: 2 }}
                    />
                    {/* Irregularity - Solid line (Rose - danger/alert) */}
                    <Line 
                      type="monotone" 
                      dataKey="irregularity" 
                      name="Irregularity"
                      stroke="#e11d48"
                      strokeWidth={2.5}
                      dot={{ fill: '#e11d48', strokeWidth: 2, r: 4 }}
                    />
                    {/* Complaint - Solid line (Amber - warning/attention) */}
                    <Line 
                      type="monotone" 
                      dataKey="complaint" 
                      name="Complaint"
                      stroke="#f59e0b"
                      strokeWidth={2.5}
                      dot={{ fill: '#f59e0b', strokeWidth: 2, r: 4 }}
                    />
                    {/* Compliment - Solid line (Emerald - positive/success) */}
                    <Line 
                      type="monotone" 
                      dataKey="compliment" 
                      name="Compliment"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      dot={{ fill: '#10b981', strokeWidth: 2, r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Detailed Trend Comparison Table - Fully Responsive */}
          {(() => {
            const allTrend = comparisonData.monthlyTrend;
            const trend = allTrend.slice(-6).reverse();
            
            const byYear: Record<string, typeof trend> = {};
            allTrend.forEach(item => {
              const year = item.month.split(' ')[0];
              if (!byYear[year]) byYear[year] = [];
              byYear[year].push(item);
            });
            const years = Object.keys(byYear).sort((a, b) => Number(b) - Number(a));
            const currentYear = years[0];
            const prevYear = years[1];
            
            const calcDelta = (curr: number, prev: number) => {
              if (prev === 0) return null;
              return ((curr - prev) / prev) * 100;
            };
            
            const DeltaBadge = ({ delta, size = 'sm' }: { delta: number | null; size?: 'sm' | 'lg' }) => {
              if (delta === null || isNaN(delta)) {
                return <span className={`font-bold px-1 py-0.5 rounded-full bg-slate-100 text-slate-500 ${size === 'lg' ? 'text-xs' : 'text-[10px]'} px-2`}>N/A</span>;
              }
              const isImprovement = delta > 0;
              const isDecline = delta < 0;
              return (
                <span className={`inline-flex items-center gap-0.5 font-bold px-1.5 py-0.5 rounded-full ${
                  size === 'lg' ? 'text-xs px-2' : 'text-[10px]'
                } ${
                  isImprovement ? 'bg-emerald-100 text-emerald-700' : isDecline ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'
                }`}>
                  {delta > 0 ? '↑' : delta < 0 ? '↓' : '→'} {Math.abs(delta).toFixed(1)}%
                </span>
              );
            };
            
            const metrics = [
              { key: 'total', label: 'Total', shortLabel: 'Total', color: '#64748b', better: 'less' },
              { key: 'irregularity', label: 'Irregularity', shortLabel: 'Irr.', color: '#e11d48', better: 'less' },
              { key: 'complaint', label: 'Complaint', shortLabel: 'Comp.', color: '#f59e0b', better: 'less' },
              { key: 'compliment', label: 'Compliment', shortLabel: 'Cmpl.', color: '#10b981', better: 'more' },
            ];
            
            const getBetterText = (better: string) => better === 'more' ? '↑ is improvement' : '↓ is improvement';
            
            return (
              <div className="space-y-3 sm:space-y-4">
                <div className="rounded-xl sm:rounded-2xl border border-slate-200/70 bg-white shadow-sm overflow-hidden">
                  {/* Mobile: Card-based view */}
                  <div className="block sm:hidden">
                    <div className="flex items-center px-3 py-2 bg-slate-50 border-b border-slate-200/60">
                      <span className="w-1/2 text-[10px] font-black uppercase tracking-wider text-slate-500">Period</span>
                      <div className="w-1/2 grid grid-cols-2 gap-1">
                        {metrics.map(m => (
                          <div key={m.key} className="text-center">
                            <span className="text-[9px] font-black uppercase tracking-wider" style={{ color: m.color }}>{m.shortLabel}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center px-3 py-1.5 bg-slate-100/50 border-b border-slate-200/40">
                      <span className="w-1/2 text-[8px] text-slate-400 italic">Direction:</span>
                      <div className="w-1/2 grid grid-cols-2 gap-1">
                        {metrics.map(m => (
                          <div key={m.key} className="text-center">
                            <span className="text-[8px] text-slate-400 italic">{getBetterText(m.better)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {trend.map((item, idx) => {
                      const originalIdx = allTrend.length - 1 - idx;
                      const prevItem = originalIdx > 0 ? allTrend[originalIdx - 1] : null;
                      const isCurrentMonth = idx === 0;
                      
                      return (
                        <div key={item.month} className={`p-3 border-b border-slate-100 last:border-b-0 ${isCurrentMonth ? 'bg-emerald-50/50' : ''}`}>
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-bold text-slate-700 text-sm">{item.month}</span>
                            {isCurrentMonth && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500 text-white uppercase">Current</span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {metrics.map(m => {
                              const curr = item[m.key as keyof typeof item] as number || 0;
                              const prev = prevItem ? prevItem[m.key as keyof typeof prevItem] as number || 0 : 0;
                              const delta = calcDelta(curr, prev);
                              
                              return (
                                <div key={m.key} className="flex items-center justify-between bg-slate-50 rounded-lg px-2 py-1.5">
                                  <span className="text-[10px] font-medium" style={{ color: m.color }}>{m.shortLabel}</span>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-bold text-slate-700">{curr}</span>
                                    {prevItem && <DeltaBadge delta={delta} />}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  
                  {/* Tablet/Desktop: Table view */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-xs min-w-[500px]">
                      <thead>
                        <tr className="bg-slate-100 border-b-2 border-slate-300">
                          <th className="px-3 py-2.5 lg:px-4 lg:py-3 text-left font-black uppercase tracking-wider text-slate-600 whitespace-nowrap">Period</th>
                          {metrics.map(m => (
                            <th key={m.key} className="px-3 py-2.5 lg:px-4 lg:py-3 text-center font-black uppercase tracking-wider whitespace-nowrap" style={{ color: m.color }}>
                              <span className="hidden md:inline">{m.label}</span>
                              <span className="md:hidden">{m.shortLabel}</span>
                            </th>
                          ))}
                        </tr>
                        <tr className="bg-slate-50/50">
                          <td className="px-3 py-1.5 lg:px-4 lg:py-2 text-[9px] text-slate-400 italic">Direction:</td>
                          {metrics.map(m => (
                            <td key={m.key} className="px-3 py-1.5 lg:px-4 lg:py-2 text-center text-[9px] text-slate-400 italic">
                              {getBetterText(m.better)}
                            </td>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {trend.map((item, idx) => {
                          const originalIdx = allTrend.length - 1 - idx;
                          const prevItem = originalIdx > 0 ? allTrend[originalIdx - 1] : null;
                          const isCurrentMonth = idx === 0;
                          
                          return (
                            <tr key={item.month} className={`${isCurrentMonth ? 'bg-emerald-50/50' : ''} hover:bg-slate-50/50 transition-colors`}>
                              <td className="px-3 py-2.5 lg:px-4 lg:py-3 font-bold text-slate-700 whitespace-nowrap text-xs sm:text-sm">
                                {item.month}
                                {isCurrentMonth && <span className="ml-1.5 sm:ml-2 text-[9px] sm:text-[10px] font-black px-1 sm:px-1.5 py-0.5 rounded-full bg-emerald-500 text-white uppercase">Current</span>}
                              </td>
                              {metrics.map(m => {
                                const curr = item[m.key as keyof typeof item] as number || 0;
                                const prev = prevItem ? prevItem[m.key as keyof typeof prevItem] as number || 0 : 0;
                                const delta = calcDelta(curr, prev);
                                
                                return (
                                  <td key={m.key} className="px-3 py-2.5 lg:px-4 lg:py-3 text-center">
                                    <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                                      <span className="font-bold text-slate-700 text-xs sm:text-sm">{curr}</span>
                                      {prevItem && <DeltaBadge delta={delta} />}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                      {years.length >= 2 && currentYear && prevYear && (
                        <tfoot>
                          <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold">
                            <td className="px-3 py-2.5 lg:px-4 lg:py-3 text-slate-600 whitespace-nowrap text-xs sm:text-sm">
                              <div className="flex items-center gap-1">
                                <span className="text-slate-800">{currentYear}</span>
                                <span className="text-slate-400">vs</span>
                                <span className="text-slate-500">{prevYear}</span>
                              </div>
                            </td>
                            {metrics.map(m => {
                              const currTotal = byYear[currentYear]?.reduce((sum, item) => sum + (item[m.key as keyof typeof item] as number || 0), 0) || 0;
                              const prevTotal = byYear[prevYear]?.reduce((sum, item) => sum + (item[m.key as keyof typeof item] as number || 0), 0) || 0;
                              const delta = calcDelta(currTotal, prevTotal);
                              
                              return (
                                <td key={m.key} className="px-3 py-2.5 lg:px-4 lg:py-3 text-center">
                                  <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                                    <span className="font-bold text-xs sm:text-sm" style={{ color: m.color }}>{currTotal}</span>
                                    <DeltaBadge delta={delta} size="lg" />
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
                
                {/* Legend */}
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:gap-6 text-[9px] sm:text-[10px] text-slate-500 px-2">
                  <span className="flex items-center gap-1">
                    <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-emerald-100 text-emerald-700 font-black text-[8px] sm:text-[10px]">↓</span> 
                    <span className="hidden xs:inline">Improving</span>
                    <span className="xs:hidden">Imp.</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-rose-100 text-rose-700 font-black text-[8px] sm:text-[10px]">↑</span> 
                    <span className="hidden xs:inline">Worsening</span>
                    <span className="xs:hidden">Wors.</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-slate-100 text-slate-600 font-black text-[8px] sm:text-[10px]">→</span> 
                    <span className="hidden xs:inline">No Change</span>
                    <span className="xs:hidden">Same</span>
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </SummarySectionCard>

      {/* ── Section 1.6: Monthly Workbook ── */}
      <SummarySectionCard
        title="Monthly Workbook"
        subtitle="Complete 12-month breakdown per area and root cause category"
        toolbar={
          <div className="inline-flex rounded-full border border-[oklch(0.9_0.01_90_/_0.85)] bg-white/85 p-1">
            {SCHEMA_TABS.map((tab) => {
              const active = schemaTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSchemaTab(tab.id)}
                  className={`rounded-full px-4 py-2 text-[0.72rem] font-black uppercase tracking-[0.18em] transition-all ${
                    active
                      ? 'bg-[var(--brand-emerald-500)] text-white shadow-[0_10px_24px_-16px_oklch(0.65_0.18_160_/_0.7)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        }
      >
        {schemaTab === 'category_area' ? (
          <div className="grid grid-cols-1 gap-5">
            <MonthlyAreaWorkbookTable
              title="Category by Landside Area / Terminal Area"
              rows={workbookTables.landside}
            />
            <MonthlyAreaWorkbookTable
              title="Category by Airside / Apron Area"
              rows={workbookTables.airside}
            />
            <MonthlyAreaWorkbookTable
              title="Category by General Service Area"
              rows={workbookTables.general}
            />
          </div>
        ) : null}

        {schemaTab === 'identification_root' ? (
          <div className="grid grid-cols-1 gap-5">
            <MonthlyAreaWorkbookTable
              title="Airlines Report - Primary Indicators of Root"
              rows={rootWorkbookTables.primaryIndicators}
              detailHeader="Primary Indicators of Root"
              totalDetailLabel="All Primary Indicators"
            />
            <MonthlyAreaWorkbookTable
              title="Airlines Report - Root Cause Result"
              rows={rootWorkbookTables.rootCauseResult}
              detailHeader="Root Cause Result"
              totalDetailLabel="All Root Cause Result"
            />
          </div>
        ) : null}
      </SummarySectionCard>

      {/* ── Section 2: Classification & Root Cause ── */}
      <SummarySectionCard
        title="Case Classification and Root Cause Report"
        subtitle="Classification breakdown and root cause analysis by operational area"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Case Classification — wrapped in card-glass with CategoryBarList */}
            <ChartCard title="Case Classification" accent="oklch(0.65 0.18 160)">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[9px] text-[var(--text-muted)] font-black uppercase tracking-widest">Classification</span>
                <span className="text-[9px] text-[var(--text-muted)] font-black uppercase tracking-widest">Total</span>
              </div>
              <CategoryBarList 
                data={caseClassificationRows} 
                color="oklch(0.65 0.18 160)" 
                onClick={(item) => {
                  const filtered = deferredReports.filter(r => normalizeText(r.case_classification) === item.name);
                  openDrilldown(filtered, `Classification: ${item.name}`);
                }}
              />
            </ChartCard>

            {/* Root Cause Identification — wrapped in card-glass with CategoryBarList */}
            <ChartCard title="Root Cause Identification" accent="oklch(0.6 0.2 25)">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[9px] text-[var(--text-muted)] font-black uppercase tracking-widest">Root Cause</span>
                <span className="text-[9px] text-[var(--text-muted)] font-black uppercase tracking-widest">Total</span>
              </div>
              <CategoryBarList 
                data={rootCauseRows} 
                color="oklch(0.65 0.18 160)" 
                onClick={(item) => {
                  const filtered = deferredReports.filter(r => normalizeText(r.identification_of_root) === item.name);
                  openDrilldown(filtered, `Root Cause: ${item.name}`);
                }}
              />
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <AreaBreakdownPanel
              title="Landside Area"
              subtitle=""
              accent="oklch(0.65 0.18 160)"
              rows={areaPanels.landside}
            />
            <AreaBreakdownPanel
              title="Airside Area"
              subtitle=""
              accent="oklch(0.6 0.14 240)"
              rows={areaPanels.airside}
            />
            <AreaBreakdownPanel
              title="General Service"
              subtitle=""
              accent="oklch(0.8 0.15 80)"
              rows={areaPanels.general}
            />
          </div>
        </div>
      </SummarySectionCard>

      {/* ── Section 3: Hotspot Matrix ── */}
      <SummarySectionCard
        title="Breakdown of Identified Causes by Branch & Airlines"
        subtitle="Cross-tabulation of case classifications across branches and airlines"
        toolbar={
          <div className="inline-flex rounded-full border border-[oklch(0.9_0.01_90_/_0.85)] bg-white/85 p-1">
            {MATRIX_MODES.map((mode) => {
              const active = matrixMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setMatrixMode(mode.id)}
                  className={`rounded-full px-3 sm:px-4 py-2.5 sm:py-2 text-[0.72rem] font-black uppercase tracking-[0.18em] transition-all ${
                    active
                      ? 'bg-[var(--brand-emerald-500)] text-white shadow-[0_10px_24px_-16px_oklch(0.65_0.18_160_/_0.7)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        }
      >
        <SummaryMatrixTable
          data={activeMatrix}
          columnLabel={matrixMode === 'branch' ? 'branch' : 'airline'}
        />
      </SummarySectionCard>

      {/* ── Section 6: Detailed Root Cause ── */}
      <SummarySectionCard
        title="Detail Root Cause Identification by Area"
        subtitle="Granular root cause analysis per operational area"
      >
        <div className="space-y-6">
          <div className="space-y-2">
            <h3 className="text-[0.72rem] font-black uppercase tracking-[0.2em] text-[var(--brand-emerald-700)]">Landside Area</h3>
            <SummaryDenseTable
              data={rootCauseAreaPanels.landside}
              rowKey={(row) => row.id}
              itemsPerPage={8}
              initialSort={{ columnId: 'branch', direction: 'asc' }}
              columns={[
                { id: 'branch', header: 'Branch', accessor: (row) => <span>{row.branch}</span>, sortValue: (row) => row.branch },
                { id: 'airline', header: 'Airlines', accessor: (row) => <span>{row.airline}</span>, sortValue: (row) => row.airline },
                { id: 'category', header: 'Category', accessor: (row) => <span>{row.category}</span>, sortValue: (row) => row.category },
                { id: 'areaCategory', header: 'Landside Area', accessor: (row) => <span className="break-words">{row.areaCategory}</span>, sortValue: (row) => row.areaCategory },
                { id: 'issueCaused', header: 'Issue Caused', accessor: (row) => <span className="break-words">{row.issueCaused}</span>, sortValue: (row) => row.issueCaused },
                { id: 'breakdownCaused', header: 'Breakdown Caused', accessor: (row) => <span className="break-words">{row.breakdownCaused}</span>, sortValue: (row) => row.breakdownCaused },
                { id: 'rootCause', header: 'Root Caused', accessor: (row) => <span className="break-words">{row.rootCause}</span>, sortValue: (row) => row.rootCause },
              ]}
            />
          </div>

          <div className="space-y-2">
            <h3 className="text-[0.72rem] font-black uppercase tracking-[0.2em] text-[var(--brand-emerald-700)]">Airside Area</h3>
            <SummaryDenseTable
              data={rootCauseAreaPanels.airside}
              rowKey={(row) => row.id}
              itemsPerPage={8}
              initialSort={{ columnId: 'rootCause', direction: 'asc' }}
              columns={[
                { id: 'branch', header: 'Branch', accessor: (row) => <span>{row.branch}</span>, sortValue: (row) => row.branch },
                { id: 'airline', header: 'Airlines', accessor: (row) => <span>{row.airline}</span>, sortValue: (row) => row.airline },
                { id: 'category', header: 'Category', accessor: (row) => <span>{row.category}</span>, sortValue: (row) => row.category },
                { id: 'areaCategory', header: 'Airside Area', accessor: (row) => <span className="break-words">{row.areaCategory}</span>, sortValue: (row) => row.areaCategory },
                { id: 'issueCaused', header: 'Issue Caused', accessor: (row) => <span className="break-words">{row.issueCaused}</span>, sortValue: (row) => row.issueCaused },
                { id: 'breakdownCaused', header: 'Breakdown Caused', accessor: (row) => <span className="break-words">{row.breakdownCaused}</span>, sortValue: (row) => row.breakdownCaused },
                { id: 'rootCause', header: 'Root Caused', accessor: (row) => <span className="break-words">{row.rootCause}</span>, sortValue: (row) => row.rootCause },
              ]}
            />
          </div>

          <div className="space-y-2">
            <h3 className="text-[0.72rem] font-black uppercase tracking-[0.2em] text-[var(--brand-emerald-700)]">General Service Area</h3>
            <SummaryDenseTable
              data={rootCauseAreaPanels.general}
              rowKey={(row) => row.id}
              itemsPerPage={8}
              initialSort={{ columnId: 'rootCause', direction: 'asc' }}
              columns={[
                { id: 'branch', header: 'Branch', accessor: (row) => <span>{row.branch}</span>, sortValue: (row) => row.branch },
                { id: 'airline', header: 'Airlines', accessor: (row) => <span>{row.airline}</span>, sortValue: (row) => row.airline },
                { id: 'category', header: 'Category', accessor: (row) => <span>{row.category}</span>, sortValue: (row) => row.category },
                { id: 'areaCategory', header: 'General Service', accessor: (row) => <span className="break-words">{row.areaCategory}</span>, sortValue: (row) => row.areaCategory },
                { id: 'issueCaused', header: 'Issue Caused', accessor: (row) => <span className="break-words">{row.issueCaused}</span>, sortValue: (row) => row.issueCaused },
                { id: 'breakdownCaused', header: 'Breakdown Caused', accessor: (row) => <span className="break-words">{row.breakdownCaused}</span>, sortValue: (row) => row.breakdownCaused },
                { id: 'rootCause', header: 'Root Caused', accessor: (row) => <span className="break-words">{row.rootCause}</span>, sortValue: (row) => row.rootCause },
              ]}
            />
          </div>
        </div>
      </SummarySectionCard>

      {/* ── Section 7: Individual Reports Archive ── */}
      <SummarySectionCard
        title="Detail Report"
        subtitle="Complete individual report archive"
      >
        <SummaryDetailArchive rows={detailRows} />
      </SummarySectionCard>
      {DrilldownRenderer()}
    </div>
  );
}

function AreaBreakdownPanel({
  title,
  subtitle,
  accent,
  rows,
}: {
  title: string;
  subtitle: string;
  accent: string;
  rows: SummaryAreaRow[];
}) {
  return (
    <ChartCard title={title} accent={accent}>
      <div className="min-h-0 flex-1">
        <SummaryDenseTable
          data={rows}
          rowKey={(row) => row.id}
          itemsPerPage={9}
          initialSort={{ columnId: 'total', direction: 'desc' }}
          columns={[
            {
              id: 'category',
              header: 'Category',
              accessor: (row) => <span className="block max-w-[120px] break-words">{row.category}</span>,
              sortValue: (row) => row.category,
            },
            {
              id: 'classification',
              header: 'Case Classification',
              accessor: (row) => <span className="block max-w-[140px] break-words">{row.classification}</span>,
              sortValue: (row) => row.classification,
            },
            {
              id: 'total',
              header: 'Total',
              accessor: (row) => <span className="font-mono font-black text-[var(--brand-emerald-700)]">{row.total}</span>,
              sortValue: (row) => row.total,
              align: 'right',
            },
          ]}
        />
      </div>
    </ChartCard>
  );
}

function aggregateMetricRows(reports: Report[], field: keyof Report): SummaryMetricRow[] {
  const counts: Record<string, number> = {};

  reports.forEach((report) => {
    const value = report[field];
    if (typeof value !== 'string') return;
    const normalized = value.trim();
    if (!normalized) return;
    counts[normalized] = (counts[normalized] || 0) + 1;
  });

  return Object.entries(counts)
    .map(([name, value]) => ({
      id: name,
      name,
      value,
    }))
    .sort((left, right) => right.value - left.value);
}

function aggregateAreaRows(
  reports: Report[],
  filterFn: (report: Report) => boolean,
  categoryField: keyof Report
): SummaryAreaRow[] {
  const buckets: Record<string, SummaryAreaRow> = {};

  reports.filter(filterFn).forEach((report) => {
    const category = normalizeText(report[categoryField], '');
    if (!category) return;

    const classification = normalizeText(report.case_classification);
    if (!classification || classification === '-') return;
    const key = `${category}::${classification}`;

    if (!buckets[key]) {
      buckets[key] = {
        id: key,
        category,
        classification,
        total: 0,
      };
    }

    buckets[key].total += 1;
  });

  return Object.values(buckets).sort((left, right) => right.total - left.total);
}

function aggregateWorkbookRowsByArea(
  reports: Report[],
  filterFn: (report: Report) => boolean,
  categoryField: keyof Report
): MonthlyAreaWorkbookRow[] {
  const buckets: Record<string, MonthlyAreaWorkbookRow> = {};

  reports.filter(filterFn).forEach((report) => {
    const category = normalizeText(report[categoryField], '');
    if (!category) return;

    const airline = normalizeText(report.airlines || report.airline || 'Non Airline Case');
    if (!airline) return;

    const monthIndex = getReportMonthIndex(report);
    if (monthIndex === null) return;

    const key = `${airline}::${category}`;
    if (!buckets[key]) {
      buckets[key] = {
        id: key,
        airline,
        category,
        months: new Array(12).fill(0),
        total: 0,
        improvementPct: null,
        improvementDirection: null,
      };
    }

    buckets[key].months[monthIndex] += 1;
    buckets[key].total += 1;
  });

  const latestMonthIndex = getLatestAvailableMonthIndex(reports);

  return Object.values(buckets)
    .map((row) => {
      const improvement = calculateMonthImprovement(row.months, latestMonthIndex);
      return {
        ...row,
        improvementPct: improvement.pct,
        improvementDirection: improvement.direction,
      };
    })
    .sort((left, right) => {
      if (right.total !== left.total) return right.total - left.total;
      const airlineCompare = left.airline.localeCompare(right.airline);
      if (airlineCompare !== 0) return airlineCompare;
      return left.category.localeCompare(right.category);
    });
}

function aggregateRootWorkbookRows(
  reports: Report[],
  resolveLabel: (report: Report) => string
): MonthlyAreaWorkbookRow[] {
  const buckets: Record<string, MonthlyAreaWorkbookRow> = {};

  reports.forEach((report) => {
    const airline = normalizeText(report.airlines || report.airline || 'Non Airline Case');
    if (!airline) return;

    const label = resolveLabel(report);
    const monthIndex = getReportMonthIndex(report);
    if (monthIndex === null) return;

    const key = `${airline}::${label}`;
    if (!buckets[key]) {
      buckets[key] = {
        id: key,
        airline,
        category: label,
        months: new Array(12).fill(0),
        total: 0,
        improvementPct: null,
        improvementDirection: null,
      };
    }

    buckets[key].months[monthIndex] += 1;
    buckets[key].total += 1;
  });

  const latestMonthIndex = getLatestAvailableMonthIndex(reports);

  return Object.values(buckets)
    .map((row) => {
      const improvement = calculateMonthImprovement(row.months, latestMonthIndex);
      return {
        ...row,
        improvementPct: improvement.pct,
        improvementDirection: improvement.direction,
      };
    })
    .sort((left, right) => {
      if (right.total !== left.total) return right.total - left.total;
      const airlineCompare = left.airline.localeCompare(right.airline);
      if (airlineCompare !== 0) return airlineCompare;
      if (left.category === '(blank)' && right.category !== '(blank)') return -1;
      if (right.category === '(blank)' && left.category !== '(blank)') return 1;
      return left.category.localeCompare(right.category);
    });
}

function resolvePrimaryIndicatorLabel(report: Report): string {
  const caseClassification = normalizeWorkbookLabel(report.case_classification);
  if (caseClassification) return caseClassification;

  const remarksCase = normalizeWorkbookLabel(report.remarks_case);
  if (remarksCase) return remarksCase;

  return '(blank)';
}

function resolveRootCauseResultLabel(report: Report): string {
  const identification = normalizeWorkbookLabel(report.identification_of_root);
  if (identification) return identification;

  return '(blank)';
}

function normalizeWorkbookLabel(value: unknown): string {
  const normalized = normalizeText(value, '');
  if (!normalized) return '';

  const lower = normalized.toLowerCase();
  if (lower === '-' || lower === 'nil' || lower === 'n/a' || lower === '#n/a' || lower === '(blank)') {
    return '';
  }

  return normalized;
}

function getReportMonthIndex(report: Report): number | null {
  const dateSource = report.date_of_event || report.created_at;
  if (!dateSource) return null;

  if (typeof dateSource === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateSource)) {
    const [, month] = dateSource.split('-').map(Number);
    return Number.isFinite(month) ? month - 1 : null;
  }

  const parsed = new Date(dateSource);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.getUTCMonth();
}

function getLatestAvailableMonthIndex(reports: Report[]): number | null {
  let latestTime = Number.NEGATIVE_INFINITY;
  let latestMonthIndex: number | null = null;

  reports.forEach((report) => {
    const dateSource = report.date_of_event || report.created_at;
    if (!dateSource) return;

    let parsed: Date;
    if (typeof dateSource === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateSource)) {
      const [year, month, day] = dateSource.split('-').map(Number);
      parsed = new Date(year, month - 1, day);
    } else {
      parsed = new Date(dateSource);
    }

    if (Number.isNaN(parsed.getTime())) return;
    if (parsed.getTime() > latestTime) {
      latestTime = parsed.getTime();
      latestMonthIndex = parsed.getMonth();
    }
  });

  return latestMonthIndex;
}

function calculateMonthImprovement(
  months: number[],
  latestMonthIndex: number | null
): { pct: number | null; direction: MonthlyAreaWorkbookRow['improvementDirection'] } {
  if (latestMonthIndex === null) {
    return { pct: null, direction: null };
  }

  const current = months[latestMonthIndex] || 0;
  const previousMonthIndex = latestMonthIndex === 0 ? 11 : latestMonthIndex - 1;
  const previous = months[previousMonthIndex] || 0;

  if (previous === 0 && current === 0) {
    return { pct: null, direction: null };
  }

  if (previous === 0 && current > 0) {
    return { pct: 100, direction: 'up' };
  }

  if (current === previous) {
    return { pct: 0, direction: 'flat' };
  }

  const pct = Math.abs(((current - previous) / previous) * 100);
  return {
    pct,
    direction: current > previous ? 'up' : 'down',
  };
}

function createMatrixData(
  buckets: Record<string, Record<string, number>>,
  columnTotals: Record<string, number>
): SummaryMatrixData {
  const columns = Object.entries(columnTotals)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([name]) => name);

  let maxValue = 0;

  const rows: SummaryMatrixRow[] = Object.entries(buckets)
    .map(([label, values]) => {
      const total = columns.reduce((sum, column) => sum + (values[column] || 0), 0);
      maxValue = Math.max(maxValue, ...Object.values(values));

      return {
        id: label,
        label,
        values,
        total,
      };
    })
    .sort((left, right) => right.total - left.total);

  return {
    columns,
    rows,
    maxValue,
  };
}

function aggregateRootCauseByArea(
  reports: Report[],
  filterFn: (report: Report) => boolean,
  areaCategoryField: keyof Report
): SummaryRootCauseAreaRow[] {
  const EXCLUDED_SERVICE_TYPES = ['joumpa service', 'gse service performance'];

  const buckets: Record<string, SummaryRootCauseAreaRow> = {};

  reports.filter((report) => {
    if (!filterFn(report)) return false;
    const sbt = String(report.service_business_type || '').trim().toLowerCase();
    if (EXCLUDED_SERVICE_TYPES.some((excluded) => sbt.includes(excluded))) return false;
    return true;
  }).forEach((report) => {
    const branch = normalizeText(report.stations?.code || report.branch, '-').toUpperCase();
    const airline = normalizeText(report.airlines || report.airline, '-');
    const category = normalizeText(report.accident_incident, '-');
    const areaCategory = normalizeText(report[areaCategoryField], '-');
    // Issue Caused = Remarks Case
    const issueCaused = normalizeText(report.remarks_case);
    // Breakdown Caused = Case Classification
    const breakdownCaused = normalizeText(report.case_classification);
    if (!issueCaused || issueCaused === '-') return;
    if (!breakdownCaused || breakdownCaused === '-') return;
    // Root Caused = Identification of Root
    const rootCause = normalizeText(report.identification_of_root || report.root_caused, '-');

    const key = `${branch}::${airline}::${category}::${areaCategory}::${issueCaused}::${breakdownCaused}::${rootCause}`;

    if (!buckets[key]) {
      buckets[key] = {
        id: key,
        branch,
        airline,
        category,
        areaCategory,
        issueCaused,
        breakdownCaused,
        rootCause,
        total: 0,
      };
    }

    buckets[key].total += 1;
  });

  return Object.values(buckets).sort((left, right) => right.total - left.total);
}
