'use client';

import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import type { Report } from '@/types';
import { SummarySectionCard } from './summary/SummarySectionCard';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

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

const CATEGORY_ORDER: string[] = [];

const PIVOT_HEADER = 'bg-[oklch(0.76_0.13_145_/_0.9)] text-[oklch(0.24_0.05_145)]';
const BORDER = 'border-[oklch(0.84_0.03_145_/_0.85)]';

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
      label: `${month.label} ${month.year}`,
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

  const monthColumns = useMemo(() => buildMonthColumns(reports), [reports]);
  const currentYearReports = useMemo(
    () => reports.filter((report) => {
      const month = extractMonthColumn(report);
      const isCurrentYear = month && month.year === 2026;
      console.log('Report:', report.id, 'Date:', report.date_of_event || report.created_at, 'Extracted month:', month, 'Is 2026:', isCurrentYear);
      return isCurrentYear;
    }),
    [reports]
  );
  const currentYearMonthColumns = useMemo(
    () => buildMonthColumns(currentYearReports),
    [currentYearReports]
  );
  console.log('All monthColumns:', monthColumns);
  console.log('Current year monthColumns:', currentYearMonthColumns);
  console.log('Total reports:', reports.length, 'Current year reports:', currentYearReports.length);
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

  const airsideReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.apron_area_category)),
    [currentYearReports]
  );

  const generalServiceReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.general_category)),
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

  return (
    <div className="space-y-6">
      {hasComparableSummaryYears && previousYearSummary && currentYearSummary && previousYear !== null && comparisonCurrentYear !== null ? (
        <SummarySectionCard
          title="Report Summary"
          subtitle=""
        >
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
        </SummarySectionCard>
      ) : selectedSummaryBranch !== 'all' || selectedSummaryAirline !== 'all' ? (
        <SummarySectionCard
          title="Report Summary"
          subtitle=""
        >
          <div className="rounded-[18px] border border-[oklch(0.88_0.03_145_/_0.9)] bg-white px-5 py-5 text-sm font-semibold text-[var(--text-secondary)]">
            Filter saat ini tidak memiliki data yang cukup untuk membandingkan dua tahun.
          </div>
        </SummarySectionCard>
      ) : null}

      <SummarySectionCard
        title="Summary Report Overview - Category Station Airlines"
        subtitle=""
      >
        <div className="space-y-5">
          <CategoryMonthPivotTable
            title="Summary Category"
            categories={categorySummary.categories}
            rows={categorySummary.rows}
            columnTotals={categorySummary.columnTotals}
            grandTotal={categorySummary.grandTotal}
            onCellClick={handleCategoryCellClick}
          />
          <HierarchicalMonthPivotTable
            title="Summary Station"
            primaryHeader="Station"
            secondaryHeader="Category"
            monthColumns={currentYearMonthColumns}
            rows={stationSummary.rows}
            monthTotals={stationSummary.monthTotals}
            grandTotal={stationSummary.grandTotal}
            scrollable
            positiveTrend="auto"
            onCellClick={(monthKey, primaryValue, secondaryValue) =>
              handleHierarchicalCellClick('summary-station', monthKey, primaryValue, secondaryValue)
            }
          />
          <HierarchicalMonthPivotTable
            title="Summary Airlines"
            primaryHeader="Airlines"
            secondaryHeader="Category"
            monthColumns={currentYearMonthColumns}
            rows={airlineSummary.rows}
            monthTotals={airlineSummary.monthTotals}
            grandTotal={airlineSummary.grandTotal}
            scrollable
            positiveTrend="auto"
            onCellClick={(monthKey, primaryValue, secondaryValue) =>
              handleHierarchicalCellClick('summary-airlines', monthKey, primaryValue, secondaryValue)
            }
          />
        </div>
      </SummarySectionCard>

      <SummarySectionCard
        title="Summary Report Case Classification and Identification of Root"
        subtitle=""
      >
        <div className="space-y-5">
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
            title="Report Identification of Root"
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
      </SummarySectionCard>

      <SummarySectionCard
        title="Summary Report Landside Area Category"
        subtitle=""
      >
        <div className="space-y-5">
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
      </SummarySectionCard>

      <SummarySectionCard
        title="Summary Report Airside Area Category"
        subtitle=""
      >
        <div className="space-y-5">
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
      </SummarySectionCard>

      <SummarySectionCard
        title="Summary Report General Service Category"
        subtitle=""
      >
        <div className="space-y-5">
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
      </SummarySectionCard>

      {/* Drilldown Drawer */}
      <DrilldownRenderer />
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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="h-11 w-[5px] rounded-full bg-[linear-gradient(180deg,oklch(0.68_0.18_160),oklch(0.58_0.19_145))]" />
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 text-[0.64rem] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5">Periode</span>
              <span>{previousYear} &amp; {currentYear}</span>
            </div>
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
              className="h-10 rounded-xl border border-[oklch(0.88_0.03_145_/_0.9)] bg-white px-3 text-sm font-semibold text-[var(--text-primary)] outline-none transition focus:border-[oklch(0.68_0.18_160)]"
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
              className="h-10 rounded-xl border border-[oklch(0.88_0.03_145_/_0.9)] bg-white px-3 text-sm font-semibold text-[var(--text-primary)] outline-none transition focus:border-[oklch(0.68_0.18_160)]"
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <YearCategorySummaryTable year={previousYear} rows={previousRows} />
        <YearCategorySummaryTable year={currentYear} rows={currentRows} />
      </div>

      <YearImprovementSummaryTable
        previousYear={previousYear}
        currentYear={currentYear}
        rows={comparisonRows}
      />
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
    <div className="overflow-hidden rounded-[22px] border border-[oklch(0.88_0.03_145_/_0.9)] bg-[linear-gradient(180deg,oklch(0.995_0.01_145),white)] shadow-[0_18px_40px_-30px_rgba(15,23,42,0.16)]">
      <div className="border-b border-[oklch(0.9_0.02_145_/_0.8)] bg-[oklch(0.985_0.01_145)] px-4 py-3 text-center">
        <h4 className="text-[1.02rem] font-black tracking-[0.16em] text-[var(--text-primary)]">{year}</h4>
      </div>
      <div className="overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[10px] sm:text-[11px]">
          <thead>
            <tr className={PIVOT_HEADER}>
              <th className="rounded-tl-[16px] border-r border-[oklch(0.84_0.03_145_/_0.4)] px-3 py-2.5 text-left text-[0.72rem] font-black uppercase tracking-[0.12em]">Month</th>
              <th className="border-r border-[oklch(0.84_0.03_145_/_0.4)] px-3 py-2.5 text-center text-[0.72rem] font-black uppercase tracking-[0.12em]">Irregularity</th>
              <th className="border-r border-[oklch(0.84_0.03_145_/_0.4)] px-3 py-2.5 text-center text-[0.72rem] font-black uppercase tracking-[0.12em]">Complaint</th>
              <th className="border-r border-[oklch(0.84_0.03_145_/_0.4)] px-3 py-2.5 text-center text-[0.72rem] font-black uppercase tracking-[0.12em]">Compliment</th>
              <th className="rounded-tr-[16px] px-3 py-2.5 text-center text-[0.72rem] font-black uppercase tracking-[0.12em]">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/45">
                <td className={`border-b ${BORDER} px-3 py-2.5 font-black uppercase tracking-[0.08em] text-[oklch(0.5_0.04_250)]`}>
                  {row.monthLabel}
                </td>
                <td className={`border-b ${BORDER} px-3 py-2.5 text-center text-[0.98rem] font-medium text-[oklch(0.38_0.04_250)]`}>
                  {row.irregularity > 0 ? row.irregularity : '-'}
                </td>
                <td className={`border-b ${BORDER} px-3 py-2.5 text-center text-[0.98rem] font-medium text-[oklch(0.38_0.04_250)]`}>
                  {row.complaint > 0 ? row.complaint : '-'}
                </td>
                <td className={`border-b ${BORDER} px-3 py-2.5 text-center text-[0.98rem] font-black text-[oklch(0.66_0.19_245)]`}>
                  {row.compliment > 0 ? row.compliment : '-'}
                </td>
                <td className={`border-b ${BORDER} px-3 py-2.5 text-center text-[1rem] font-black text-[var(--text-primary)]`}>
                  {row.total > 0 ? row.total : '-'}
                </td>
              </tr>
            ))}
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
    <div className="overflow-hidden rounded-[22px] border border-[oklch(0.88_0.03_145_/_0.9)] bg-[linear-gradient(180deg,oklch(0.995_0.01_145),white)] shadow-[0_18px_40px_-30px_rgba(15,23,42,0.16)]">
      <table className="min-w-full border-separate border-spacing-0 text-[10px] sm:text-[11px]">
        <thead>
          <tr className={PIVOT_HEADER}>
            <th className="px-5 py-3 text-left text-[0.72rem] font-black uppercase tracking-[0.12em]">Category</th>
            <th className="px-3 py-3 text-right text-[0.72rem] font-black uppercase tracking-[0.12em]">{previousYear}</th>
            <th className="px-3 py-3 text-right text-[0.72rem] font-black uppercase tracking-[0.12em]">{currentYear}</th>
            <th className="px-5 py-3 text-right text-[0.72rem] font-black uppercase tracking-[0.12em]">Improvement</th>
          </tr>
          <tr className="bg-[oklch(0.985_0.01_145)]">
            <th className="border-b border-[oklch(0.9_0.02_145_/_0.8)] px-5 py-1.5 text-left text-[0.62rem] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]" colSpan={4}>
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
              tone = 'text-white/70';
              icon = '→';
              bgClass = 'bg-slate-100';
            } else if (row.direction === 'no-baseline') {
              tone = 'text-white/70';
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
                className={`${rowBackground} hover:bg-[var(--surface-2)]/45`}
              >
                <td className="border-b border-[oklch(0.9_0.02_145_/_0.8)] px-5 py-4 text-[0.98rem] font-black text-[var(--text-primary)]">
                  {row.label}
                </td>
                <td className="border-b border-[oklch(0.9_0.02_145_/_0.8)] px-3 py-4 text-right text-[0.98rem] font-black text-[var(--text-secondary)]">
                  {row.previous}
                </td>
                <td className="border-b border-[oklch(0.9_0.02_145_/_0.8)] px-3 py-4 text-right text-[0.98rem] font-black text-[var(--text-primary)]">
                  {row.current}
                </td>
                <td className="border-b border-[oklch(0.9_0.02_145_/_0.8)] px-5 py-4 text-right">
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
  );
}

