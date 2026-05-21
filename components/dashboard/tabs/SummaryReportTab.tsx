'use client';

import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Report } from '@/types';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';
import { ChartAiAnalysisButton, type ChartAiContext } from '@/components/dashboard/ai/ChartAiAnalysisButton';
import { SectionAiSummaryInsightButton } from '@/components/dashboard/ai/SectionAiSummaryInsightButton';

interface SummaryReportTabProps {
  reports: Report[];
}

type MonthColumn = {
  key: string;
  label: string;
  monthIndex: number;
  year: number;
};

type PivotRow = {
  id: string;
  primary: string;
  secondary?: string;
  values: Record<string, number>;
  total: number;
};

type YearlyCategoryMonthRow = {
  id: string;
  monthIndex: number;
  monthLabel: string;
  irregularity: number;
  complaint: number;
  compliment: number;
  total: number;
};

type YearComparisonRow = {
  id: string;
  label: string;
  current: number;
  previous: number;
  deltaPct: number;
  direction: 'improvement' | 'decline' | 'flat' | 'no-baseline';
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

function summaryReportFeatureHints(title: string): AiFeatureHint[] {
  const normalized = title.toLowerCase();
  if (normalized.includes('summary category') || normalized.includes('mom') || normalized.includes('yoy')) {
    return ['forecasting', 'seasonality', 'summarization'];
  }
  if (normalized.includes('summary station') || normalized.includes('summary airlines')) {
    return ['riskScoring', 'seasonality', 'summarization'];
  }
  if (normalized.includes('case classification')) {
    return ['subcategory', 'riskScoring', 'similaritySearch', 'actionRecommendation'];
  }
  if (normalized.includes('identification of root')) {
    return ['rootCause', 'riskScoring', 'similaritySearch', 'actionRecommendation'];
  }
  return ['summarization'];
}

function compactRows<T>(rows: Array<T | null | undefined>): T[] {
  return rows.filter((row): row is T => Boolean(row));
}

const CATEGORY_ORDER: string[] = [];

const PIVOT_HEADER = 'bg-[#72bf75] text-[#0f2415]';
const BORDER = 'border-[#8a8a8a]';
const TABLE_VIEWPORT_CLASS =
  'h-full min-w-0 overflow-auto overscroll-contain [scrollbar-gutter:stable_both-edges]';
const TABLE_FRAME_CLASS =
  'flex h-[22rem] min-w-0 flex-col overflow-hidden border border-[#cfd8ce] bg-white shadow-[0_2px_10px_rgba(15,23,42,0.16)]';
const TABLE_TITLE_CLASS = 'min-w-0 truncate text-[16px] font-black leading-none tracking-[-0.01em] text-[#1f2a2d]';

function normalizeText(value: unknown, fallback = '-') {
  const normalized = String(value || '').trim();
  return normalized ? normalized : fallback;
}

function resolveBranchLabel(report: Report) {
  return normalizeText(report.stations?.code || report.branch, 'Unknown').toUpperCase();
}

function resolveAirlineLabel(report: Report) {
  return normalizeText(report.airlines || report.airline, 'Non Airline Case');
}

type DrilldownSingleContext =
  | 'landside-category'
  | 'airside-category'
  | 'general-category'
  | 'case-classification'
  | 'root-cause';

type DrilldownHierarchyContext =
  | 'summary-station'
  | 'summary-airlines'
  | 'landside-airlines'
  | 'airside-airlines'
  | 'general-airlines';

function hasMeaningfulValue(value: unknown) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized !== '' &&
    normalized !== '-' &&
    normalized !== '#n/a' &&
    normalized !== 'null' &&
    normalized !== 'undefined' &&
    normalized !== 'nil';
}

function resolveCategory(report: Report) {
  return normalizeText(report.category || report.main_category || report.accident_incident, 'Uncategorized');
}

function extractMonthColumn(report: Report): MonthColumn | null {
  const source = report.date_of_event || report.created_at;
  if (!source) return null;

  let parsed: Date;
  if (typeof source === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(source)) {
    const [year, month, day] = source.split('-').map(Number);
    parsed = new Date(year, month - 1, day);
  } else {
    parsed = new Date(source);
  }

  if (Number.isNaN(parsed.getTime())) return null;

  const year = parsed.getFullYear();
  const monthIndex = parsed.getMonth();

  return {
    key: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
    label: parsed.toLocaleString('en-US', { month: 'long' }),
    monthIndex,
    year,
  };
}

function buildMonthColumns(reports: Report[]) {
  const buckets = new Map<string, MonthColumn>();

  reports.forEach((report) => {
    const month = extractMonthColumn(report);
    if (!month) return;
    buckets.set(month.key, month);
  });

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.monthIndex - b.monthIndex;
  });
}

function buildCategorySummaryRows(reports: Report[], monthColumns: MonthColumn[]) {
  const categorySet = new Set<string>();
  const monthCategoryCounts = new Map<string, Record<string, number>>();
  const monthTotals = new Map<string, number>();
  const validMonthKeys = new Set(monthColumns.map((m) => m.key));

  reports.forEach((report) => {
    const month = extractMonthColumn(report);
    if (!month || !validMonthKeys.has(month.key)) return;

    const category = resolveCategory(report);
    categorySet.add(category);

    if (!monthCategoryCounts.has(month.key)) monthCategoryCounts.set(month.key, {});
    const bucket = monthCategoryCounts.get(month.key)!;
    bucket[category] = (bucket[category] || 0) + 1;
    monthTotals.set(month.key, (monthTotals.get(month.key) || 0) + 1);
  });

  const orderedCategories = [
    ...CATEGORY_ORDER.filter((item) => categorySet.has(item)),
    ...Array.from(categorySet).filter((item) => !CATEGORY_ORDER.includes(item)).sort(),
  ];

  const rows = monthColumns.map((month) => {
    const values: Record<string, number> = {};
    orderedCategories.forEach((category) => {
      values[category] = monthCategoryCounts.get(month.key)?.[category] || 0;
    });

    return {
      id: month.key,
      label: month.label,
      values,
      total: monthTotals.get(month.key) || 0,
    };
  });

  const columnTotals = orderedCategories.reduce<Record<string, number>>((acc, category) => {
    acc[category] = rows.reduce((sum, row) => sum + (row.values[category] || 0), 0);
    return acc;
  }, {});

  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0);

  return {
    categories: orderedCategories,
    rows,
    columnTotals,
    grandTotal,
  };
}

function buildHierarchicalRows(
  reports: Report[],
  monthColumns: MonthColumn[],
  primaryLabel: (report: Report) => string,
  secondaryLabel: (report: Report) => string
) {
  const buckets = new Map<string, PivotRow>();
  const validMonthKeys = new Set(monthColumns.map((m) => m.key));

  reports.forEach((report) => {
    const month = extractMonthColumn(report);
    if (!month || !validMonthKeys.has(month.key)) return;

    const primary = normalizeText(primaryLabel(report), '-');
    const secondary = normalizeText(secondaryLabel(report), '-');
    const key = `${primary}::${secondary}`;

    if (!buckets.has(key)) {
      buckets.set(key, {
        id: key,
        primary,
        secondary,
        values: {},
        total: 0,
      });
    }

    const row = buckets.get(key)!;
    row.values[month.key] = (row.values[month.key] || 0) + 1;
    row.total += 1;
  });

  const rows = Array.from(buckets.values()).sort((a, b) => {
    if (a.primary !== b.primary) return a.primary.localeCompare(b.primary);
    if (b.total !== a.total) return b.total - a.total;
    return (a.secondary || '').localeCompare(b.secondary || '');
  });

  const monthTotals = monthColumns.reduce<Record<string, number>>((acc, month) => {
    acc[month.key] = rows.reduce((sum, row) => sum + (row.values[month.key] || 0), 0);
    return acc;
  }, {});

  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0);

  return { rows, monthTotals, grandTotal };
}

