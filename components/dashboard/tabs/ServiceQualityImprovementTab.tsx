'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, ExternalLink, QrCode } from 'lucide-react';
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
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { ChartAiAnalysisButton, type ChartAiContext } from '@/components/dashboard/ai/ChartAiAnalysisButton';
import { SectionAiSummaryInsightButton } from '@/components/dashboard/ai/SectionAiSummaryInsightButton';
import { useExternalLinks } from '@/lib/hooks/useExternalLinks';
import { getLinkUrl } from '@/lib/external-links';

interface ServiceQualityImprovementTabProps {
  reports: Report[];
}

type CountRow = {
  name: string;
  rawName: string;
  value: number;
  fill?: string;
};

type MonthlyMetricRow = CountRow & {
  key: string;
  month: string;
  val: number;
};

type DetailRow = {
  id: string;
  caseClassification: string;
  terminalAreaCategory: string;
  airlines: string;
  category: string;
  identificationOfRoot: string;
  detailRoot: string;
  action: string;
  preventive: string;
  status: string;
  evidenceLinks: string[];
  rawReport: Report;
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

const PIVOT_HEADER = 'bg-[#72bf75] text-[#0f2415]';
const BORDER = 'border-[#8a8a8a]';
const PANEL_FRAME_CLASS =
  'flex min-h-0 min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const PANEL_TITLE_CLASS = 'min-w-0 truncate text-[16px] font-black leading-none tracking-[-0.01em] text-[#1f2a2d]';
const TABLE_VIEWPORT_CLASS =
  'min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable_both-edges]';

const REPORT_CATEGORY_COLORS = {
  irregularity: '#2ab8c4',
  complaint: '#d6e529',
  accidentIncident: '#4caf50',
  compliment: '#ff940f',
};

const AREA_COLORS = {
  terminal: '#4caf50',
  apron: '#24b4c6',
  general: '#d7e538',
};

function normalizeText(value: unknown, fallback = '') {
  const normalized = String(value || '').trim();
  return normalized || fallback;
}

function normalizeLower(value: unknown) {
  return normalizeText(value).toLowerCase();
}

function hasMeaningfulValue(value: unknown) {
  const normalized = normalizeLower(value);
  return normalized !== '' &&
    normalized !== '-' &&
    normalized !== '#n/a' &&
    normalized !== 'null' &&
    normalized !== 'undefined' &&
    normalized !== 'nil';
}

function parseReportDate(report: Report) {
  const source = report.date_of_event || report.created_at;
  if (!source) return null;

  let parsed: Date;
  if (typeof source === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(source)) {
    const [year, month, day] = source.split('-').map(Number);
    parsed = new Date(year, month - 1, day);
  } else {
    parsed = new Date(source);
  }

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function monthKey(report: Report) {
  const parsed = parseReportDate(report);
  if (!parsed) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

function monthYearLabel(key: string) {
  const [year, month] = key.split('-').map(Number);
  if (!year || !month) return key || '-';
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

function getDistinctReportKey(report: Report) {
  const originalId = normalizeText(report.original_id);
  if (originalId) return originalId;
  if (report.id) return report.id;

  return [
    normalizeText(report.date_of_event || report.created_at),
    normalizeText(report.branch || report.stations?.code),
    normalizeText(report.flight_number),
    normalizeText(report.report || report.description || report.title),
  ].join('|');
}

function getReportCategory(report: Report) {
  const raw = normalizeText(report.category || report.main_category || report.accident_incident);
  const normalized = raw.toLowerCase();
  if (normalized.includes('compliment')) return 'Compliment';
  if (normalized.includes('complaint') || normalized.includes('complain')) return 'Complaint';
  if (normalized.includes('accident') || normalized.includes('incident')) return 'Accident / Incident';
  if (normalized.includes('irregular')) return 'Irregularity';
  return raw || 'Irregularity';
}

function getAreaCategory(report: Report) {
  if (hasMeaningfulValue(report.terminal_area_category)) return 'Terminal Area';
  if (hasMeaningfulValue(report.apron_area_category)) return 'Apron Area';
  if (hasMeaningfulValue(report.general_category)) return 'General';

  const area = normalizeLower(report.area);
  if (area.includes('terminal') || area.includes('landside')) return 'Terminal Area';
  if (area.includes('apron') || area.includes('airside')) return 'Apron Area';
  if (area.includes('general')) return 'General';
  return 'General';
}

function getCategoryField(category: string) {
  const normalized = category.toLowerCase();
  if (normalized.includes('compliment')) return 'compliment';
  if (normalized.includes('complaint')) return 'complaint';
  if (normalized.includes('accident') || normalized.includes('incident')) return 'accidentIncident';
  return 'irregularity';
}

function getEvidenceLinks(report: Report) {
  const links = [
    ...((report.evidence_urls || []).filter(Boolean)),
    ...(report.evidence_url ? [report.evidence_url] : []),
    report.see_details,
    report.see_detail,
    report.link,
    report.url,
  ].map((value) => normalizeText(value)).filter(hasMeaningfulValue);

  return Array.from(new Set(links));
}

function buildCountRows(
  reports: Report[],
  getDimension: (report: Report) => string,
  options?: { distinct?: boolean; color?: (name: string) => string | undefined }
): CountRow[] {
  if (options?.distinct) {
    const grouped = new Map<string, Set<string>>();
    reports.forEach((report) => {
      const dimension = normalizeText(getDimension(report));
      if (!hasMeaningfulValue(dimension)) return;
      if (!grouped.has(dimension)) grouped.set(dimension, new Set<string>());
      grouped.get(dimension)!.add(getDistinctReportKey(report));
    });

    return Array.from(grouped.entries())
      .map(([name, keys]) => ({ name, rawName: name, value: keys.size, fill: options.color?.(name) }))
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  }

  const grouped = new Map<string, number>();
  reports.forEach((report) => {
    const dimension = normalizeText(getDimension(report));
    if (!hasMeaningfulValue(dimension)) return;
    grouped.set(dimension, (grouped.get(dimension) || 0) + 1);
  });

  return Array.from(grouped.entries())
    .map(([name, value]) => ({ name, rawName: name, value, fill: options?.color?.(name) }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

function serviceQualityFeatureHints(title: string): AiFeatureHint[] {
  const normalized = title.toLowerCase();
  if (normalized.includes('monthly')) return ['forecasting', 'seasonality', 'summarization'];
  if (normalized.includes('category') || normalized.includes('area')) return ['riskScoring', 'seasonality', 'summarization'];
  if (normalized.includes('root')) return ['rootCause', 'riskScoring', 'similaritySearch', 'actionRecommendation'];
  if (normalized.includes('cause') || normalized.includes('classification')) return ['subcategory', 'riskScoring', 'actionRecommendation'];
  return ['summarization'];
}

function colorForReportCategory(name: string) {
  const field = getCategoryField(name);
  if (field === 'compliment') return REPORT_CATEGORY_COLORS.compliment;
  if (field === 'complaint') return REPORT_CATEGORY_COLORS.complaint;
  if (field === 'accidentIncident') return REPORT_CATEGORY_COLORS.accidentIncident;
  return REPORT_CATEGORY_COLORS.irregularity;
}

function colorForArea(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes('terminal')) return AREA_COLORS.terminal;
  if (normalized.includes('apron')) return AREA_COLORS.apron;
  return AREA_COLORS.general;
}

function cellShade(value: number, maxValue: number) {
  if (!value || !maxValue) return 'transparent';
  const ratio = Math.min(1, value / maxValue);
  const alpha = 0.1 + ratio * 0.35;
  return `oklch(0.67 0.16 145 / ${alpha.toFixed(3)})`;
}

export function ServiceQualityImprovementTab({ reports }: ServiceQualityImprovementTabProps) {
  const { openDrilldown, DrilldownRenderer } = useDrilldown();
  const [liveSheetReports, setLiveSheetReports] = useState<Report[] | null>(null);
  const [liveSheetError, setLiveSheetError] = useState<string | null>(null);
  const externalLinks = useExternalLinks();
  const customerFeedbackUrl = getLinkUrl(externalLinks, 'customer-feedback');
  const opIrregularityUrl = getLinkUrl(externalLinks, 'op-initial-irregularity');
  const customerFeedbackQr = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(customerFeedbackUrl)}`;
  const opIrregularityQr = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(opIrregularityUrl)}`;

  useEffect(() => {
    const controller = new AbortController();

    async function loadLiveSheetReports() {
      try {
        setLiveSheetError(null);
        const response = await fetch('/api/admin/reports?source=sheets', {
          cache: 'no-store',
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Failed to load live Google Sheets reports (${response.status})`);
        }

        const payload = await response.json();
        setLiveSheetReports(Array.isArray(payload) ? payload : []);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLiveSheetError(error instanceof Error ? error.message : 'Failed to load live Google Sheets reports');
        setLiveSheetReports(null);
      }
    }

    loadLiveSheetReports();
    return () => controller.abort();
  }, []);

  const baseReports = liveSheetReports ?? reports;

  const filteredSourceReports = useMemo(
    () =>
      baseReports.filter((report) => {
        const serviceType = normalizeLower(report.service_business_type);
        return (
          normalizeText(report.source_sheet).toUpperCase() !== 'CGO' &&
          serviceType !== 'joumpa service' &&
          serviceType !== 'gse service performance'
        );
      }),
    [baseReports]
  );

  const monthlyMetricRows = useMemo<MonthlyMetricRow[]>(() => {
    const grouped = new Map<string, Set<string>>();

    filteredSourceReports.forEach((report) => {
      const key = monthKey(report);
      if (!key) return;
      if (!grouped.has(key)) grouped.set(key, new Set<string>());
      grouped.get(key)!.add(getDistinctReportKey(report));
    });

    return Array.from(grouped.entries())
      .map(([key, keys]) => ({
        key,
        rawName: key,
        name: monthYearLabel(key),
        month: monthYearLabel(key),
        value: keys.size,
        val: keys.size,
        fill: '#00ad6f',
      }))
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [filteredSourceReports]);

  const remarksCaseRows = useMemo<CountRow[]>(() => {
    const filtered = filteredSourceReports.filter((report) => {
      const category = normalizeLower(report.category || report.main_category);
      return !category.includes('compliment');
    });

    return buildCountRows(filtered, (report) => normalizeText(report.remarks_case), {
      distinct: true,
      color: () => '#078ec1',
    });
  }, [filteredSourceReports]);

  const reportCategoryRows = useMemo(
    () =>
      buildCountRows(filteredSourceReports, getReportCategory, {
        distinct: true,
        color: colorForReportCategory,
      }),
    [filteredSourceReports]
  );

  const areaRows = useMemo(
    () =>
      buildCountRows(filteredSourceReports, getAreaCategory, {
        distinct: true,
        color: colorForArea,
      }),
    [filteredSourceReports]
  );

  const identifiedCauseRows = useMemo(
    () => buildCountRows(filteredSourceReports, (report) => normalizeText(report.case_classification)),
    [filteredSourceReports]
  );

  const identifiedRootRows = useMemo(() => {
    const filtered = filteredSourceReports.filter((report) => {
      const category = normalizeLower(report.category || report.main_category);
      return !category.includes('compliment');
    });
    return buildCountRows(filtered, (report) => normalizeText(report.identification_of_root));
  }, [filteredSourceReports]);

  const landsideDetailRows = useMemo<DetailRow[]>(
    () =>
      filteredSourceReports
        .filter((report) => {
          const category = normalizeLower(report.category || report.main_category);
          return (
            !category.includes('compliment') &&
            hasMeaningfulValue(report.case_classification) &&
            hasMeaningfulValue(report.terminal_area_category)
          );
        })
        .map((report) => ({
          id: `${getDistinctReportKey(report)}-${normalizeText(report.terminal_area_category)}`,
          caseClassification: normalizeText(report.case_classification, '-'),
          terminalAreaCategory: normalizeText(report.terminal_area_category, '-'),
          airlines: normalizeText(report.airlines || report.airline, 'Non Airline Case'),
          category: getReportCategory(report),
          identificationOfRoot: normalizeText(report.identification_of_root, '-'),
          detailRoot: normalizeText(report.root_caused || report.identification_of_root, '-'),
          action: normalizeText(report.action_taken, '-'),
          preventive: normalizeText(report.preventive_action, '-'),
          status: normalizeText(report.status, '-'),
          evidenceLinks: getEvidenceLinks(report),
          rawReport: report,
        }))
        .sort((a, b) =>
          a.caseClassification.localeCompare(b.caseClassification) ||
          a.terminalAreaCategory.localeCompare(b.terminalAreaCategory) ||
          a.airlines.localeCompare(b.airlines)
        ),
    [filteredSourceReports]
  );

  const sectionAiContext = useMemo(() => ({
    section: 'Service Quality Improvement',
    title: 'Service Quality Improvement',
    chartType: 'section_service_quality_improvement',
    chartData: [
      ...monthlyMetricRows.map((row) => ({ label: `Monthly ${row.name}`, value: row.value, secondary: row.month })),
      ...remarksCaseRows.slice(0, 12).map((row) => ({ label: `Remarks ${row.name}`, value: row.value })),
      ...reportCategoryRows.map((row) => ({ label: `Category ${row.name}`, value: row.value })),
      ...areaRows.map((row) => ({ label: `Area ${row.name}`, value: row.value })),
      ...identifiedCauseRows.slice(0, 12).map((row) => ({ label: `Case Classification ${row.name}`, value: row.value })),
      ...identifiedRootRows.slice(0, 12).map((row) => ({ label: `Root ${row.name}`, value: row.value })),
    ],
    featureHints: ['forecasting', 'seasonality', 'rootCause', 'riskScoring', 'summarization', 'actionRecommendation'],
  }), [areaRows, identifiedCauseRows, identifiedRootRows, monthlyMetricRows, remarksCaseRows, reportCategoryRows]);

  return (
    <div className="space-y-7 bg-[#fbfdf8] px-2 py-2 tabular-nums text-[#2f2f2f]">
      <div className="flex flex-col gap-3 border-t border-[#d8ded7] bg-white/35 px-2 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-8 w-[4px] shrink-0 bg-[#007073] shadow-[6px_0_0_#d9911e]" aria-hidden="true" />
          <h2 className="min-w-0 text-pretty text-[22px] font-black leading-tight tracking-[-0.015em] text-[#007073]">
            Service Quality Improvement
          </h2>
        </div>
        <SectionAiSummaryInsightButton context={sectionAiContext} />
      </div>

      {liveSheetError ? (
        <div className="border border-[#d7ded2] bg-white px-3 py-2 text-[11px] font-bold text-[#8a5a00]">
          {liveSheetError}. Fallback dataset aktif.
        </div>
      ) : null}

      <SqiSection title="Service Quality Improvement Overview">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1fr_.86fr_.86fr]">
          <HorizontalBarPanel
            title="Monthly Report"
            rows={monthlyMetricRows}
            reports={filteredSourceReports}
            chartType="monthly_horizontal_bar"
            barColor="#00ad6f"
            yAxisWidth={126}
            rowHeight={46}
            onOpen={(key) => {
              const filtered = filteredSourceReports.filter((report) => monthKey(report) === key);
              openDrilldown(filtered, `Monthly Report: ${monthYearLabel(key)}`);
            }}
          />
          <HorizontalBarPanel
            title="Remarks Case"
            rows={remarksCaseRows}
            reports={filteredSourceReports}
            chartType="remarks_case_horizontal_bar"
            barColor="#078ec1"
            yAxisWidth={184}
            rowHeight={44}
            onOpen={(name) => {
              const filtered = filteredSourceReports.filter((report) => {
                const category = normalizeLower(report.category || report.main_category);
                return !category.includes('compliment') && normalizeText(report.remarks_case) === name;
              });
              openDrilldown(filtered, `Remarks Case: ${name}`);
            }}
          />
          <DonutPanel
            title="Report Category"
            rows={reportCategoryRows}
            chartType="report_category_donut"
            onOpen={(name) => {
              const filtered = filteredSourceReports.filter((report) => getReportCategory(report) === name);
              openDrilldown(filtered, `Report Category: ${name}`);
            }}
          />
          <DonutPanel
            title="Report Category"
            rows={areaRows}
            chartType="area_category_donut"
            onOpen={(name) => {
              const filtered = filteredSourceReports.filter((report) => getAreaCategory(report) === name);
              openDrilldown(filtered, `Area: ${name}`);
            }}
          />
        </div>
      </SqiSection>

      <SqiSection title="Breakdown of Identified Causes">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <BarMetricTable
            title="Case Classification"
            headerLabel="Case Classification"
            rows={identifiedCauseRows}
            onOpen={(name) => {
              const filtered = filteredSourceReports.filter((report) => normalizeText(report.case_classification) === name);
              openDrilldown(filtered, `Case Classification: ${name}`);
            }}
          />
          <BarMetricTable
            title="Root Cause Identification"
            headerLabel="Identification of Root"
            rows={identifiedRootRows}
            onOpen={(name) => {
              const filtered = filteredSourceReports.filter((report) => normalizeText(report.identification_of_root) === name);
              openDrilldown(filtered, `Identification of Root: ${name}`);
            }}
          />
        </div>
      </SqiSection>

      <SqiSection title="Detail Landside Identification of Root Report">
        <DetailLandsideTable rows={landsideDetailRows} />
      </SqiSection>

      <SqiSection title="Looker Dashboard QR">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <LookerQrCard
            title="Customer Feedback Service Dashboard Lookers Version"
            url={customerFeedbackUrl}
            qrUrl={customerFeedbackQr}
          />
          <LookerQrCard
            title="Initial Irregularity Report Dashboard Lookers OP Version"
            url={opIrregularityUrl}
            qrUrl={opIrregularityQr}
          />
        </div>
      </SqiSection>

      {DrilldownRenderer()}
    </div>
  );
}

function SqiSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-[#d8ded7] bg-white/35 px-2 py-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
      <div className="flex min-w-0 items-center gap-3">
        <span className="h-8 w-[4px] shrink-0 bg-[#007073] shadow-[6px_0_0_#d9911e]" aria-hidden="true" />
        <h2 className="min-w-0 text-pretty text-[22px] font-black leading-tight tracking-[-0.015em] text-[#007073]">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function PanelShell({
  title,
  aiContext,
  className,
  hideTitle,
  children,
}: {
  title: string;
  aiContext?: ChartAiContext;
  className?: string;
  hideTitle?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`${PANEL_FRAME_CLASS} ${className ?? ''}`}>
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#d7ded2] bg-[#fbfdf8] px-2">
        {hideTitle ? (
          <span className="h-4 w-[3px] shrink-0 bg-[#d9911e]" aria-hidden="true" />
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-4 w-[3px] shrink-0 bg-[#d9911e]" aria-hidden="true" />
            <h3 className={PANEL_TITLE_CLASS}>{title}</h3>
          </div>
        )}
        {aiContext ? <ChartAiAnalysisButton context={aiContext} /> : null}
      </div>
      {children}
    </div>
  );
}

function EmptyPanel({ label }: { label: string }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-[0.72rem] font-black uppercase tracking-[0.12em] text-[#61706a]">
      No {label} Data
    </div>
  );
}

function SqiTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; fill?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="border border-[#b9c9b6] bg-white px-3 py-2 text-[11px] font-bold shadow-[0_8px_20px_rgba(15,23,42,0.12)]">
      {label ? <div className="mb-2 font-black uppercase tracking-[0.12em] text-[#007073]">{label}</div> : null}
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex min-w-[150px] items-center justify-between gap-4">
            <span className="flex min-w-0 items-center gap-2 text-[#3f4742]">
              <span
                className="h-2 w-2 shrink-0"
                style={{ backgroundColor: entry.fill || entry.color || '#72bf75' }}
              />
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="font-black text-[#1f2a2d]">{entry.value ?? '-'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HorizontalBarPanel({
  title,
  rows,
  reports,
  chartType,
  barColor,
  yAxisWidth,
  rowHeight,
  onOpen,
}: {
  title: string;
  rows: CountRow[];
  reports: Report[];
  chartType: string;
  barColor: string;
  yAxisWidth: number;
  rowHeight: number;
  onOpen: (rawName: string) => void;
}) {
  const chartHeight = Math.max(190, rows.length * rowHeight);

  return (
    <PanelShell
      title={title}
      className="h-[18rem]"
      aiContext={{
        section: 'Service Quality Improvement',
        chartTitle: title,
        chartType,
        chartData: rows,
        featureHints: serviceQualityFeatureHints(title),
      }}
    >
      {rows.length === 0 ? (
        <EmptyPanel label={title} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 [scrollbar-gutter:stable]">
          <div style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                accessibilityLayer
                data={rows}
                margin={{ top: 6, right: 36, bottom: 0, left: 0 }}
                role="img"
                aria-label={`${title} horizontal bar chart for ${reports.length} reports`}
                onClick={(state) => {
                  const index = Number(state?.activeTooltipIndex);
                  const rawName = Number.isInteger(index) ? rows[index]?.rawName : undefined;
                  if (typeof rawName === 'string') onOpen(rawName);
                }}
                barCategoryGap="28%"
              >
                <CartesianGrid stroke="#dce5dc" strokeDasharray="3 5" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: '#1f2a2d', fontSize: 10, fontWeight: 800 }}
                  tickLine={false}
                  axisLine={{ stroke: '#aeb8ad' }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={yAxisWidth}
                  interval={0}
                  tickLine={false}
                  axisLine={false}
                  tick={<HorizontalYAxisTick maxChars={title === 'Remarks Case' ? 19 : 14} />}
                />
                <Tooltip content={<SqiTooltip />} cursor={{ fill: 'rgba(0,112,115,0.08)' }} />
                <Bar
                  dataKey="value"
                  name="Distinct Report Count"
                  fill={barColor}
                  radius={[0, 5, 5, 0]}
                  maxBarSize={28}
                  className="cursor-pointer"
                >
                  <LabelList dataKey="value" position="right" fill="#101820" fontSize={11} fontWeight={900} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </PanelShell>
  );
}

function HorizontalYAxisTick({
  x,
  y,
  payload,
  maxChars,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string };
  maxChars: number;
}) {
  const value = normalizeText(payload?.value, '-');
  const words = value.split(/\s+/);
  const lines = words.reduce<string[]>((result, word) => {
    const last = result[result.length - 1];
    if (!last || `${last} ${word}`.length > maxChars) {
      result.push(word);
    } else {
      result[result.length - 1] = `${last} ${word}`;
    }
    return result;
  }, []).slice(0, 2);

  return (
    <g transform={`translate(${x ?? 0},${y ?? 0})`}>
      {lines.map((line, index) => (
        <text
          key={`${line}-${index}`}
          x={-8}
          y={(index - (lines.length - 1) / 2) * 12}
          textAnchor="end"
          dominantBaseline="central"
          className="fill-[#101820] text-[10px] font-black"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function PieValueLabel(props: {
  cx?: number | string;
  cy?: number | string;
  midAngle?: number;
  outerRadius?: number | string;
  value?: number | string;
  fill?: string;
  total: number;
}) {
  const value = Number(props.value || 0);
  if (!value) return null;

  const cx = Number(props.cx || 0);
  const cy = Number(props.cy || 0);
  const outerRadius = Number(props.outerRadius || 0);
  const radius = outerRadius * 0.6;
  const radians = -Number(props.midAngle || 0) * (Math.PI / 180);
  const x = cx + radius * Math.cos(radians);
  const y = cy + radius * Math.sin(radians);
  const percentage = props.total > 0 ? Math.round((value / props.total) * 100) : 0;

  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      fill="#ffffff"
      stroke="rgba(15,35,24,0.52)"
      strokeWidth={3}
      paintOrder="stroke"
      className="pointer-events-none text-[10px] font-black"
    >
      <tspan x={x} dy="-0.45em">{value}</tspan>
      <tspan x={x} dy="1.15em">({percentage}%)</tspan>
    </text>
  );
}

function DonutPanel({
  title,
  rows,
  chartType,
  onOpen,
}: {
  title: string;
  rows: CountRow[];
  chartType: string;
  onOpen: (name: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <PanelShell
      title={title}
      className="h-[18rem]"
      aiContext={{
        section: 'Service Quality Improvement',
        chartTitle: title,
        chartType,
        chartData: rows,
        featureHints: serviceQualityFeatureHints(title),
      }}
    >
      {rows.length === 0 ? (
        <EmptyPanel label={title} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] p-2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer role="img" aria-label={`${title} distribution`} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
              <Pie
                data={rows}
                dataKey="value"
                nameKey="name"
                innerRadius={0}
                outerRadius={66}
                paddingAngle={1}
                stroke="#ffffff"
                strokeWidth={1}
                label={(props) => <PieValueLabel {...props} total={total} />}
                labelLine={false}
                onClick={(_data, index) => {
                  const name = rows[index]?.name;
                  if (name) onOpen(name);
                }}
              >
                {rows.map((row) => (
                  <Cell key={row.name} fill={row.fill || '#72bf75'} />
                ))}
              </Pie>
              <Tooltip content={<SqiTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="grid grid-cols-2 gap-1.5">
            {rows.slice(0, 4).map((row) => (
              <button
                key={row.name}
                type="button"
                onClick={() => onOpen(row.name)}
                className="min-w-0 border border-[#d7ded2] bg-[#fbfdf8] px-2 py-1.5 text-left transition-[background-color,border-color] duration-200 hover:border-[#007073] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007073]/25"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2 w-2 shrink-0" style={{ backgroundColor: row.fill || '#72bf75' }} />
                  <span className="truncate text-[9px] font-black uppercase tracking-[0.08em] text-[#3f4742]">
                    {row.name}
                  </span>
                </div>
                <div className="mt-1 flex items-end justify-between gap-2">
                  <span className="text-[13px] font-black text-[#1f2a2d]">{row.value}</span>
                  <span className="text-[10px] font-bold text-[#61706a]">
                    {total > 0 ? Math.round((row.value / total) * 100) : 0}%
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </PanelShell>
  );
}

function BarMetricTable({
  title,
  headerLabel,
  rows,
  onOpen,
}: {
  title: string;
  headerLabel: string;
  rows: CountRow[];
  onOpen: (name: string) => void;
}) {
  const maxValue = rows[0]?.value || 1;

  return (
    <PanelShell
      title={title}
      className="h-[18rem]"
      aiContext={{
        section: 'Service Quality Improvement',
        chartTitle: title,
        chartType: 'bar_metric_table',
        chartData: rows,
        featureHints: serviceQualityFeatureHints(title),
      }}
    >
      {rows.length === 0 ? (
        <EmptyPanel label={title} />
      ) : (
        <div className={TABLE_VIEWPORT_CLASS}>
          <table className="w-full min-w-[620px] table-fixed border-collapse text-[10px] sm:text-[11px]">
            <thead className="sticky top-0 z-20">
              <tr className={PIVOT_HEADER}>
                <th className={`w-[66%] border ${BORDER} px-2 py-1.5 text-left font-black`}>{headerLabel}</th>
                <th className={`w-[34%] border ${BORDER} px-2 py-1.5 text-right font-black`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.name}
                  className="h-10 cursor-pointer hover:bg-[#eef7ef]"
                  onClick={() => onOpen(row.rawName)}
                >
                  <td className={`border ${BORDER} px-2 py-1.5 align-top font-semibold text-[#333]`}>
                    <span className="block whitespace-normal break-words leading-tight">{row.name}</span>
                  </td>
                  <td className={`border ${BORDER} px-2 py-1.5 align-top`}>
                    <div className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-2">
                      <span className="text-right font-black text-[#1f2a2d]">{row.value}</span>
                      <span className="relative h-3 overflow-hidden bg-[#edf5ed]">
                        <span
                          className="absolute inset-y-0 left-0 bg-[#4caf50]"
                          style={{ width: `${Math.max(4, (row.value / maxValue) * 100)}%` }}
                        />
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PanelShell>
  );
}

function DetailLandsideTable({
  rows,
}: {
  rows: DetailRow[];
}) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const groupedRows = useMemo(() => {
    const groups: { caseClassification: string; rows: DetailRow[] }[] = [];

    rows.forEach((row) => {
      const last = groups[groups.length - 1];
      if (last?.caseClassification === row.caseClassification) {
        last.rows.push(row);
      } else {
        groups.push({ caseClassification: row.caseClassification, rows: [row] });
      }
    });

    return groups;
  }, [rows]);
  const hasExpandedRows = Object.values(expandedIds).some(Boolean);

  return (
    <PanelShell
      title="Detail Landside Identification of Root Report"
      hideTitle
      className={hasExpandedRows ? 'h-[32rem]' : 'h-[17.25rem]'}
      aiContext={{
        section: 'Service Quality Improvement',
        chartTitle: 'Detail Landside Identification of Root Report',
        chartType: 'detail_landside_table',
        chartData: rows,
        featureHints: serviceQualityFeatureHints('Detail Landside Identification of Root Report'),
      }}
    >
      {rows.length === 0 ? (
        <EmptyPanel label="Detail Landside" />
      ) : (
        <div className={TABLE_VIEWPORT_CLASS}>
          <table className="w-full min-w-[1160px] table-fixed border-collapse text-[10px] sm:text-[11px]">
            <thead className="sticky top-0 z-20">
              <tr className="bg-white">
                <th className={`w-[16%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>Case Classification</th>
                <th className={`w-[19%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>Terminal Area Category</th>
                <th className={`w-[11%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>Airlines</th>
                <th className={`w-[9%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>Category</th>
                <th className={`w-[28%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>Identification of Root</th>
                <th className={`w-[17%] border ${BORDER} px-2 py-2 text-left font-black text-[#1f2a2d]`}>See Details</th>
              </tr>
            </thead>
            <tbody>
              {groupedRows.map((group) => {
                const rowSpan = group.rows.length + group.rows.filter((row) => expandedIds[row.id]).length;

                return group.rows.map((row, index) => {
                  const isExpanded = Boolean(expandedIds[row.id]);

                  return (
                    <Fragment key={row.id}>
                      <tr className={isExpanded ? 'h-12 bg-[#e5f4e8]' : 'h-12 hover:bg-[#eef7ef]'}>
                        {index === 0 ? (
                          <td
                            rowSpan={rowSpan}
                            className={`border ${BORDER} px-2 py-1.5 align-top font-bold text-[#24322a]`}
                            style={{ backgroundColor: cellShade(group.rows.length, rows.length) }}
                          >
                            <span className="block whitespace-normal break-words leading-tight">{group.caseClassification}</span>
                            <span className="mt-1 inline-flex border border-[#9bcaa0] bg-white/70 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.08em] text-[#007073]">
                              {group.rows.length} rows
                            </span>
                          </td>
                        ) : null}
                        <td className={`border ${BORDER} px-2 py-1.5 align-top text-[#333]`}>
                          <span className="block whitespace-normal break-words leading-tight">{row.terminalAreaCategory}</span>
                        </td>
                        <td className={`border ${BORDER} px-2 py-1.5 align-top text-[#333]`}>
                          <span className="block whitespace-normal break-words leading-tight">{row.airlines}</span>
                        </td>
                        <td className={`border ${BORDER} px-2 py-1.5 align-top text-[#333]`}>{row.category}</td>
                        <td className={`border ${BORDER} px-2 py-1.5 align-top text-[#333]`}>
                          <span className="block whitespace-normal break-words leading-tight">{row.identificationOfRoot}</span>
                        </td>
                        <td className={`border ${BORDER} px-2 py-1.5 align-top text-[#333]`}>
                          <button
                            type="button"
                            onClick={() => setExpandedIds((current) => ({ ...current, [row.id]: !current[row.id] }))}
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
                          <td colSpan={5} className={`border ${BORDER} p-0`}>
                            <div className="border-y-2 border-r-2 border-[#007073] bg-[#edf8ef] p-3 shadow-[inset_6px_0_0_#007073]">
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#9bcaa0] bg-white px-3 py-2">
                                <div className="min-w-0">
                                  <div className="text-[9px] font-black uppercase tracking-[0.18em] text-[#007073]">
                                    Expanded Details
                                  </div>
                                  <div className="mt-0.5 truncate text-[12px] font-black text-[#1f2a2d]">
                                    {row.airlines} / {row.category}
                                  </div>
                                </div>
                                <span className="border border-[#d9911e] bg-[#fff8e6] px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#8a5a00]">
                                  Root Detail
                                </span>
                              </div>
                              <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-4">
                                <DetailBlock label="Detail Root Caused" value={row.detailRoot} />
                                <DetailBlock label="Action Taken" value={row.action} />
                                <DetailBlock label="Preventive Action" value={row.preventive} />
                                <DetailBlock label="Status" value={row.status} />
                              </div>
                              <div className="mt-2">
                                <div className="border border-[#9bcaa0] bg-white p-3 shadow-[0_1px_0_rgba(0,112,115,0.12)]">
                                  <div className="mb-2 flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.16em] text-[#007073]">
                                    <span className="h-3 w-[3px] bg-[#d9911e]" aria-hidden="true" />
                                    Evidence Links
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {row.evidenceLinks.length === 0 ? (
                                      <span className="border border-[#d7ded2] bg-[#fbfdf8] px-2 py-1 text-[10px] font-black uppercase tracking-[0.08em] text-[#61706a]">
                                        No evidence link
                                      </span>
                                    ) : (
                                      row.evidenceLinks.map((link, linkIndex) => (
                                        <a
                                          key={`${row.id}-evidence-${linkIndex}`}
                                          href={link}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex max-w-[15rem] items-center gap-1.5 truncate border border-[#007073] bg-[#007073] px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.08em] text-white hover:bg-[#005f61]"
                                        >
                                          <ExternalLink size={11} />
                                          <span className="truncate">{formatEvidenceLabel(link, linkIndex)}</span>
                                        </a>
                                      ))
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                });
              })}
            </tbody>
          </table>
        </div>
      )}
    </PanelShell>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-h-[7.5rem] border border-[#9bcaa0] bg-white p-3 shadow-[0_1px_0_rgba(0,112,115,0.12)]">
      <div className="mb-2 flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.14em] text-[#007073]">
        <span className="h-3 w-[3px] bg-[#d9911e]" aria-hidden="true" />
        {label}
      </div>
      <div className="whitespace-pre-wrap break-words text-[11px] font-bold leading-snug text-[#1f2a2d]">
        {value || '-'}
      </div>
    </div>
  );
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

function LookerQrCard({
  title,
  url,
  qrUrl,
}: {
  title: string;
  url: string;
  qrUrl: string;
}) {
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <PanelShell title={title} className="min-h-[13.5rem]">
        <div className="grid min-h-0 flex-1 gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center">
          <div className="min-w-0 space-y-3">
            <div className="inline-flex items-center gap-2 border border-[#cfd8ce] bg-[#fbfdf8] px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#007073]">
              <QrCode size={14} />
              Looker Studio
            </div>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block break-all text-[12px] font-semibold leading-5 text-[#3f4742] underline-offset-2 hover:text-[#007073] hover:underline"
            >
              {url}
            </a>
            <div className="flex flex-wrap gap-2">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-2 border border-[#007073] bg-[#007073] px-3 text-[10px] font-black uppercase tracking-[0.12em] text-white hover:bg-[#005f61]"
              >
                <ExternalLink size={13} />
                Buka Dashboard
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex h-8 items-center gap-2 border border-[#b9c9b6] bg-white px-3 text-[10px] font-black uppercase tracking-[0.12em] text-[#1f2a2d] hover:bg-[#eef7ef]"
              >
                <Copy size={13} />
                {copied ? 'Link Tersalin' : 'Salin Link'}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="justify-self-start border border-[#cfd8ce] bg-white p-2 shadow-sm transition hover:bg-[#eef7ef] sm:justify-self-end"
            aria-label={`Tampilkan QR code ${title}`}
          >
            <QrPreview qrUrl={qrUrl} title={title} className="h-32 w-32" />
          </button>
        </div>
      </PanelShell>

      {showQrModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm">
          <button
            type="button"
            className="absolute inset-0"
            onClick={() => setShowQrModal(false)}
            aria-label="Tutup popup QR"
          />
          <div className="relative z-10 w-full max-w-sm border border-[#cfd8ce] bg-white p-5 shadow-[0_32px_80px_-28px_rgba(15,23,42,0.45)]">
            <h3 className="text-[18px] font-black leading-tight text-[#007073]">{title}</h3>
            <div className="mt-4 flex justify-center border border-[#cfd8ce] bg-[#fbfdf8] p-4">
              <QrPreview qrUrl={qrUrl} title={title} className="h-64 w-64" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-2 border border-[#007073] bg-[#007073] px-3 text-[10px] font-black uppercase tracking-[0.12em] text-white hover:bg-[#005f61]"
              >
                <ExternalLink size={13} />
                Buka Dashboard
              </a>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex h-8 items-center gap-2 border border-[#b9c9b6] bg-white px-3 text-[10px] font-black uppercase tracking-[0.12em] text-[#1f2a2d] hover:bg-[#eef7ef]"
              >
                <Copy size={13} />
                {copied ? 'Link Tersalin' : 'Salin Link'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function QrPreview({
  qrUrl,
  title,
  className,
}: {
  qrUrl: string;
  title: string;
  className: string;
}) {
  return (
    <span
      role="img"
      aria-label={`QR code ${title}`}
      className={`block bg-contain bg-center bg-no-repeat ${className}`}
      style={{ backgroundImage: `url("${qrUrl}")` }}
    />
  );
}
