'use client';

import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import type { Report } from '@/types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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

const CATEGORY_ORDER = [
  'Accident / Incident',
  'Complaint',
  'Compliment',
  'Irregularity',
];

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
  const accident = normalizeText(report.accident_incident, '');
  const accidentLower = accident.toLowerCase();
  if (accidentLower.includes('accident') || accidentLower.includes('incident')) {
    return 'Accident / Incident';
  }

  const category = normalizeText(report.category || report.main_category, '');
  const lower = category.toLowerCase();
  if (lower.includes('compliment')) return 'Compliment';
  if (lower.includes('complaint') || lower.includes('complain')) return 'Complaint';
  if (lower.includes('irregular')) return 'Irregularity';
  return category || 'Uncategorized';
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
    { id: 'irregularity', label: 'Irregularity', isPositiveGood: false },
    { id: 'complaint', label: 'Complaint', isPositiveGood: false },
    { id: 'compliment', label: 'Compliment', isPositiveGood: true },
    { id: 'total', label: 'Total', isPositiveGood: false },
  ] as const;

  return metrics.map((metric) => {
    const previous = previousYearTotals[metric.id];
    const current = currentYearTotals[metric.id];
    const deltaPct = previous === 0 ? 0 : (Math.abs(current - previous) / previous) * 100;

    let direction: YearComparisonRow['direction'] = 'flat';
    if (previous === 0) direction = 'no-baseline';
    else if (current === previous) direction = 'flat';
    else {
      const increased = current > previous;
      direction = increased === metric.isPositiveGood ? 'improvement' : 'decline';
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
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.case_classification)),
    [currentYearReports]
  );

  const rootCauseReports = useMemo(
    () => currentYearReports.filter((report) => hasMeaningfulValue(report.identification_of_root)),
    [currentYearReports]
  );

  const caseClassificationSummary = useMemo(
    () =>
      buildHierarchicalRows(
        caseClassificationReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
        (report) => normalizeText(report.case_classification)
      ),
    [caseClassificationReports, currentYearMonthColumns]
  );

  const rootCauseSummary = useMemo(
    () =>
      buildHierarchicalRows(
        rootCauseReports,
        currentYearMonthColumns,
        (report) => normalizeText(report.airlines || report.airline, 'Non Airline Case'),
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
  const handleSingleDimensionCellClick = (monthKey: string, primaryValue: string) => {
    // This handler will be used for different single dimension tables
    // We need to determine which table type based on context
    // For now, let's create a generic handler
    const filteredReports = currentYearReports.filter((report) => {
      const month = extractMonthColumn(report);
      return month && month.key === monthKey;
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
  const handleHierarchicalCellClick = (monthKey: string, primaryValue: string, secondaryValue: string) => {
    const filteredReports = currentYearReports.filter((report) => {
      const month = extractMonthColumn(report);
      const monthMatch = month && month.key === monthKey;

      // Match based on the context - this will need to be determined by which table
      // For now, let's just filter by month and let the table-specific logic handle the rest
      return monthMatch;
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
            monthColumns={currentYearMonthColumns}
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
            onCellClick={handleHierarchicalCellClick}
          />
          <HierarchicalMonthPivotTable
            title="Summary Airlines"
            primaryHeader="Airlines"
            secondaryHeader="Category"
            monthColumns={currentYearMonthColumns}
            rows={airlineSummary.rows}
            monthTotals={airlineSummary.monthTotals}
            grandTotal={airlineSummary.grandTotal}
            onCellClick={handleHierarchicalCellClick}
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
            onCellClick={handleSingleDimensionCellClick}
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
            onCellClick={handleHierarchicalCellClick}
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
            onCellClick={handleSingleDimensionCellClick}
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
            onCellClick={handleHierarchicalCellClick}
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
            onCellClick={handleSingleDimensionCellClick}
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
            onCellClick={handleHierarchicalCellClick}
          />
        </div>
      </SummarySectionCard>

      <SummarySectionCard
        title="Summary Report Case Classification and Identification of Root"
        subtitle=""
      >
        <div className="space-y-5">
          <HierarchicalMonthPivotTable
            title="Report Case Classification"
            primaryHeader="Airlines"
            secondaryHeader="Case Classification"
            monthColumns={currentYearMonthColumns}
            rows={caseClassificationSummary.rows}
            monthTotals={caseClassificationSummary.monthTotals}
            grandTotal={caseClassificationSummary.grandTotal}
            compact
            onCellClick={handleHierarchicalCellClick}
          />
          <HierarchicalMonthPivotTable
            title="Report Identification of Root"
            primaryHeader="Airlines"
            secondaryHeader="Identification of Root"
            monthColumns={currentYearMonthColumns}
            rows={rootCauseSummary.rows}
            monthTotals={rootCauseSummary.monthTotals}
            grandTotal={rootCauseSummary.grandTotal}
            compact
            onCellClick={handleHierarchicalCellClick}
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
            const tone =
              row.direction === 'improvement'
                ? 'text-[oklch(0.76_0.18_160)]'
                : row.direction === 'decline'
                  ? 'text-[oklch(0.72_0.24_20)]'
                  : 'text-white/70';
            const icon =
              row.direction === 'improvement'
                ? '↗'
                : row.direction === 'decline'
                  ? '↘'
                  : '→';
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
                  <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[0.82rem] font-black ${tone} ${
                    row.direction === 'improvement'
                      ? 'bg-emerald-50'
                      : row.direction === 'decline'
                        ? 'bg-rose-50'
                        : 'bg-slate-100'
                  }`}>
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

function SingleDimensionMonthPivotTable({
  title,
  primaryHeader,
  monthColumns,
  rows,
  monthTotals,
  grandTotal,
  compact = false,
  onCellClick,
}: {
  title: string;
  primaryHeader: string;
  monthColumns: MonthColumn[];
  rows: PivotRow[];
  monthTotals: Record<string, number>;
  grandTotal: number;
  compact?: boolean;
  onCellClick?: (monthKey: string, primaryValue: string) => void;
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const maxValue = Math.max(1, ...rows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const startIndex = rows.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endIndex = Math.min(rows.length, safePage * PAGE_SIZE + pagedRows.length);
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  return (
    <TableShell title={title}>
      <div className="overflow-auto">
        <table className={`min-w-full border-separate border-spacing-0 ${tableText}`}>
          <thead>
            <tr className={PIVOT_HEADER}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={monthColumns.length + 2}>
                Date of Event (Month) / Record Count
              </th>
            </tr>
            <tr className="bg-white">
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
            </tr>
          </thead>
          <tbody>
            {pagedRows.map((row) => (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/50">
                <td className={`border-b ${BORDER} ${cellPadding} align-top font-semibold text-[var(--text-primary)] ${compact ? 'max-w-[220px]' : ''}`}>
                  {row.primary}
                </td>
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
              </tr>
            ))}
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
            </tr>
          </tfoot>
        </table>
      </div>
      {rows.length > PAGE_SIZE && (
        <div className={`flex items-center justify-between border-t ${BORDER} bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]`}>
          <span>{startIndex}-{endIndex} of {rows.length}</span>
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
      )}
    </TableShell>
  );
}

function TableShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[18px] border border-[oklch(0.88_0.02_145_/_0.85)] bg-white/75 shadow-[0_18px_42px_-28px_rgba(15,23,42,0.28)]">
      <div className="border-b border-[oklch(0.9_0.02_145_/_0.8)] bg-white px-4 py-3">
        <h3 className="text-sm font-black text-[var(--text-primary)]">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function CategoryMonthPivotTable({
  title,
  categories,
  rows,
  columnTotals,
  grandTotal,
  monthColumns,
  onCellClick,
}: {
  title: string;
  categories: string[];
  rows: Array<{ id: string; label: string; values: Record<string, number>; total: number }>;
  columnTotals: Record<string, number>;
  grandTotal: number;
  monthColumns: MonthColumn[];
  onCellClick?: (monthKey: string, category: string) => void;
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const maxValue = Math.max(1, ...rows.flatMap((row) => categories.map((category) => row.values[category] || 0)));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const startIndex = rows.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endIndex = Math.min(rows.length, safePage * PAGE_SIZE + pagedRows.length);

  return (
    <TableShell title={title}>
      <div className="overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 text-[10px] sm:text-[11px]">
          <thead>
            <tr className={PIVOT_HEADER}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={categories.length + 2}>
                Accident / Record Count
              </th>
            </tr>
            <tr className="bg-white">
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
            </tr>
          </thead>
          <tbody>
            {pagedRows.map((row) => (
              <tr key={row.id} className="hover:bg-[var(--surface-2)]/50">
                <td className={`border-b ${BORDER} px-2 py-1.5 font-semibold text-[var(--text-primary)] whitespace-nowrap`}>{row.label}</td>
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
              </tr>
            ))}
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
            </tr>
          </tfoot>
        </table>
      </div>
      {rows.length > PAGE_SIZE && (
        <div className={`flex items-center justify-between border-t ${BORDER} bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]`}>
          <span>{startIndex}-{endIndex} of {rows.length}</span>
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
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const maxValue = Math.max(1, ...rows.flatMap((row) => monthColumns.map((month) => row.values[month.key] || 0)));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const startIndex = rows.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endIndex = Math.min(rows.length, safePage * PAGE_SIZE + pagedRows.length);
  const cellPadding = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  const tableText = compact ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]';

  function getPrimaryRowSpan(rowIndex: number) {
    const globalIndex = safePage * PAGE_SIZE + rowIndex;
    const primary = rows[globalIndex]?.primary;
    if (!primary) return 1;

    let span = 1;
    for (let nextIndex = globalIndex + 1; nextIndex < rows.length; nextIndex += 1) {
      if (rows[nextIndex].primary !== primary) break;
      span += 1;
    }

    return span;
  }


  return (
    <TableShell title={title}>
      <div className="overflow-auto">
        <table className={`min-w-full border-separate border-spacing-0 ${tableText}`}>
          <thead>
            <tr className={PIVOT_HEADER}>
              <th className={`border-b ${BORDER} px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em]`} colSpan={monthColumns.length + 3}>
                Date of Event (Month) / Record Count
              </th>
            </tr>
            <tr className="bg-white">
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
            </tr>
          </thead>
          <tbody>
            {pagedRows.map((row, index) => {
              const showPrimary = index === 0 || pagedRows[index - 1].primary !== row.primary;
              const primaryRowSpan = showPrimary ? getPrimaryRowSpan(index) : 0;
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
            </tr>
          </tfoot>
        </table>
      </div>
      {rows.length > PAGE_SIZE && (
        <div className={`flex items-center justify-between border-t ${BORDER} bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]`}>
          <span>{startIndex}-{endIndex} of {rows.length}</span>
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
      )}
    </TableShell>
  );
}