function buildSingleDimensionRows(
  reports: Report[],
  monthColumns: MonthColumn[],
  label: (report: Report) => string
) {
  const buckets = new Map<string, PivotRow>();
  const validMonthKeys = new Set(monthColumns.map((m) => m.key));

  reports.forEach((report) => {
    const month = extractMonthColumn(report);
    if (!month || !validMonthKeys.has(month.key)) return;

    const primary = normalizeText(label(report), '-');
    if (!hasMeaningfulValue(primary)) return;

    if (!buckets.has(primary)) {
      buckets.set(primary, {
        id: primary,
        primary,
        values: {},
        total: 0,
      });
    }

    const row = buckets.get(primary)!;
    row.values[month.key] = (row.values[month.key] || 0) + 1;
    row.total += 1;
  });

  const rows = Array.from(buckets.values()).sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.primary.localeCompare(b.primary);
  });

  const monthTotals = monthColumns.reduce<Record<string, number>>((acc, month) => {
    acc[month.key] = rows.reduce((sum, row) => sum + (row.values[month.key] || 0), 0);
    return acc;
  }, {});

  const grandTotal = rows.reduce((sum, row) => sum + row.total, 0);

  return { rows, monthTotals, grandTotal };
}

function cellShade(value: number, maxValue: number) {
  if (!value || !maxValue) return 'transparent';
  const ratio = Math.min(1, value / maxValue);
  const alpha = 0.1 + ratio * 0.35;
  return `oklch(0.67 0.16 145 / ${alpha.toFixed(3)})`;
}

type TrendDirection = 'down' | 'up' | 'auto';

function computeDeltaPct(current: number, previous: number) {
  if (current === 0 && previous === 0) return null;
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round((Math.abs(current - previous) / previous) * 100);
}

function computeRowTrend(
  row: { values: Record<string, number> },
  monthColumns: MonthColumn[]
): { current: number; previous: number; deltaPct: number } | null {
  if (monthColumns.length < 2) return null;

  const lastMonth = monthColumns[monthColumns.length - 1];
  const prevMonth = monthColumns[monthColumns.length - 2];
  const current = row.values[lastMonth.key] || 0;
  const previous = row.values[prevMonth.key] || 0;
  const deltaPct = computeDeltaPct(current, previous);

  if (deltaPct === null) return null;
  return { current, previous, deltaPct };
}

function isPositiveTrendForLabel(label: string): boolean | null {
  const lower = label.toLowerCase();
  if (lower.includes('compliment')) return true;
  if (lower.includes('irregular') || lower.includes('complaint') || lower.includes('complain')) return false;
  return null;
}

function TrendBadge({
  trend,
  positiveTrend,
  rowLabel,
}: {
  trend: { current: number; previous: number; deltaPct: number } | null;
  positiveTrend: TrendDirection;
  rowLabel?: string;
}) {
  if (!trend) return <span className="text-[10px] font-semibold text-[#333]">-</span>;

  const { current, previous, deltaPct } = trend;
  if (current === previous) return <span className="text-[10px] font-black text-[#333]">→0%</span>;

  const isDown = current < previous;
  const isUp = current > previous;
  let isGood: boolean;

  if (positiveTrend === 'down') {
    isGood = isDown;
  } else if (positiveTrend === 'up') {
    isGood = isUp;
  } else {
    const labelResult = rowLabel ? isPositiveTrendForLabel(rowLabel) : null;
    if (labelResult === true) isGood = isUp;
    else if (labelResult === false) isGood = isDown;
    else isGood = isDown;
  }

  const color = isGood ? 'text-[#18833a]' : 'text-[#df2935]';
  const arrow = isDown ? '↓' : '↑';

  return <span className={`text-[11px] font-black ${color}`}>{arrow}{deltaPct}%</span>;
}

function buildYearlyMonthRows(
  reports: Report[],
  year: number
) {
  const monthRows: YearlyCategoryMonthRow[] = Array.from({ length: 12 }, (_, monthIndex) => {
    const monthLabel = new Date(year, monthIndex, 1).toLocaleString('en-US', { month: 'short' }).toUpperCase();
    const values = {
      irregularity: 0,
      complaint: 0,
      compliment: 0,
      total: 0,
    };

    reports.forEach((report) => {
      const month = extractMonthColumn(report);
      if (!month || month.year !== year || month.monthIndex !== monthIndex) return;

      const category = resolveCategory(report);
      values.total += 1;
      if (category === 'Irregularity') values.irregularity += 1;
      if (category === 'Complaint') values.complaint += 1;
      if (category === 'Compliment') values.compliment += 1;
    });

    return {
      id: `${year}-${monthIndex}`,
      monthIndex,
      monthLabel,
      ...values,
    };
  });

  const totals = monthRows.reduce(
    (acc, row) => ({
      irregularity: acc.irregularity + row.irregularity,
      complaint: acc.complaint + row.complaint,
      compliment: acc.compliment + row.compliment,
      total: acc.total + row.total,
    }),
    { irregularity: 0, complaint: 0, compliment: 0, total: 0 }
  );

  return { rows: monthRows, totals };
}

function buildYearComparisonRows(
  previousYearTotals: { irregularity: number; complaint: number; compliment: number; total: number },
  currentYearTotals: { irregularity: number; complaint: number; compliment: number; total: number }
) {
  const metrics = [
    { id: 'irregularity', label: 'Irregularity' },
    { id: 'complaint', label: 'Complaint' },
    { id: 'compliment', label: 'Compliment' },
    { id: 'total', label: 'Total' },
  ] as const;

  return metrics.map((metric) => {
    const previous = previousYearTotals[metric.id];
    const current = currentYearTotals[metric.id];
    const deltaPct = previous === 0 ? 0 : (Math.abs(current - previous) / previous) * 100;

    let direction: YearComparisonRow['direction'] = 'flat';
    if (previous === 0) direction = 'no-baseline';
    else if (current === previous) direction = 'flat';
    else {
      direction = current > previous ? 'improvement' : 'decline';
    }

    return {
      id: metric.id,
      label: metric.label,
      current,
      previous,
      deltaPct,
      direction,
    };
  });
}

function matchesSingleContext(report: Report, context: DrilldownSingleContext, primaryValue: string) {
  switch (context) {
    case 'landside-category':
      return normalizeText(report.terminal_area_category, '-') === primaryValue;
    case 'airside-category':
      return normalizeText(report.apron_area_category, '-') === primaryValue;
    case 'general-category':
      return normalizeText(report.general_category, '-') === primaryValue;
    case 'case-classification':
      return normalizeText(report.case_classification, '-') === primaryValue;
    case 'root-cause':
      return normalizeText(report.identification_of_root, '-') === primaryValue;
    default:
      return false;
  }
}

function matchesHierarchyContext(
  report: Report,
  context: DrilldownHierarchyContext,
  primaryValue: string,
  secondaryValue: string
) {
  switch (context) {
    case 'summary-station':
      return (
        normalizeText(report.stations?.code || report.branch, 'Unknown') === primaryValue &&
        resolveCategory(report) === secondaryValue
      );
    case 'summary-airlines':
      return (
        normalizeText(report.airlines || report.airline, 'Non Airline Case') === primaryValue &&
        resolveCategory(report) === secondaryValue
      );
    case 'landside-airlines':
      return (
        normalizeText(report.airlines || report.airline, 'Non Airline Case') === primaryValue &&
        normalizeText(report.terminal_area_category, '-') === secondaryValue
      );
    case 'airside-airlines':
      return (
        normalizeText(report.airlines || report.airline, 'Non Airline Case') === primaryValue &&
        normalizeText(report.apron_area_category, '-') === secondaryValue
      );
    case 'general-airlines':
      return (
        normalizeText(report.airlines || report.airline, 'Non Airline Case') === primaryValue &&
        normalizeText(report.general_category, '-') === secondaryValue
      );
    default:
      return false;
  }
}