type TrendDirection = 'down' | 'up' | 'auto';

function computeRowTrend(
  row: { values: Record<string, number> },
  monthColumns: MonthColumn[]
): { current: number; previous: number; deltaPct: number; prevMonthLabel: string } | null {
  if (monthColumns.length < 2) return null;

  const lastMonth = monthColumns[monthColumns.length - 1];
  const prevMonth = monthColumns[monthColumns.length - 2];

  const current = row.values[lastMonth.key] || 0;
  const previous = row.values[prevMonth.key] || 0;

  if (current === 0 && previous === 0) return null;

  const deltaPct = previous === 0 ? (current > 0 ? 100 : 0) : Math.round((Math.abs(current - previous) / previous) * 100);

  return {
    current,
    previous,
    deltaPct,
    prevMonthLabel: `${prevMonth.label} ${prevMonth.year}`,
  };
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
  trend: { current: number; previous: number; deltaPct: number; prevMonthLabel: string } | null;
  positiveTrend: TrendDirection;
  rowLabel?: string;
}) {
  if (!trend) return <span className="text-[8px] text-[var(--text-muted)]">-</span>;

  const { current, previous, deltaPct, prevMonthLabel } = trend;
  const isDown = current < previous;
  const isUp = current > previous;
  const isFlat = current === previous;

  if (isFlat) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[8px] font-bold text-[var(--text-muted)]"
        title={`vs ${prevMonthLabel}: no change (${current} = ${previous})`}
      >
        → 0%
      </span>
    );
  }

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

  const color = isGood
    ? 'text-[oklch(0.55_0.15_145)]'
    : 'text-[oklch(0.58_0.2_25)]';

  const arrow = isDown ? '↓' : '↑';
  const directionWord = isDown ? 'turun' : 'naik';

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[8px] font-black ${color}`}
      title={`vs ${prevMonthLabel}: ${directionWord} dari ${previous} → ${current} (${deltaPct}%)`}
    >
      {arrow}{deltaPct}%
    </span>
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
  positiveTrend = 'down',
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
  positiveTrend?: TrendDirection;
}) {
  const maxValue = Math.max(1, ...rows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  function getPrimaryRowSpan(rowIndex: number) {
    const primary = rows[rowIndex]?.primary;
    if (!primary) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < rows.length; nextIndex += 1) {
      if (rows[nextIndex].primary !== primary) break;
      span += 1;
    }

    return span;
  }

  const stickyHeader = scrollable ? 'sticky top-0 z-10' : '';

  return (
    <TableShell title={title} scrollable={scrollable}>
      <div className="overflow-auto" style={scrollable ? { maxHeight: 'calc(11 * 2.25rem)' } : undefined}>
        <table className={`min-w-full border-separate border-spacing-0 ${tableText}`}>
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyHeader}`}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={monthColumns.length + 3}>
                Date of Event (Month) / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyHeader}`}>
              <th className={`border-b ${BORDER} ${cellPadding} text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                {primaryHeader}
              </th>
              {monthColumns.map((month) => (
                <th key={month.key} className={`border-b ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`}>
                  {month.label} {month.year}
                </th>
              ))}
              <th className={`border-b ${BORDER} ${cellPadding} text-right text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`}>
                Grand total
              </th>
              <th className={`border-b ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`} title="Perbandingan bulan terakhir vs bulan sebelumnya">
                vs Prev Mo
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const showPrimary = index === 0 || rows[index - 1].primary !== row.primary;
              const primaryRowSpan = showPrimary ? getPrimaryRowSpan(index) : 0;
              const trend = computeRowTrend(row, monthColumns);
              return (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/50">
                {showPrimary ? (
                  <td rowSpan={primaryRowSpan} className={`border-b ${BORDER} ${cellPadding} align-top font-semibold text-[var(--text-primary)] ${compact ? 'max-w-[220px]' : ''}`}>
                    {row.primary}
                  </td>
                ) : null}
                {monthColumns.map((month) => {
                  const value = row.values[month.key] || 0;
                  const isClickable = onCellClick && value > 0;
                  return (
                    <td
                      key={`${row.id}-${month.key}`}
                      className={`border-b ${BORDER} ${cellPadding} text-center font-semibold text-[var(--text-primary)] ${isClickable ? 'cursor-pointer hover:scale-110 hover:shadow-lg hover:z-10 hover:ring-2 hover:ring-[var(--brand-primary)]/30 transition-all duration-200' : ''}`}
                      style={{ backgroundColor: cellShade(value, maxValue) }}
                      onClick={() => isClickable && onCellClick(month.key, row.primary)}
                      title={`${row.primary} - ${month.label} ${month.year}: ${value} records`}
                    >
                      {value > 0 ? value : '-'}
                    </td>
                  );
                })}
                <td className={`border-b ${BORDER} ${cellPadding} text-right font-black text-[var(--text-primary)] whitespace-nowrap`}>{row.total}</td>
                <td className={`border-b ${BORDER} ${cellPadding} text-center whitespace-nowrap`}>
                  <TrendBadge trend={trend} positiveTrend={positiveTrend} rowLabel={row.primary} />
                </td>
              </tr>
            );})}
          </tbody>
          <tfoot>
            <tr className="bg-white">
              <td className={`border-t ${BORDER} px-3 py-2 font-black text-[var(--text-primary)]`}>
                Grand total
              </td>
              {monthColumns.map((month) => (
                <td key={month.key} className={`border-t ${BORDER} px-3 py-2 text-center font-black text-[var(--text-primary)]`}>
                  {monthTotals[month.key] || '-'}
                </td>
              ))}
              <td className={`border-t ${BORDER} px-3 py-2 text-right font-black text-[var(--text-primary)]`}>{grandTotal}</td>
              <td className={`border-t ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <TrendLegend positiveTrend={positiveTrend} />
    </TableShell>
  );
}

function TableShell({
  title,
  children,
  scrollable,
}: {
  title: string;
  children: ReactNode;
  scrollable?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-[18px] border border-[oklch(0.88_0.02_145_/_0.85)] bg-white/75 shadow-[0_18px_42px_-28px_rgba(15,23,42,0.28)]">
      <div className="border-b border-[oklch(0.9_0.02_145_/_0.8)] bg-white px-4 py-3">
        <h3 className="text-sm font-black text-[var(--text-primary)]">{title}</h3>
      </div>
      <div className={scrollable ? 'relative' : ''}>
        {children}
      </div>
    </div>
  );
}

function TrendLegend({ positiveTrend }: { positiveTrend: TrendDirection }) {
  const legendText = positiveTrend === 'up'
    ? '↑ naik = baik (hijau) · ↓ turun = buruk (merah)'
    : positiveTrend === 'down'
      ? '↓ turun = baik (hijau) · ↑ naik = buruk (merah)'
      : '↓ turun Irregularity/Complaint = baik (hijau) · ↑ naik Compliment = baik (hijau)';

  return (
    <div className="border-t border-[oklch(0.9_0.02_145_/_0.6)] bg-[oklch(0.985_0.005_145_/_0.6)] px-4 py-2">
      <p className="text-[8px] font-bold uppercase tracking-[0.15em] text-[var(--text-muted)]">
        Trend: vs bulan sebelumnya — {legendText}
      </p>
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
  const maxValue = Math.max(1, ...rows.flatMap((row) => categories.map((category) => row.values[category] || 0)));

  function getLabelRowSpan(rowIndex: number) {
    const label = rows[rowIndex]?.label;
    if (!label) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < rows.length; nextIndex += 1) {
      if (rows[nextIndex].label !== label) break;
      span += 1;
    }

    return span;
  }

  const stickyHeader = scrollable ? 'sticky top-0 z-10' : '';

  return (
    <TableShell title={title} scrollable={scrollable}>
      <div className="overflow-auto" style={scrollable ? { maxHeight: 'calc(11 * 2.25rem)' } : undefined}>
        <table className="min-w-full border-separate border-spacing-0 text-[10px] sm:text-[11px]">
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyHeader}`}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={categories.length + 3}>
                Accident / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyHeader}`}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                Date
              </th>
              {categories.map((category) => (
                <th key={category} className={`border-b ${BORDER} px-3 py-2 text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                  {category}
                </th>
              ))}
              <th className={`border-b ${BORDER} px-3 py-2 text-right text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                Grand total
              </th>
              <th className={`border-b ${BORDER} px-3 py-2 text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`} title="Perbandingan total bulan ini vs bulan sebelumnya">
                vs Prev Mo
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const showLabel = index === 0 || rows[index - 1].label !== row.label;
              const labelRowSpan = showLabel ? getLabelRowSpan(index) : 0;
              const prevRow = index > 0 ? rows[index - 1] : null;
              const trendData = prevRow ? { current: row.total, previous: prevRow.total, deltaPct: prevRow.total === 0 ? (row.total > 0 ? 100 : 0) : Math.round((Math.abs(row.total - prevRow.total) / prevRow.total) * 100), prevMonthLabel: prevRow.label } : null;
              return (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/50">
                {showLabel ? (
                  <td rowSpan={labelRowSpan} className={`border-b ${BORDER} px-2 py-1.5 font-semibold text-[var(--text-primary)] whitespace-nowrap`}>{row.label}</td>
                ) : null}
                {categories.map((category) => {
                  const value = row.values[category] || 0;
                  const isClickable = onCellClick && value > 0;
                  return (
                    <td
                      key={`${row.id}-${category}`}
                      className={`border-b ${BORDER} px-2 py-1.5 text-center font-semibold text-[var(--text-primary)] ${isClickable ? 'cursor-pointer hover:scale-110 hover:shadow-lg hover:z-10 hover:ring-2 hover:ring-[var(--brand-primary)]/30 transition-all duration-200' : ''}`}
                      style={{ backgroundColor: cellShade(value, maxValue) }}
                      onClick={() => isClickable && onCellClick(row.id, category)}
                      title={`${row.label} - ${category}: ${value} records`}
                    >
                      {value > 0 ? value : '-'}
                    </td>
                  );
                })}
                <td className={`border-b ${BORDER} px-2 py-1.5 text-right font-black text-[var(--text-primary)]`}>{row.total}</td>
                <td className={`border-b ${BORDER} px-2 py-1.5 text-center whitespace-nowrap`}>
                  <TrendBadge trend={trendData} positiveTrend="down" rowLabel="total" />
                </td>
              </tr>
            );})}
          </tbody>
          <tfoot>
            <tr className="bg-white">
              <td className={`border-t ${BORDER} px-3 py-2 font-black text-[var(--text-primary)]`}>Grand total</td>
              {categories.map((category) => (
                <td key={category} className={`border-t ${BORDER} px-3 py-2 text-center font-black text-[var(--text-primary)]`}>
                  {columnTotals[category] || '-'}
                </td>
              ))}
              <td className={`border-t ${BORDER} px-3 py-2 text-right font-black text-[var(--text-primary)]`}>{grandTotal}</td>
              <td className={`border-t ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <TrendLegend positiveTrend="down" />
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
  positiveTrend = 'down',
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
  positiveTrend?: TrendDirection;
}) {
  const maxValue = Math.max(1, ...rows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  function getPrimaryRowSpan(rowIndex: number) {
    const primary = rows[rowIndex]?.primary;
    if (!primary) return 1;

    let span = 1;
    for (let nextIndex = rowIndex + 1; nextIndex < rows.length; nextIndex += 1) {
      if (rows[nextIndex].primary !== primary) break;
      span += 1;
    }

    return span;
  }

  const stickyHeader = scrollable ? 'sticky top-0 z-10' : '';

  return (
    <TableShell title={title} scrollable={scrollable}>
      <div className="overflow-auto" style={scrollable ? { maxHeight: 'calc(11 * 2.25rem)' } : undefined}>
        <table className={`min-w-full border-separate border-spacing-0 ${tableText}`}>
          <thead>
            <tr className={`${PIVOT_HEADER} ${stickyHeader}`}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={monthColumns.length + 4}>
                Date of Event (Month) / Record Count
              </th>
            </tr>
            <tr className={`bg-white ${stickyHeader}`}>
              <th className={`border-b border-r ${BORDER} ${cellPadding} text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                {primaryHeader}
              </th>
              <th className={`border-b border-r ${BORDER} ${cellPadding} text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]`}>
                {secondaryHeader}
              </th>
              {monthColumns.map((month) => (
                <th key={month.key} className={`border-b ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`}>
                  {month.label} {month.year}
                </th>
              ))}
              <th className={`border-b ${BORDER} ${cellPadding} text-right text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`}>
                Grand total
              </th>
              <th className={`border-b ${BORDER} ${cellPadding} text-center text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap`} title="Perbandingan bulan terakhir vs bulan sebelumnya">
                vs Prev Mo
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const showPrimary = index === 0 || rows[index - 1].primary !== row.primary;
              const primaryRowSpan = showPrimary ? getPrimaryRowSpan(index) : 0;
              const trend = computeRowTrend(row, monthColumns);
              return (
                <tr key={row.id} className="hover:bg-[var(--surface-2)]/50">
                  {showPrimary ? (
                    <td rowSpan={primaryRowSpan} className={`border-b border-r ${BORDER} bg-white ${cellPadding} align-top font-semibold text-[var(--text-primary)] ${compact ? 'max-w-[120px]' : ''}`}>
                      {row.primary}
                    </td>
                  ) : null}
                  <td className={`border-b border-r ${BORDER} ${cellPadding} align-top text-[var(--text-primary)] ${compact ? 'max-w-[220px]' : ''}`}>
                    {row.secondary}
                  </td>
                  {monthColumns.map((month) => {
                    const value = row.values[month.key] || 0;
                    const isClickable = onCellClick && value > 0;
                    return (
                      <td
                        key={`${row.id}-${month.key}`}
                        className={`border-b ${BORDER} ${cellPadding} text-center font-semibold text-[var(--text-primary)] ${isClickable ? 'cursor-pointer hover:scale-110 hover:shadow-lg hover:z-10 hover:ring-2 hover:ring-[var(--brand-primary)]/30 transition-all duration-200' : ''}`}
                        style={{ backgroundColor: cellShade(value, maxValue) }}
                        onClick={() => isClickable && onCellClick(month.key, row.primary, row.secondary || '')}
                        title={`${row.primary} / ${row.secondary} - ${month.label} ${month.year}: ${value} records`}
                      >
                        {value > 0 ? value : '-'}
                      </td>
                    );
                  })}
                  <td className={`border-b ${BORDER} ${cellPadding} text-right font-black text-[var(--text-primary)] whitespace-nowrap`}>{row.total}</td>
                  <td className={`border-b ${BORDER} ${cellPadding} text-center whitespace-nowrap`}>
                    <TrendBadge trend={trend} positiveTrend={positiveTrend} rowLabel={row.secondary} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-white">
              <td className={`border-t ${BORDER} px-3 py-2 font-black text-[var(--text-primary)]`} colSpan={2}>
                Grand total
              </td>
              {monthColumns.map((month) => (
                <td key={month.key} className={`border-t ${BORDER} px-3 py-2 text-center font-black text-[var(--text-primary)]`}>
                  {monthTotals[month.key] || '-'}
                </td>
              ))}
              <td className={`border-t ${BORDER} px-3 py-2 text-right font-black text-[var(--text-primary)]`}>{grandTotal}</td>
              <td className={`border-t ${BORDER} px-3 py-2`}></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <TrendLegend positiveTrend={positiveTrend} />
    </TableShell>
  );
}