export function SummaryReportTab({ reports }: SummaryReportTabProps) {
  const [selectedSummaryBranch, setSelectedSummaryBranch] = useState('all');
  const [selectedSummaryAirline, setSelectedSummaryAirline] = useState('all');

  // Drilldown Hook
  const { openDrilldown, DrilldownRenderer } = useDrilldown();

  const currentYearReports = useMemo(
    () => reports.filter((report) => {
      const month = extractMonthColumn(report);
      const isCurrentYear = month && month.year === 2026;
      return isCurrentYear;
    }),
    [reports]
  );
  const currentYearMonthColumns = useMemo(
    () => buildMonthColumns(currentYearReports),
    [currentYearReports]
  );
  const summaryBranchOptions = useMemo(
    () =>
      Array.from(
        new Set(
          reports
            .map((report) => resolveBranchLabel(report))
            .filter((value) => hasMeaningfulValue(value))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [reports]
  );
  const summaryAirlineOptions = useMemo(
    () =>
      Array.from(
        new Set(
          reports
            .map((report) => resolveAirlineLabel(report))
            .filter((value) => hasMeaningfulValue(value))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [reports]
  );
  const filteredSummaryReports = useMemo(
    () =>
      reports.filter((report) => {
        const matchesBranch =
          selectedSummaryBranch === 'all' || resolveBranchLabel(report) === selectedSummaryBranch;
        const matchesAirline =
          selectedSummaryAirline === 'all' || resolveAirlineLabel(report) === selectedSummaryAirline;
        return matchesBranch && matchesAirline;
      }),
    [reports, selectedSummaryBranch, selectedSummaryAirline]
  );
  const filteredSummaryMonthColumns = useMemo(
    () => buildMonthColumns(filteredSummaryReports),
    [filteredSummaryReports]
  );
  const summaryYears = useMemo(() => {
    const years = Array.from(new Set(filteredSummaryMonthColumns.map((month) => month.year))).sort((a, b) => a - b);
    return years.slice(-2);
  }, [filteredSummaryMonthColumns]);
  const hasComparableSummaryYears = summaryYears.length >= 2;
  const previousYear = summaryYears[0] ?? null;
  const comparisonCurrentYear = summaryYears[summaryYears.length - 1] ?? null;

  const categorySummary = useMemo(
    () => buildCategorySummaryRows(currentYearReports, currentYearMonthColumns),
    [currentYearReports, currentYearMonthColumns]
  );

  const stationSummary = useMemo(
    () =>
      buildHierarchicalRows(
        currentYearReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.stations?.code || report.branch, 'Unknown'),
        (report) => resolveCategory(report)
      ),
    [currentYearReports, currentYearMonthColumns]
  );

  const airlineSummary = useMemo(
    () =>
      buildHierarchicalRows(
        currentYearReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
        (report) => resolveCategory(report)
      ),
    [currentYearReports, currentYearMonthColumns]
  );

  const caseClassificationReports = useMemo(
    () =>
      currentYearReports.filter(
        (report) =>
          hasMeaningfulValue(report.case_classification) &&
          resolveCategory(report) !== 'Compliment'
      ),
    [currentYearReports]
  );

  const rootCauseReports = useMemo(
    () =>
      currentYearReports.filter(
        (report) =>
          hasMeaningfulValue(report.identification_of_root) &&
          resolveCategory(report) !== 'Compliment'
      ),
    [currentYearReports]
  );

  const caseClassificationSummary = useMemo(
    () =>
      buildSingleDimensionRows(
        caseClassificationReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.case_classification)
      ),
    [caseClassificationReports, currentYearMonthColumns]
  );

  const rootCauseSummary = useMemo(
    () =>
      buildSingleDimensionRows(
        rootCauseReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.identification_of_root)
      ),
    [rootCauseReports, currentYearMonthColumns]
  );

  const previousYearSummary = useMemo(
    () => (previousYear !== null ? buildYearlyMonthRows(filteredSummaryReports, previousYear) : null),
    [filteredSummaryReports, previousYear]
  );

  const currentYearSummary = useMemo(
    () => (comparisonCurrentYear !== null ? buildYearlyMonthRows(filteredSummaryReports, comparisonCurrentYear) : null),
    [filteredSummaryReports, comparisonCurrentYear]
  );

  const yearComparisonRows = useMemo(
    () =>
      previousYearSummary && currentYearSummary
        ? buildYearComparisonRows(
            previousYearSummary.totals,
            currentYearSummary.totals
          )
        : [],
    [previousYearSummary, currentYearSummary]
  );

  const landsideReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.terminal_area_category)),
    [currentYearReports]
  );

  const landsideCategorySummary = useMemo(
    () =>
      buildSingleDimensionRows(
        landsideReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.terminal_area_category)
      ),
    [landsideReports, currentYearMonthColumns]
  );

  const landsideAirlineSummary = useMemo(
    () =>
      buildHierarchicalRows(
        landsideReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
        (report) => normalizeText(report.terminal_area_category)
      ),
    [landsideReports, currentYearMonthColumns]
  );

  const airsideReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.apron_area_category)),
    [currentYearReports]
  );

  const airsideCategorySummary = useMemo(
    () =>
      buildSingleDimensionRows(
        airsideReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.apron_area_category)
      ),
    [airsideReports, currentYearMonthColumns]
  );

  const airsideAirlineSummary = useMemo(
    () =>
      buildHierarchicalRows(
        airsideReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
        (report) => normalizeText(report.apron_area_category)
      ),
    [airsideReports, currentYearMonthColumns]
  );

  const generalServiceReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.general_category)),
    [currentYearReports]
  );

  const generalServiceCategorySummary = useMemo(
    () =>
      buildSingleDimensionRows(
        generalServiceReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.general_category)
      ),
    [generalServiceReports, currentYearMonthColumns]
  );

  const generalServiceAirlineSummary = useMemo(
    () =>
      buildHierarchicalRows(
        generalServiceReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
        (report) => normalizeText(report.general_category)
      ),
    [generalServiceReports, currentYearMonthColumns]
  );

  /**
   * Handle cell click for drilldown - filter reports based on month and category
   */
  const handleCategoryCellClick = (monthKey: string, category: string) => {
    const filteredReports = currentYearReports.filter((report) => {
      const month = extractMonthColumn(report);
      const monthMatch = month && month.key === monthKey;
      const reportCategory = resolveCategory(report);
      const categoryMatch = reportCategory === category;
      return monthMatch && categoryMatch;
    });

    if (filteredReports.length > 0) {
      const monthColumn = currentYearMonthColumns.find((m) => m.key === monthKey);
      const monthLabel = monthColumn ? `${monthColumn.label} ${monthColumn.year}` : monthKey;
      const title = `${monthLabel} - ${category}`;
      openDrilldown(filteredReports, title);
    }
  };

  /**
   * Handle cell click for single dimension pivot (e.g., landside, airside, general)
   */
  const handleSingleDimensionCellClick = (
    context: DrilldownSingleContext,
    monthKey: string,
    primaryValue: string
  ) => {
    const filteredReports = currentYearReports.filter((report) => {
      const month = extractMonthColumn(report);
      const monthMatch = month && month.key === monthKey;
      if (!monthMatch) return false;

      return matchesSingleContext(report, context, primaryValue);
    });

    if (filteredReports.length > 0) {
      const monthColumn = currentYearMonthColumns.find((m) => m.key === monthKey);
      const monthLabel = monthColumn ? `${monthColumn.label} ${monthColumn.year}` : monthKey;
      const title = `${monthLabel} - ${primaryValue}`;
      openDrilldown(filteredReports, title);
    }
  };

  /**
   * Handle cell click for hierarchical pivot (e.g., station, airlines)
   */
  const handleHierarchicalCellClick = (
    context: DrilldownHierarchyContext,
    monthKey: string,
    primaryValue: string,
    secondaryValue: string
  ) => {
    const filteredReports = currentYearReports.filter((report) => {
      const month = extractMonthColumn(report);
      const monthMatch = month && month.key === monthKey;
      if (!monthMatch) return false;

      return matchesHierarchyContext(report, context, primaryValue, secondaryValue);
    });

    if (filteredReports.length > 0) {
      const monthColumn = currentYearMonthColumns.find((m) => m.key === monthKey);
      const monthLabel = monthColumn ? `${monthColumn.label} ${monthColumn.year}` : monthKey;
      const title = `${monthLabel} - ${primaryValue} / ${secondaryValue}`;
      openDrilldown(filteredReports, title);
    }
  };

  const sectionAiContext = useMemo(() => ({
    section: 'Summary Report',
    title: 'Summary Report',
    chartType: 'section_summary_report',
    chartData: [
      ...categorySummary.rows.map((row) => ({ label: `Category ${row.label}`, value: row.total, values: row.values })),
      ...stationSummary.rows.slice(0, 12).map((row) => ({ label: `Station ${row.primary} / ${row.secondary || '-'}`, value: row.total, values: row.values })),
      ...airlineSummary.rows.slice(0, 12).map((row) => ({ label: `Airline ${row.primary} / ${row.secondary || '-'}`, value: row.total, values: row.values })),
      ...yearComparisonRows.map((row) => ({ label: `YoY ${row.label}`, value: row.current, secondary: `${Math.round(row.deltaPct)}% vs previous year` })),
    ],
    featureHints: ['forecasting', 'seasonality', 'riskScoring', 'summarization', 'actionRecommendation'],
  }), [airlineSummary.rows, categorySummary.rows, stationSummary.rows, yearComparisonRows]);

  return (
    <div className="space-y-7 bg-[#fbfdf8] px-2 py-2 tabular-nums text-[#2f2f2f]">
      <div className="flex flex-col gap-3 border-t border-[#d8ded7] bg-white/35 px-2 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-8 w-[4px] shrink-0 bg-[#007073] shadow-[6px_0_0_#d9911e]" aria-hidden="true" />
          <h2 className="min-w-0 text-pretty text-[22px] font-black leading-tight tracking-[-0.015em] text-[#007073]">
            Summary Report
          </h2>
        </div>
        <SectionAiSummaryInsightButton context={sectionAiContext} />
      </div>

      {hasComparableSummaryYears && previousYearSummary && currentYearSummary && previousYear !== null && comparisonCurrentYear !== null ? (
        <section>
          <AnnualReportSummary
            previousYear={previousYear}
            currentYear={comparisonCurrentYear}
            previousRows={previousYearSummary.rows}
            currentRows={currentYearSummary.rows}
            comparisonRows={yearComparisonRows}
            branchOptions={summaryBranchOptions}
            airlineOptions={summaryAirlineOptions}
            selectedBranch={selectedSummaryBranch}
            selectedAirline={selectedSummaryAirline}
            onBranchChange={setSelectedSummaryBranch}
            onAirlineChange={setSelectedSummaryAirline}
          />
        </section>
      ) : selectedSummaryBranch !== 'all' || selectedSummaryAirline !== 'all' ? (
        <section className="border border-[#8a8a8a] bg-white px-4 py-3 text-sm font-semibold text-[#333]">
          Filter saat ini tidak memiliki data yang cukup untuk membandingkan dua tahun.
        </section>
      ) : null}

      <SummarySection title="Summary Report Overview - Category Station Airlines">
        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[0.82fr_1.02fr_1.15fr]">
          <CategoryMonthPivotTable
            title="Summary Category"
            categories={categorySummary.categories}
          rows={categorySummary.rows}
          columnTotals={categorySummary.columnTotals}
          grandTotal={categorySummary.grandTotal}
          scrollable
          onCellClick={handleCategoryCellClick}
        />
          <HierarchicalMonthPivotTable
            title="Summary Station"
            primaryHeader="Station"
            secondaryHeader="Report Category"
            monthColumns={currentYearMonthColumns}
            rows={stationSummary.rows}
          monthTotals={stationSummary.monthTotals}
          grandTotal={stationSummary.grandTotal}
          scrollable
          onCellClick={(monthKey, primaryValue, secondaryValue) =>
            handleHierarchicalCellClick('summary-station', monthKey, primaryValue, secondaryValue)
          }
          />
          <HierarchicalMonthPivotTable
            title="Summary Airlines"
            primaryHeader="Airlines"
            secondaryHeader="Report Category"
            monthColumns={currentYearMonthColumns}
            rows={airlineSummary.rows}
          monthTotals={airlineSummary.monthTotals}
          grandTotal={airlineSummary.grandTotal}
          scrollable
          onCellClick={(monthKey, primaryValue, secondaryValue) =>
            handleHierarchicalCellClick('summary-airlines', monthKey, primaryValue, secondaryValue)
          }
          />
        </div>
      </SummarySection>

      <SummarySection title="Summary Report Case Classification and Identification of Root">
        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
          <SingleDimensionMonthPivotTable
            title="Report Case Classification"
            primaryHeader="Case Classification"
            monthColumns={currentYearMonthColumns}
            rows={caseClassificationSummary.rows}
            monthTotals={caseClassificationSummary.monthTotals}
            grandTotal={caseClassificationSummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue) =>
              handleSingleDimensionCellClick('case-classification', monthKey, primaryValue)
            }
          />
          <SingleDimensionMonthPivotTable
            title="Report identification of Root"
            primaryHeader="Identification of Root"
            monthColumns={currentYearMonthColumns}
            rows={rootCauseSummary.rows}
            monthTotals={rootCauseSummary.monthTotals}
            grandTotal={rootCauseSummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue) =>
              handleSingleDimensionCellClick('root-cause', monthKey, primaryValue)
            }
          />
        </div>
      </SummarySection>

      <SummarySection title="Summary Report Landside Area Category">
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
          <SingleDimensionMonthPivotTable
            title="Report Landside Category Area"
            primaryHeader="Terminal Area Category"
            monthColumns={currentYearMonthColumns}
            rows={landsideCategorySummary.rows}
            monthTotals={landsideCategorySummary.monthTotals}
            grandTotal={landsideCategorySummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue) =>
              handleSingleDimensionCellClick('landside-category', monthKey, primaryValue)
            }
          />
          <HierarchicalMonthPivotTable
            title="Landside Area by Airlines Report"
            primaryHeader="Airlines"
            secondaryHeader="Terminal Area Category"
            monthColumns={currentYearMonthColumns}
            rows={landsideAirlineSummary.rows}
            monthTotals={landsideAirlineSummary.monthTotals}
            grandTotal={landsideAirlineSummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue, secondaryValue) =>
              handleHierarchicalCellClick('landside-airlines', monthKey, primaryValue, secondaryValue)
            }
          />
        </div>
      </SummarySection>

      <SummarySection title="Summary Report Airside/Apron Area Category">
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
          <SingleDimensionMonthPivotTable
            title="Report Airside Category Area"
            primaryHeader="Apron Area Category"
            monthColumns={currentYearMonthColumns}
            rows={airsideCategorySummary.rows}
            monthTotals={airsideCategorySummary.monthTotals}
            grandTotal={airsideCategorySummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue) =>
              handleSingleDimensionCellClick('airside-category', monthKey, primaryValue)
            }
          />
          <HierarchicalMonthPivotTable
            title="Airside Area by Airlines Report"
            primaryHeader="Airlines"
            secondaryHeader="Apron Area Category"
            monthColumns={currentYearMonthColumns}
            rows={airsideAirlineSummary.rows}
            monthTotals={airsideAirlineSummary.monthTotals}
            grandTotal={airsideAirlineSummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue, secondaryValue) =>
              handleHierarchicalCellClick('airside-airlines', monthKey, primaryValue, secondaryValue)
            }
          />
        </div>
      </SummarySection>

      <SummarySection title="Summary Report General Service Category">
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
          <SingleDimensionMonthPivotTable
            title="Report General Service"
            primaryHeader="General Category"
            monthColumns={currentYearMonthColumns}
            rows={generalServiceCategorySummary.rows}
            monthTotals={generalServiceCategorySummary.monthTotals}
            grandTotal={generalServiceCategorySummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue) =>
              handleSingleDimensionCellClick('general-category', monthKey, primaryValue)
            }
          />
          <HierarchicalMonthPivotTable
            title="General Service by Airlines Report"
            primaryHeader="Airlines"
            secondaryHeader="General Category"
            monthColumns={currentYearMonthColumns}
            rows={generalServiceAirlineSummary.rows}
            monthTotals={generalServiceAirlineSummary.monthTotals}
            grandTotal={generalServiceAirlineSummary.grandTotal}
            compact
            scrollable
            onCellClick={(monthKey, primaryValue, secondaryValue) =>
              handleHierarchicalCellClick('general-airlines', monthKey, primaryValue, secondaryValue)
            }
          />
        </div>
      </SummarySection>

      {/* Drilldown Drawer */}
      <DrilldownRenderer />
    </div>
  );
}

function SummarySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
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

function AnnualMetricStrip({
  previousYear,
  currentYear,
  previousRows,
  currentRows,
  comparisonRows,
}: {
  previousYear: number;
  currentYear: number;
  previousRows: YearlyCategoryMonthRow[];
  currentRows: YearlyCategoryMonthRow[];
  comparisonRows: YearComparisonRow[];
}) {
  const previousTotal = previousRows.reduce((sum, row) => sum + row.total, 0);
  const currentTotal = currentRows.reduce((sum, row) => sum + row.total, 0);
  const activeMonths = currentRows.filter((row) => row.total > 0).length;
  const peakMonth = currentRows.reduce<YearlyCategoryMonthRow | null>(
    (peak, row) => (!peak || row.total > peak.total ? row : peak),
    null
  );
  const totalComparison = comparisonRows.find((row) => row.id === 'total');
  const isLower = currentTotal < previousTotal;
  const deltaLabel = totalComparison
    ? `${isLower ? '↓' : currentTotal > previousTotal ? '↑' : '→'}${Math.round(totalComparison.deltaPct)}%`
    : '-';

  const items = [
    {
      label: String(currentYear),
      value: currentTotal,
      detail: 'current total',
      tone: 'text-[#007073]',
    },
    {
      label: String(previousYear),
      value: previousTotal,
      detail: 'previous total',
      tone: 'text-[#324047]',
    },
    {
      label: 'YoY',
      value: deltaLabel,
      detail: isLower ? 'lower volume' : 'higher volume',
      tone: isLower ? 'text-[#18833a]' : 'text-[#df2935]',
    },
    {
      label: 'Peak',
      value: peakMonth ? peakMonth.monthLabel : '-',
      detail: `${activeMonths}/12 active months`,
      tone: 'text-[#8a5a00]',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="min-w-0 border border-[#cfd8ce] bg-white px-3 py-2 shadow-[0_1px_4px_rgba(15,23,42,0.08)]"
        >
          <div className="text-[0.58rem] font-black uppercase tracking-[0.16em] text-[#61706a]">
            {item.label}
          </div>
          <div className={`mt-1 truncate text-[1.35rem] font-black leading-none ${item.tone}`}>
            {item.value}
          </div>
          <div className="mt-1 truncate text-[0.68rem] font-bold uppercase tracking-[0.08em] text-[#6a756e]">
            {item.detail}
          </div>
        </div>
      ))}
    </div>
  );
}

function YearTrendChartPanel({
  previousYear,
  currentYear,
  previousRows,
  currentRows,
}: {
  previousYear: number;
  currentYear: number;
  previousRows: YearlyCategoryMonthRow[];
  currentRows: YearlyCategoryMonthRow[];
}) {
  const chartData = currentRows.map((row, index) => ({
    month: row.monthLabel,
    [String(previousYear)]: previousRows[index]?.total || 0,
    [String(currentYear)]: row.total,
  }));

  return (
    <div className={TABLE_FRAME_CLASS}>
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#d7ded2] bg-[#fbfdf8] px-2">
        <h3 className={TABLE_TITLE_CLASS}>Monthly Total Trend</h3>
        <ChartAiAnalysisButton
          context={{
            section: 'Summary Report',
            chartTitle: `Monthly Trend ${previousYear} vs ${currentYear}`,
            chartType: 'monthly_trend_combo_chart',
            chartData,
            featureHints: summaryReportFeatureHints(`Monthly Trend ${previousYear} vs ${currentYear}`),
          }}
        />
      </div>
      <div className="sr-only">
        Monthly total trend chart comparing {previousYear} and {currentYear}.
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            accessibilityLayer
            data={chartData}
            margin={{ top: 10, right: 10, bottom: 0, left: -8 }}
            role="img"
            aria-label={`Monthly total trend comparing ${previousYear} and ${currentYear}`}
          >
            <CartesianGrid stroke="#dce5dc" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fill: '#3f4742', fontSize: 10, fontWeight: 700 }}
              axisLine={{ stroke: '#aeb8ad' }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: '#3f4742', fontSize: 10, fontWeight: 700 }}
              axisLine={{ stroke: '#aeb8ad' }}
              tickLine={false}
              width={34}
            />
            <Tooltip
              cursor={{ fill: 'rgba(0,112,115,0.08)' }}
              contentStyle={{
                border: '1px solid #b9c9b6',
                borderRadius: 0,
                boxShadow: '0 8px 20px rgba(15,23,42,0.12)',
                fontSize: 12,
                fontWeight: 700,
              }}
              labelStyle={{ color: '#007073', fontWeight: 900 }}
            />
            <Bar dataKey={String(previousYear)} name={String(previousYear)} fill="#c5d5cb" barSize={12} radius={[2, 2, 0, 0]} />
            <Line
              type="monotone"
              dataKey={String(currentYear)}
              name={String(currentYear)}
              stroke="#007073"
              strokeWidth={2.4}
              dot={{ r: 2.5, fill: '#007073', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#007073', stroke: '#ffffff', strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function AnnualReportSummary({
  previousYear,
  currentYear,
  previousRows,
  currentRows,
  comparisonRows,
  branchOptions,
  airlineOptions,
  selectedBranch,
  selectedAirline,
  onBranchChange,
  onAirlineChange,
}: {
  previousYear: number;
  currentYear: number;
  previousRows: YearlyCategoryMonthRow[];
  currentRows: YearlyCategoryMonthRow[];
  comparisonRows: YearComparisonRow[];
  branchOptions: string[];
  airlineOptions: string[];
  selectedBranch: string;
  selectedAirline: string;
  onBranchChange: (value: string) => void;
  onAirlineChange: (value: string) => void;
}) {
  return (
    <div className="space-y-4 border border-[#d7ded2] border-l-4 border-l-[#007073] bg-[#fdfefa] px-3 py-3 shadow-[0_2px_12px_rgba(15,23,42,0.1)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-[0.64rem] font-black uppercase tracking-[0.16em] text-[#444]">
              <span className="border border-[#8a8a8a] bg-white px-2.5 py-0.5 shadow-[inset_0_-2px_0_rgba(0,112,115,0.12)]">Periode</span>
              <span>{previousYear} &amp; {currentYear}</span>
            </div>
            <h2 className="text-pretty text-[22px] font-black leading-tight tracking-[-0.015em] text-[#007073]">
              MoM &amp; YoY Report Summary
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex min-w-[180px] flex-col gap-1">
            <span className="text-[0.62rem] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Branch
            </span>
            <select
              value={selectedBranch}
              onChange={(event) => onBranchChange(event.target.value)}
              className="h-9 border border-[#8a8a8a] bg-white px-3 text-sm font-semibold text-[#333] outline-none transition-[border-color,box-shadow] focus:border-[#007073] focus-visible:ring-2 focus-visible:ring-[#007073]/25"
            >
              <option value="all">All Branch</option>
              {branchOptions.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-[220px] flex-col gap-1">
            <span className="text-[0.62rem] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Airlines
            </span>
            <select
              value={selectedAirline}
              onChange={(event) => onAirlineChange(event.target.value)}
              className="h-9 border border-[#8a8a8a] bg-white px-3 text-sm font-semibold text-[#333] outline-none transition-[border-color,box-shadow] focus:border-[#007073] focus-visible:ring-2 focus-visible:ring-[#007073]/25"
            >
              <option value="all">All Airlines</option>
              {airlineOptions.map((airline) => (
                <option key={airline} value={airline}>
                  {airline}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <AnnualMetricStrip
        previousYear={previousYear}
        currentYear={currentYear}
        previousRows={previousRows}
        currentRows={currentRows}
        comparisonRows={comparisonRows}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <YearCategorySummaryTable year={previousYear} rows={previousRows} />
        <YearCategorySummaryTable year={currentYear} rows={currentRows} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.58fr)_minmax(0,0.42fr)]">
        <YearImprovementSummaryTable
          previousYear={previousYear}
          currentYear={currentYear}
          rows={comparisonRows}
        />
        <YearTrendChartPanel
          previousYear={previousYear}
          currentYear={currentYear}
          previousRows={previousRows}
          currentRows={currentRows}
        />
      </div>
    </div>
  );
}

function YearCategorySummaryTable({
  year,
  rows,
}: {
  year: number;
  rows: YearlyCategoryMonthRow[];
}) {
  return (
    <div className={TABLE_FRAME_CLASS}>
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#d7ded2] bg-[#fbfdf8] px-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-4 w-[3px] shrink-0 bg-[#d9911e]" aria-hidden="true" />
          <h4 className={TABLE_TITLE_CLASS}>{year}</h4>
        </div>
        <ChartAiAnalysisButton
          context={{
            section: 'Summary Report',
            chartTitle: `MoM ${year}`,
            chartType: 'year_month_category_table',
            chartData: rows,
            featureHints: summaryReportFeatureHints(`MoM ${year}`),
          }}
        />
      </div>
      <div className={TABLE_VIEWPORT_CLASS}>
        <table className="w-full min-w-[760px] border-collapse text-[10px] sm:text-[11px]">
          <thead className="sticky top-0 z-20">
            <tr className={PIVOT_HEADER}>
              <th className="border border-[#6f6f6f] px-3 py-2 text-left text-[0.72rem] font-black">Month</th>
              <th className="border border-[#6f6f6f] px-3 py-2 text-center text-[0.72rem] font-black">Irregularity</th>
              <th className="border border-[#6f6f6f] px-3 py-2 text-center text-[0.72rem] font-black">Complaint</th>
              <th className="border border-[#6f6f6f] px-3 py-2 text-center text-[0.72rem] font-black">Compliment</th>
              <th className="border border-[#6f6f6f] px-3 py-2 text-center text-[0.72rem] font-black">Total</th>
              <th className="border border-[#6f6f6f] px-3 py-2 text-center text-[0.72rem] font-black uppercase tracking-[0.16em]">VS PREV MO</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const previous = index > 0 ? rows[index - 1].total : 0;
              const deltaPct = index > 0 ? computeDeltaPct(row.total, previous) : null;
              const trend = deltaPct === null ? null : { current: row.total, previous, deltaPct };
              return (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/45">
                <td className={`border ${BORDER} px-3 py-2 font-black uppercase tracking-[0.08em] text-[#333]`}>
                  {row.monthLabel}
                </td>
                <td className={`border ${BORDER} px-3 py-2 text-center text-[0.98rem] font-medium text-[#333]`}>
                  {row.irregularity > 0 ? row.irregularity : '-'}
                </td>
                <td className={`border ${BORDER} px-3 py-2 text-center text-[0.98rem] font-medium text-[#333]`}>
                  {row.complaint > 0 ? row.complaint : '-'}
                </td>
                <td className={`border ${BORDER} px-3 py-2 text-center text-[0.98rem] font-black text-[#333]`}>
                  {row.compliment > 0 ? row.compliment : '-'}
                </td>
                <td className={`border ${BORDER} px-3 py-2 text-center text-[1rem] font-black text-[#222]`}>
                  {row.total > 0 ? row.total : '-'}
                </td>
                <td className={`border ${BORDER} px-3 py-2 text-center`}>
                  <TrendBadge trend={trend} positiveTrend="down" rowLabel="total" />
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function YearImprovementSummaryTable({
  previousYear,
  currentYear,
  rows,
}: {
  previousYear: number;
  currentYear: number;
  rows: YearComparisonRow[];
}) {
  return (
    <div className={TABLE_FRAME_CLASS}>
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#d7ded2] bg-[#fbfdf8] px-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-4 w-[3px] shrink-0 bg-[#d9911e]" aria-hidden="true" />
          <h3 className={TABLE_TITLE_CLASS}>Full-Year Comparison</h3>
        </div>
        <ChartAiAnalysisButton
          context={{
            section: 'Summary Report',
            chartTitle: `YoY ${previousYear} vs ${currentYear}`,
            chartType: 'year_comparison_table',
            chartData: rows,
            featureHints: summaryReportFeatureHints(`YoY ${previousYear} vs ${currentYear}`),
          }}
        />
      </div>
      <div className={TABLE_VIEWPORT_CLASS}>
      <table className="w-full min-w-[760px] border-collapse text-[10px] sm:text-[11px]">
        <thead className="sticky top-0 z-20">
          <tr className={PIVOT_HEADER}>
            <th className="border border-[#6f6f6f] px-5 py-2 text-left text-[0.72rem] font-black">Category</th>
            <th className="border border-[#6f6f6f] px-3 py-2 text-right text-[0.72rem] font-black">{previousYear}</th>
            <th className="border border-[#6f6f6f] px-3 py-2 text-right text-[0.72rem] font-black">{currentYear}</th>
            <th className="border border-[#6f6f6f] px-5 py-2 text-right text-[0.72rem] font-black">YoY</th>
          </tr>
          <tr className="bg-white">
            <th className="border border-[#8a8a8a] px-5 py-1.5 text-left text-[0.62rem] font-bold uppercase tracking-[0.12em] text-[#444]" colSpan={4}>
              Full-year comparison: {previousYear} vs {currentYear}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isPositiveMetric = row.id === 'compliment';
            const isNegativeMetric = row.id === 'irregularity' || row.id === 'complaint';

            let tone: string;
            let icon: string;
            let bgClass: string;

            if (row.direction === 'flat') {
              tone = 'text-[#333]';
              icon = '→';
              bgClass = 'bg-slate-100';
            } else if (row.direction === 'no-baseline') {
              tone = 'text-[#333]';
              icon = '→';
              bgClass = 'bg-slate-100';
            } else {
              const isImprovement = row.direction === 'improvement';
              const isGood = isPositiveMetric ? isImprovement : isNegativeMetric ? !isImprovement : isImprovement;

              if (isGood) {
                tone = 'text-[oklch(0.76_0.18_160)]';
                icon = '↘';
                bgClass = 'bg-emerald-50';
              } else {
                tone = 'text-[oklch(0.72_0.24_20)]';
                icon = '↗';
                bgClass = 'bg-rose-50';
              }
            }

            const rowBackground =
              row.label.toLowerCase() === 'total'
                ? 'bg-[oklch(0.97_0.03_145)]'
                : 'bg-white';

            return (
              <tr
                key={row.id}
                className={`${rowBackground} hover:bg-[#eef7ef]`}
              >
                <td className="border border-[#8a8a8a] px-5 py-3 text-[0.98rem] font-black text-[#222]">
                  {row.label}
                </td>
                <td className="border border-[#8a8a8a] px-3 py-3 text-right text-[0.98rem] font-black text-[#444]">
                  {row.previous}
                </td>
                <td className="border border-[#8a8a8a] px-3 py-3 text-right text-[0.98rem] font-black text-[#222]">
                  {row.current}
                </td>
                <td className="border border-[#8a8a8a] px-5 py-3 text-right">
                  <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[0.82rem] font-black ${tone} ${bgClass}`}>
                    <span>{icon}</span>
                    <span>{row.direction === 'no-baseline' ? 'N/A' : `${Math.round(row.deltaPct)}%`}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}

function SingleDimensionMonthPivotTable({
  title,
  primaryHeader,
  monthColumns,
  rows,
  monthTotals,
  grandTotal,
  compact = false,
  onCellClick,
  scrollable = false,
}: {
  title: string;
  primaryHeader: string;
  monthColumns: MonthColumn[];
  rows: PivotRow[];
  monthTotals: Record<string, number>;
  grandTotal: number;
  compact?: boolean;
  onCellClick?: (monthKey: string, primaryValue: string) => void;
  scrollable?: boolean;
}) {
  const safeRows = compactRows(rows);
  const maxValue = Math.max(1, ...safeRows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  function getPrimaryRowSpan(rowIndex: number) {
    const primary = safeRows[rowIndex]?.primary;
    if (!primary) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < safeRows.length; nextIndex += 1) {
      if (safeRows[nextIndex].primary !== primary) break;
      span += 1;
    }

    return span;
  }

  const stickyBand = scrollable ? 'sticky top-0 z-20' : '';
  const stickyLabels = scrollable ? 'sticky top-[2.05rem] z-20' : '';

  return (
    <TableShell
      title={title}
      scrollable={scrollable}
      aiContext={{
        section: 'Summary Report',
        chartTitle: title,
        chartType: 'month_pivot',
        chartData: safeRows.map((row) => ({ name: row.primary, value: row.total, values: row.values })),
        featureHints: summaryReportFeatureHints(title),
      }}
    >
      {safeRows.length === 0 ? (
        <EmptyTableState label={title} />
      ) : (
      <div className={TABLE_VIEWPORT_CLASS}>
        <table className={`w-full min-w-[860px] border-collapse ${tableText}`}>
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyBand}`}>
              <th className={`border ${BORDER} px-3 py-2 text-right text-[10px] font-black`} colSpan={monthColumns.length + 3}>
                Date of Event (Date) / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyLabels}`}>
              <th className={`border ${BORDER} ${cellPadding} text-left text-[10px] font-normal text-[#333]`}>
                {primaryHeader}
              </th>
              {monthColumns.map((month) => (
                <th key={month.key} className={`border ${BORDER} ${cellPadding} text-center text-[10px] font-normal text-[#333] whitespace-nowrap`}>
                  {month.label}
                </th>
              ))}
              <th className={`border ${BORDER} ${cellPadding} text-right text-[10px] font-black text-[#333] whitespace-nowrap`}>
                Grand total
              </th>
              <th className={`border ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.16em] text-[#111] whitespace-nowrap`}>
                VS PREV MO
              </th>
            </tr>
          </thead>
          <tbody>
            {safeRows.map((row, index) => {
              const showPrimary = index === 0 || safeRows[index - 1].primary !== row.primary;
              const primaryRowSpan = showPrimary ? getPrimaryRowSpan(index) : 0;
              const trend = computeRowTrend(row, monthColumns);
              return (
              <tr key={row.id} className="hover:bg-[#eef7ef]">
                {showPrimary ? (
                  <td rowSpan={primaryRowSpan} className={`border ${BORDER} ${cellPadding} align-top font-semibold text-[#333] ${compact ? 'max-w-[420px]' : ''}`}>
                    {row.primary}
                  </td>
                ) : null}
                {monthColumns.map((month) => {
                  const value = row.values[month.key] || 0;
                  const isClickable = onCellClick && value > 0;
                  return (
                    <td
                      key={`${row.id}-${month.key}`}
                      className={`border ${BORDER} ${cellPadding} text-center font-semibold text-[#333] ${isClickable ? 'cursor-pointer transition-[transform,box-shadow,ring-color] duration-200 hover:z-10 hover:scale-110 hover:shadow-lg hover:ring-2 hover:ring-[#007073]/30' : ''}`}
                      style={{ backgroundColor: cellShade(value, maxValue) }}
                      onClick={() => isClickable && onCellClick(month.key, row.primary)}
                      title={`${row.primary} - ${month.label} ${month.year}: ${value} records`}
                    >
                      {value > 0 ? value : '-'}
                    </td>
                  );
                })}
                <td className={`border ${BORDER} ${cellPadding} text-right font-black text-[#222] whitespace-nowrap`}>{row.total}</td>
                <td className={`border ${BORDER} ${cellPadding} text-center whitespace-nowrap`}>
                  <TrendBadge trend={trend} positiveTrend="down" rowLabel={row.primary} />
                </td>
              </tr>
            );})}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 shadow-[0_-1px_0_#8a8a8a]">
            <tr className="bg-white">
              <td className={`border ${BORDER} px-3 py-2 font-black text-[#222]`}>
                Grand total
              </td>
              {monthColumns.map((month) => (
                <td key={month.key} className={`border ${BORDER} px-3 py-2 text-center font-black text-[#222]`}>
                  {monthTotals[month.key] || '-'}
                </td>
              ))}
              <td className={`border ${BORDER} px-3 py-2 text-right font-black text-[#222]`}>{grandTotal}</td>
              <td className={`border ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </TableShell>
  );
}

function TableShell({
  title,
  children,
  scrollable,
  aiContext,
}: {
  title: string;
  children: ReactNode;
  scrollable?: boolean;
  aiContext?: ChartAiContext;
}) {
  return (
    <div className={TABLE_FRAME_CLASS}>
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#d7ded2] bg-[#fbfdf8] px-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-4 w-[3px] shrink-0 bg-[#d9911e]" aria-hidden="true" />
          <h3 className={TABLE_TITLE_CLASS}>{title}</h3>
        </div>
        {aiContext ? <ChartAiAnalysisButton context={aiContext} /> : null}
      </div>
      <div className={scrollable ? 'relative min-h-0 flex-1' : 'min-h-0 flex-1'}>
        {children}
      </div>
    </div>
  );
}

function EmptyTableState({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-[10rem] items-center justify-center border-t border-[#d7ded2] bg-[#fbfdf8] px-4 text-center text-[0.72rem] font-black uppercase tracking-[0.12em] text-[#61706a]">
      No {label} Data
    </div>
  );
}

function CategoryMonthPivotTable({
  title,
  categories,
  rows,
  columnTotals,
  grandTotal,
  onCellClick,
  scrollable = false,
}: {
  title: string;
  categories: string[];
  rows: Array<{ id: string; label: string; values: Record<string, number>; total: number }>;
  columnTotals: Record<string, number>;
  grandTotal: number;
  onCellClick?: (monthKey: string, category: string) => void;
  scrollable?: boolean;
}) {
  const safeRows = compactRows(rows);
  const maxValue = Math.max(1, ...safeRows.flatMap((row) => categories.map((category) => row.values[category] || 0)));

  function getLabelRowSpan(rowIndex: number) {
    const label = safeRows[rowIndex]?.label;
    if (!label) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < safeRows.length; nextIndex += 1) {
      if (safeRows[nextIndex].label !== label) break;
      span += 1;
    }

    return span;
  }

  const stickyBand = scrollable ? 'sticky top-0 z-20' : '';
  const stickyLabels = scrollable ? 'sticky top-[2.05rem] z-20' : '';

  return (
    <TableShell
      title={title}
      scrollable={scrollable}
      aiContext={{
        section: 'Summary Report',
        chartTitle: title,
        chartType: 'category_month_pivot',
        chartData: safeRows.map((row) => ({ name: row.label, value: row.total, values: row.values })),
        featureHints: summaryReportFeatureHints(title),
      }}
    >
      {safeRows.length === 0 ? (
        <EmptyTableState label={title} />
      ) : (
      <div className={TABLE_VIEWPORT_CLASS}>
        <table className="w-full min-w-[760px] border-collapse text-[10px] sm:text-[11px]">
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyBand}`}>
              <th className={`border ${BORDER} px-3 py-2 text-right text-[10px] font-black`} colSpan={categories.length + 3}>
                Accident / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyLabels}`}>
              <th className={`border ${BORDER} px-3 py-2 text-left text-[10px] font-normal text-[#333]`}>
                Date
              </th>
              {categories.map((category) => (
                <th key={category} className={`border ${BORDER} px-3 py-2 text-center text-[10px] font-normal text-[#333]`}>
                  {category}
                </th>
              ))}
              <th className={`border ${BORDER} px-3 py-2 text-right text-[10px] font-black text-[#333]`}>
                Grand total
              </th>
              <th className={`border ${BORDER} px-3 py-2 text-center text-[10px] font-black uppercase tracking-[0.16em] text-[#111] whitespace-nowrap`}>
                VS PREV MO
              </th>
            </tr>
          </thead>
          <tbody>
            {safeRows.map((row, index) => {
              const showLabel = index === 0 || safeRows[index - 1].label !== row.label;
              const labelRowSpan = showLabel ? getLabelRowSpan(index) : 0;
              const previous = index > 0 ? safeRows[index - 1].total : 0;
              const deltaPct = index > 0 ? computeDeltaPct(row.total, previous) : null;
              const trend = deltaPct === null ? null : { current: row.total, previous, deltaPct };
              return (
              <tr key={row.id} className="hover:bg-[#eef7ef]">
                {showLabel ? (
                  <td rowSpan={labelRowSpan} className={`border ${BORDER} px-2 py-1.5 font-semibold text-[#333] whitespace-nowrap`}>{row.label}</td>
                ) : null}
                {categories.map((category) => {
                  const value = row.values[category] || 0;
                  const isClickable = onCellClick && value > 0;
                  return (
                    <td
                      key={`${row.id}-${category}`}
                      className={`border ${BORDER} px-2 py-1.5 text-center font-semibold text-[#333] ${isClickable ? 'cursor-pointer transition-[transform,box-shadow,ring-color] duration-200 hover:z-10 hover:scale-110 hover:shadow-lg hover:ring-2 hover:ring-[#007073]/30' : ''}`}
                      style={{ backgroundColor: cellShade(value, maxValue) }}
                      onClick={() => isClickable && onCellClick(row.id, category)}
                      title={`${row.label} - ${category}: ${value} records`}
                    >
                      {value > 0 ? value : '-'}
                    </td>
                  );
                })}
                <td className={`border ${BORDER} px-2 py-1.5 text-right font-black text-[#222]`}>{row.total}</td>
                <td className={`border ${BORDER} px-2 py-1.5 text-center whitespace-nowrap`}>
                  <TrendBadge trend={trend} positiveTrend="down" rowLabel="total" />
                </td>
              </tr>
            );})}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 shadow-[0_-1px_0_#8a8a8a]">
            <tr className="bg-white">
              <td className={`border ${BORDER} px-3 py-2 font-black text-[#222]`}>Grand total</td>
              {categories.map((category) => (
                <td key={category} className={`border ${BORDER} px-3 py-2 text-center font-black text-[#222]`}>
                  {columnTotals[category] || '-'}
                </td>
              ))}
              <td className={`border ${BORDER} px-3 py-2 text-right font-black text-[#222]`}>{grandTotal}</td>
              <td className={`border ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </TableShell>
  );
}

function HierarchicalMonthPivotTable({
  title,
  primaryHeader,
  secondaryHeader,
  monthColumns,
  rows,
  monthTotals,
  grandTotal,
  compact = false,
  onCellClick,
  scrollable = false,
  maxRows,
}: {
  title: string;
  primaryHeader: string;
  secondaryHeader: string;
  monthColumns: MonthColumn[];
  rows: PivotRow[];
  monthTotals: Record<string, number>;
  grandTotal: number;
  compact?: boolean;
  onCellClick?: (monthKey: string, primaryValue: string, secondaryValue: string) => void;
  scrollable?: boolean;
  maxRows?: number;
}) {
  const safeRows = compactRows(rows);
  const visibleRows = typeof maxRows === 'number' ? safeRows.slice(0, maxRows) : safeRows;
  const maxValue = Math.max(1, ...visibleRows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  function getPrimaryRowSpan(rowIndex: number) {
    const primary = visibleRows[rowIndex]?.primary;
    if (!primary) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < visibleRows.length; nextIndex += 1) {
      if (visibleRows[nextIndex].primary !== primary) break;
      span += 1;
    }

    return span;
  }

  const stickyBand = scrollable ? 'sticky top-0 z-20' : '';
  const stickyLabels = scrollable ? 'sticky top-[2.05rem] z-20' : '';

  return (
    <TableShell
      title={title}
      scrollable={scrollable}
      aiContext={{
        section: 'Summary Report',
        chartTitle: title,
        chartType: 'hierarchical_month_pivot',
          chartData: safeRows.map((row) => ({
          name: `${row.primary} / ${row.secondary || '-'}`,
          value: row.total,
          primary: row.primary,
          secondary: row.secondary,
          values: row.values,
        })),
        featureHints: summaryReportFeatureHints(title),
      }}
    >
      {visibleRows.length === 0 ? (
        <EmptyTableState label={title} />
      ) : (
      <div className={TABLE_VIEWPORT_CLASS}>
        <table className={`w-full min-w-[980px] border-collapse ${tableText}`}>
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyBand}`}>
              <th className={`border ${BORDER} px-3 py-2 text-right text-[10px] font-black`} colSpan={monthColumns.length + 4}>
                Date of Event (Month) / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyLabels}`}>
              <th className={`border ${BORDER} ${cellPadding} text-left text-[10px] font-normal text-[#333]`}>
                {primaryHeader}
              </th>
              <th className={`border ${BORDER} ${cellPadding} text-left text-[10px] font-normal text-[#333]`}>
                {secondaryHeader}
              </th>
              {monthColumns.map((month) => (
                <th key={month.key} className={`border ${BORDER} ${cellPadding} text-center text-[10px] font-normal text-[#333] whitespace-nowrap`}>
                  {month.label}
                </th>
              ))}
              <th className={`border ${BORDER} ${cellPadding} text-right text-[10px] font-black text-[#333] whitespace-nowrap`}>
                Grand total
              </th>
              <th className={`border ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.16em] text-[#111] whitespace-nowrap`}>
                VS PREV MO
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => {
              const showPrimary = index === 0 || visibleRows[index - 1].primary !== row.primary;
              const primaryRowSpan = showPrimary ? getPrimaryRowSpan(index) : 0;
              const trend = computeRowTrend(row, monthColumns);
              return (
                <tr key={row.id} className="hover:bg-[#eef7ef]">
                  {showPrimary ? (
                    <td rowSpan={primaryRowSpan} className={`border ${BORDER} bg-white ${cellPadding} align-top font-semibold text-[#333] ${compact ? 'max-w-[120px]' : ''}`}>
                      {row.primary}
                    </td>
                  ) : null}
                  <td className={`border ${BORDER} ${cellPadding} align-top text-[#333] ${compact ? 'max-w-[220px]' : ''}`}>
                    {row.secondary}
                  </td>
                  {monthColumns.map((month) => {
                    const value = row.values[month.key] || 0;
                    const isClickable = onCellClick && value > 0;
                    return (
                      <td
                        key={`${row.id}-${month.key}`}
                        className={`border ${BORDER} ${cellPadding} text-center font-semibold text-[#333] ${isClickable ? 'cursor-pointer transition-[transform,box-shadow,ring-color] duration-200 hover:z-10 hover:scale-110 hover:shadow-lg hover:ring-2 hover:ring-[#007073]/30' : ''}`}
                        style={{ backgroundColor: cellShade(value, maxValue) }}
                        onClick={() => isClickable && onCellClick(month.key, row.primary, row.secondary || '')}
                        title={`${row.primary} / ${row.secondary} - ${month.label} ${month.year}: ${value} records`}
                      >
                        {value > 0 ? value : '-'}
                      </td>
                    );
                  })}
                  <td className={`border ${BORDER} ${cellPadding} text-right font-black text-[#222] whitespace-nowrap`}>{row.total}</td>
                  <td className={`border ${BORDER} ${cellPadding} text-center whitespace-nowrap`}>
                    <TrendBadge trend={trend} positiveTrend="auto" rowLabel={row.secondary} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 shadow-[0_-1px_0_#8a8a8a]">
            <tr className="bg-white">
              <td className={`border ${BORDER} px-3 py-2 font-black text-[#222]`} colSpan={2}>
                Grand total
              </td>
              {monthColumns.map((month) => (
                <td key={month.key} className={`border ${BORDER} px-3 py-2 text-center font-black text-[#222]`}>
                  {monthTotals[month.key] || '-'}
                </td>
              ))}
              <td className={`border ${BORDER} px-3 py-2 text-right font-black text-[#222]`}>{grandTotal}</td>
              <td className={`border ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </TableShell>
  );
}
