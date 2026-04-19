'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Report } from '@/types';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LabelList,
  PieChart, Pie, Cell,
} from 'recharts';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  QrCode,
} from 'lucide-react';
import { SummarySectionCard } from './summary/SummarySectionCard';
import {
  ChartCard,
  HeatmapTableCard,
  CustomTooltip,
  WrappedYAxisTick,
  ResponsiveContainer,
  renderPieLabel,
  PIE_LABEL_LINE_PROPS,
} from './shared/chart-ui';
import { useExternalLinks } from '@/lib/hooks/useExternalLinks';
import { getLinkUrl } from '@/lib/external-links';
import { useDrilldown } from '@/components/chart-detail/useDrilldown';

interface ServiceQualityImprovementTabProps {
  reports: Report[];
}

/* ─── oklch colour tokens (identical to Summary Report) ─── */

const CATEGORY_FILLS = {
  accident: 'oklch(0.55 0.18 25)',
  complaint: 'oklch(0.62 0.2 25)',
  irregularity: 'oklch(0.68 0.17 165)',
  compliment: 'oklch(0.68 0.16 205)',
};

const AREA_FILLS = {
  terminal: 'oklch(0.65 0.18 160)',
  apron: 'oklch(0.62 0.2 25)',
  general: 'oklch(0.68 0.16 205)',
};

function normalizeText(value: unknown) {
  return String(value || '').trim();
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

function monthBucketKey(value: unknown) {
  const raw = normalizeText(value);
  if (!raw) return '';

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';

  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthAxisLabel(value: unknown) {
  const raw = normalizeText(value);
  if (!raw) return '';

  const [year, month] = raw.split('-').map(Number);
  if (!year || !month) return raw;

  const parsed = new Date(year, month - 1, 1);
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });
}

type ReportLike = Report & {
  original_id?: string;
  report?: string;
};

type AreaDetailRow = {
  id: string;
  caseClassification: string;
  areaCategory: string;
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

type ChartSelection = {
  name?: string;
  rawName?: string;
  payload?: {
    name?: string;
    rawName?: string;
  };
};

function getDistinctReportKey(report: Report) {
  const reportLike = report as ReportLike;
  const originalId = normalizeText(reportLike.original_id);
  if (originalId) return originalId;
  if (report.id) return report.id;

  return [
    normalizeText(report.date_of_event || report.created_at),
    normalizeText(report.branch || report.stations?.code),
    normalizeText(report.flight_number),
    normalizeText(reportLike.report || report.description || report.title),
  ].join('|');
}

function getEvidenceLinks(report: Report) {
  const links = [
    ...((report.evidence_urls || []).filter(Boolean)),
    ...(report.evidence_url ? [report.evidence_url] : []),
  ].map((value) => normalizeText(value)).filter(Boolean);

  return Array.from(new Set(links));
}

function buildDistinctCountRows(
  sourceReports: Report[],
  getDimension: (report: Report) => string,
  options?: {
    sortBy?: 'dimension' | 'value';
    formatDimension?: (value: string) => string;
  }
) {
  const grouped = new Map<string, Set<string>>();

  sourceReports.forEach((report) => {
    const dimension = normalizeText(getDimension(report));
    if (!dimension) return;

    if (!grouped.has(dimension)) grouped.set(dimension, new Set<string>());
    grouped.get(dimension)!.add(getDistinctReportKey(report));
  });

  const rows = Array.from(grouped.entries()).map(([rawName, distinctKeys]) => ({
    rawName,
    name: options?.formatDimension ? options.formatDimension(rawName) : rawName,
    value: distinctKeys.size,
  }));

  if (options?.sortBy === 'dimension') {
    return rows.sort((a, b) => a.rawName.localeCompare(b.rawName));
  }

  return rows.sort((a, b) => b.value - a.value || a.rawName.localeCompare(b.rawName));
}

function buildTotalCountRows(
  sourceReports: Report[],
  getDimension: (report: Report) => string
) {
  const grouped = new Map<string, number>();

  sourceReports.forEach((report) => {
    const dimension = normalizeText(getDimension(report));
    if (!dimension) return;
    grouped.set(dimension, (grouped.get(dimension) || 0) + 1);
  });

  return Array.from(grouped.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}


/* ─── Main Component ─── */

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

  const reportByStaffSourceReports = liveSheetReports ?? reports;

  // 1. KPIs
  const kpis = useMemo(() => {
    const sourceReports = reportByStaffSourceReports;
    const branches = new Set(
      sourceReports
        .map((report) => normalizeText(report.stations?.code || report.branch || report.reporting_branch))
        .filter(Boolean)
    );
    const airlines = new Set(
      sourceReports
        .map((report) => normalizeText(report.airlines || report.airline))
        .filter(Boolean)
    );
    const complaints = sourceReports.filter((report) => normalizeLower(report.category || report.main_category) === 'complaint').length;
    const compliments = sourceReports.filter((report) => normalizeLower(report.category || report.main_category) === 'compliment').length;
    const open = sourceReports.filter((report) => normalizeLower(report.status) === 'open').length;
    const closed = sourceReports.filter((report) => normalizeLower(report.status) === 'closed').length;
    const accidentIncident = sourceReports.filter(
      (report) => normalizeLower(report.accident_incident) === 'accident / incident'
    ).length;
    const resolutionRate = sourceReports.length > 0 ? (closed / sourceReports.length) * 100 : 0;

    return {
      total: sourceReports.length,
      branches: branches.size,
      airlines: airlines.size,
      complaints,
      compliments,
      open,
      closed,
      accidentIncident,
      resolutionRate,
    };
  }, [reportByStaffSourceReports]);

  const reportByStaffDateData = useMemo(() => {
    return buildDistinctCountRows(
      reportByStaffSourceReports,
      (report) => monthBucketKey(report.date_of_event),
      { sortBy: 'dimension', formatDimension: formatMonthAxisLabel }
    )
      .sort((a, b) => b.rawName.localeCompare(a.rawName))
      .map((row) => ({
        ...row,
        val: row.value,
      }));
  }, [reportByStaffSourceReports]);

  const reportByStaffRemarksData = useMemo(() => {
    const filtered = reportByStaffSourceReports.filter((report) => {
      const category = normalizeLower(report.category || report.main_category);
      const serviceType = normalizeLower(report.service_business_type);

      if (category.includes('compliment')) return false;
      if (serviceType === 'joumpa service') return false;
      if (serviceType === 'gse service performance') return false;
      return true;
    });

    return buildDistinctCountRows(filtered, (report) => normalizeText(report.remarks_case)).map((row) => ({
      ...row,
      val: row.value,
    }));
  }, [reportByStaffSourceReports]);

  const reportByStaffCaseCategoryData = useMemo(() => {
    const filtered = reportByStaffSourceReports.filter((report) => normalizeText(report.accident_incident));

    return buildDistinctCountRows(filtered, (report) => normalizeText(report.accident_incident)).map((row) => {
      const normalized = normalizeLower(row.rawName);

      let fill = CATEGORY_FILLS.irregularity;
      if (normalized.includes('accident') || normalized.includes('incident')) fill = CATEGORY_FILLS.accident;
      else if (normalized.includes('complaint') || normalized.includes('complain')) fill = CATEGORY_FILLS.complaint;
      else if (normalized.includes('compliment')) fill = CATEGORY_FILLS.compliment;

      return {
        name: row.rawName,
        value: row.value,
        fill,
      };
    });
  }, [reportByStaffSourceReports]);

  const reportByStaffAreaData = useMemo(() => {
    const filtered = reportByStaffSourceReports.filter((report) => normalizeText(report.accident_incident));

    return buildDistinctCountRows(filtered, (report) => normalizeText(report.area)).map((row) => {
      const normalized = normalizeLower(row.rawName);

      let fill = AREA_FILLS.general;
      if (normalized.includes('terminal') || normalized.includes('landside')) fill = AREA_FILLS.terminal;
      else if (normalized.includes('apron') || normalized.includes('airside')) fill = AREA_FILLS.apron;

      return {
        name: row.rawName,
        value: row.value,
        fill,
      };
    });
  }, [reportByStaffSourceReports]);

  const identifiedCauseCaseRows = useMemo(() => {
    const filtered = reportByStaffSourceReports.filter((report) => {
      const serviceType = normalizeLower(report.service_business_type);
      return serviceType !== 'joumpa service' && serviceType !== 'gse service performance';
    });

    return buildTotalCountRows(filtered, (report) => normalizeText(report.case_classification));
  }, [reportByStaffSourceReports]);

  const identifiedRootRows = useMemo(() => {
    const filtered = reportByStaffSourceReports.filter((report) => {
      const serviceType = normalizeLower(report.service_business_type);
      const category = normalizeLower(report.category || report.main_category);

      if (serviceType === 'joumpa service') return false;
      if (category.includes('compliment')) return false;
      return true;
    });

    return buildTotalCountRows(filtered, (report) => normalizeText(report.identification_of_root));
  }, [reportByStaffSourceReports]);

  const areaDetailSections = useMemo(() => {
    const includeAreaReport = (report: Report) => {
      const serviceType = normalizeLower(report.service_business_type);
      const reportCategory = normalizeLower(report.category || report.main_category);

      if (serviceType === 'joumpa service' || serviceType === 'gse service performance') return false;
      if (reportCategory.includes('compliment')) return false;
      if (!hasMeaningfulValue(report.case_classification)) return false;
      return true;
    };

    const toRows = (
      filterFn: (report: Report) => boolean,
      areaCategoryField: keyof Report
    ): AreaDetailRow[] => {
      return reportByStaffSourceReports
        .filter((report) => includeAreaReport(report) && filterFn(report))
        .map((report) => ({
          id: `${report.id}-${String(areaCategoryField)}`,
          caseClassification: normalizeText(report.case_classification) || '-',
          areaCategory: normalizeText(report[areaCategoryField]) || '-',
          airlines: normalizeText(report.airlines || report.airline) || 'Non Airline Case',
          category: normalizeText(report.accident_incident) || '-',
          identificationOfRoot: normalizeText(report.identification_of_root) || '-',
          detailRoot: normalizeText(report.root_caused || report.identification_of_root) || '-',
          action: normalizeText(report.action_taken) || '-',
          preventive: normalizeText(report.preventive_action) || '-',
          status: normalizeText(report.status) || '-',
          evidenceLinks: getEvidenceLinks(report),
          rawReport: report,
        }))
        .sort((a, b) =>
          a.caseClassification.localeCompare(b.caseClassification) ||
          a.areaCategory.localeCompare(b.areaCategory) ||
          a.airlines.localeCompare(b.airlines)
        );
    };

    return [
      {
        title: 'Detail Landside Identification of Root Report',
        areaLabel: 'Terminal Area Category',
        rows: toRows(
          (report) => hasMeaningfulValue(report.terminal_area_category),
          'terminal_area_category'
        ),
      },
      {
        title: 'Detail Airside Identification of Root Report',
        areaLabel: 'Apron Area Category',
        rows: toRows(
          (report) => hasMeaningfulValue(report.apron_area_category),
          'apron_area_category'
        ),
      },
      {
        title: 'Detail General Service Identification of Root Report',
        areaLabel: 'General Category',
        rows: toRows(
          (report) => hasMeaningfulValue(report.general_category),
          'general_category'
        ),
      },
    ];
  }, [reportByStaffSourceReports]);

  return (
    <div className="space-y-6">

      {/* ══════ KPI Strip ══════ */}
      <SummarySectionCard title="Overview" subtitle="">
        {(() => {
          const overviewItems = [
            { label: 'Reports', value: kpis.total },
            { label: 'Branches', value: kpis.branches },
            { label: 'Airlines', value: kpis.airlines },
            { label: 'Complaints', value: kpis.complaints },
            { label: 'Compliment', value: kpis.compliments },
            { label: 'Accident / Incident', value: kpis.accidentIncident },
            { label: 'Open', value: kpis.open },
            { label: 'Closed', value: kpis.closed },
          ];

          return (
            <div
              className="grid overflow-hidden rounded-[28px] border border-[oklch(0_0_0_/_0.06)] bg-white/80 shadow-[0_18px_50px_oklch(0.35_0.03_240_/_0.08)]"
              style={{ gridTemplateColumns: `repeat(${overviewItems.length}, minmax(0, 1fr))` }}
            >
              {overviewItems.map((item, index) => (
                <div
                  key={item.label}
                  className={`flex min-w-0 flex-col justify-center px-4 py-4 ${index < overviewItems.length - 1 ? 'border-r border-[oklch(0_0_0_/_0.06)]' : ''}`}
                >
                  <span className="text-[8px] font-black uppercase leading-tight tracking-[0.08em] text-[var(--text-muted)]">
                    {item.label}
                  </span>
                  <span className="mt-2 text-[clamp(1.4rem,1.8vw,2.1rem)] font-black leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          );
        })()}
      </SummarySectionCard>

      {/* ══════ Report by Staff Joumpa ══════ */}
      <SummarySectionCard title="Report by Staff Joumpa">
        {liveSheetError && (
          <div className="mb-4 rounded-2xl border border-[oklch(0.82_0.12_25_/_0.6)] bg-[oklch(0.97_0.03_25_/_0.7)] px-4 py-3 text-xs font-semibold text-[oklch(0.42_0.13_25)]">
            {liveSheetError}. Menampilkan fallback dari dataset dashboard saat ini.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ChartCard title="Monthly Report" accent="oklch(0.65 0.18 160)">
            <div className="max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
              <div style={{ height: Math.max(220, reportByStaffDateData.length * 42) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={reportByStaffDateData} margin={{ top: 4, right: 40, left: 84, bottom: 4 }} barCategoryGap="22%">
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={104} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="val"
                      name="Distinct Report Count"
                      fill="oklch(0.65 0.18 160)"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={26}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: ChartSelection) => {
                        if (!data?.rawName) return;
                        const filtered = reportByStaffSourceReports.filter((report) => monthBucketKey(report.date_of_event) === data.rawName);
                        openDrilldown(filtered, `Monthly Report: ${data.name}`);
                      }}
                    >
                      <LabelList dataKey="val" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartCard>

          <ChartCard title="Remarks Case" accent="oklch(0.6 0.14 240)">
            <div className="max-h-[300px] overflow-y-auto overflow-x-hidden custom-scrollbar pr-1">
              <div style={{ height: Math.max(220, reportByStaffRemarksData.length * 42) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={reportByStaffRemarksData} margin={{ top: 4, right: 40, left: 96, bottom: 4 }} barCategoryGap="22%">
                    <CartesianGrid strokeDasharray="2 6" horizontal={false} stroke="oklch(0 0 0 / 0.05)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 10, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" tick={<WrappedYAxisTick />} axisLine={false} tickLine={false} width={128} interval={0} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar
                      dataKey="val"
                      name="Distinct Report Count"
                      fill="oklch(0.6 0.14 240)"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={26}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: ChartSelection) => {
                        if (!data?.rawName) return;
                        const filtered = reportByStaffSourceReports.filter((report) => {
                          const category = normalizeLower(report.category || report.main_category);
                          const serviceType = normalizeLower(report.service_business_type);

                          if (category.includes('compliment')) return false;
                          if (serviceType === 'joumpa service') return false;
                          if (serviceType === 'gse service performance') return false;
                          return normalizeText(report.remarks_case) === data.rawName;
                        });
                        openDrilldown(filtered, `Remarks Case: ${data.name}`);
                      }}
                    >
                      <LabelList dataKey="val" position="right" style={{ fill: 'var(--text-primary)', fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartCard>

          <ChartCard title="Case Category" accent="oklch(0.7 0.2 330)">
            <div className="flex h-full min-h-0 flex-col gap-4">
              <div className="h-[180px] sm:h-[220px] w-full shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={reportByStaffCaseCategoryData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={72}
                      strokeWidth={0}
                      paddingAngle={2}
                      label={renderPieLabel}
                      labelLine={PIE_LABEL_LINE_PROPS}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: ChartSelection) => {
                        const name = data.name || data.payload?.name;
                        if (!name) return;
                        const filtered = reportByStaffSourceReports.filter((report) => normalizeText(report.accident_incident) === name);
                        openDrilldown(filtered, `Case Category: ${name}`);
                      }}
                    >
                      {reportByStaffCaseCategoryData.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {reportByStaffCaseCategoryData.map(d => {
                  const total = reportByStaffCaseCategoryData.reduce((sum, item) => sum + item.value, 0);
                  const share = total > 0 ? Math.round((d.value / total) * 100) : 0;
                  return (
                    <div key={d.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} />
                        <span className="min-w-0 break-words text-[0.74rem] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">{d.name}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="font-mono text-lg font-black text-[var(--text-primary)]">{d.value}</span>
                        <span className="text-[0.72rem] font-semibold text-[var(--text-muted)]">{share}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </ChartCard>

          <ChartCard title="Area" accent="oklch(0.65 0.18 160)">
            <div className="flex h-full min-h-0 flex-col gap-4">
              <div className="h-[180px] sm:h-[220px] w-full shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={reportByStaffAreaData}
                      dataKey="value"
                      nameKey="name"
                      outerRadius={78}
                      strokeWidth={0}
                      paddingAngle={2}
                      label={renderPieLabel}
                      labelLine={PIE_LABEL_LINE_PROPS}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                      onClick={(data: ChartSelection) => {
                        const name = data.name || data.payload?.name;
                        if (!name) return;
                        const filtered = reportByStaffSourceReports.filter((report) => normalizeText(report.accident_incident) && normalizeText(report.area) === name);
                        openDrilldown(filtered, `Area: ${name}`);
                      }}
                    >
                      {reportByStaffAreaData.map((entry) => <Cell key={entry.name} fill={entry.fill} />)}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {reportByStaffAreaData.map(d => {
                  const total = reportByStaffAreaData.reduce((sum, item) => sum + item.value, 0);
                  const share = total > 0 ? Math.round((d.value / total) * 100) : 0;
                  return (
                    <div key={d.name} className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 px-3 py-2.5">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} />
                        <span className="min-w-0 break-words text-[0.74rem] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">{d.name}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="font-mono text-lg font-black text-[var(--text-primary)]">{d.value}</span>
                        <span className="text-[0.72rem] font-semibold text-[var(--text-muted)]">{share}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </ChartCard>
        </div>
      </SummarySectionCard>

      <SummarySectionCard title="Breakdown of Identified Causes" subtitle="">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <CompactMetricTable
            title="Case Classification"
            rows={identifiedCauseCaseRows}
            accent="oklch(0.65 0.18 160)"
            onRowClick={(name) => {
              const filtered = reportByStaffSourceReports.filter((report) => {
                const serviceType = normalizeLower(report.service_business_type);
                if (serviceType === 'joumpa service' || serviceType === 'gse service performance') return false;
                return normalizeText(report.case_classification) === name;
              });
              openDrilldown(filtered, `Case Classification: ${name}`);
            }}
          />
          <CompactMetricTable
            title="Root Cause Identification"
            rows={identifiedRootRows}
            accent="oklch(0.65 0.18 160)"
            onRowClick={(name) => {
              const filtered = reportByStaffSourceReports.filter((report) => {
                const serviceType = normalizeLower(report.service_business_type);
                const category = normalizeLower(report.category || report.main_category);
                if (serviceType === 'joumpa service') return false;
                if (category.includes('compliment')) return false;
                return normalizeText(report.identification_of_root) === name;
              });
              openDrilldown(filtered, `Identification of Root: ${name}`);
            }}
          />
        </div>
      </SummarySectionCard>

      {/* ══════ Area Grid ══════ */}
      <SummarySectionCard title="Area Breakdown" subtitle="">
        <div className="space-y-5">
          {areaDetailSections.map((section) => (
            <AreaDetailTable
              key={section.title}
              title={section.title}
              areaLabel={section.areaLabel}
              rows={section.rows}
              onOpenDetail={(report, context) => openDrilldown([report], context)}
            />
          ))}
        </div>
      </SummarySectionCard>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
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

      {DrilldownRenderer()}
    </div>
  );
}

/* ─── Reusable Sub-Components (matching Summary Report design) ─── */

function CompactMetricTable({
  title,
  rows,
  accent,
  onRowClick,
}: {
  title: string;
  rows: Array<{ name: string; value: number }>;
  accent: string;
  onRowClick?: (name: string) => void;
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const maxValue = rows[0]?.value || 1;
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages - 1);
  const pageRows = rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const startIdx = rows.length === 0 ? 0 : currentPage * PAGE_SIZE + 1;
  const endIdx = Math.min((currentPage + 1) * PAGE_SIZE, rows.length);

  return (
    <HeatmapTableCard title={title} accent={accent} className="p-3 sm:p-4">
      <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)]">
        <div className="grid grid-cols-[minmax(0,1fr)_72px] bg-[oklch(0.76_0.13_145_/_0.85)] text-[10px] font-black uppercase tracking-[0.12em] text-[oklch(0.26_0.06_145)]">
          <div className="px-3 py-2">{title}</div>
          <div className="px-3 py-2 text-right">Total</div>
        </div>
        <div className="max-h-[540px] overflow-y-auto">
          {pageRows.map((row) => (
            <button
              key={row.name}
              type="button"
              onClick={() => onRowClick?.(row.name)}
              className="grid w-full grid-cols-[minmax(0,1fr)_72px] border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white/80 text-left transition hover:bg-[oklch(0.98_0.01_145)]"
            >
              <div className="px-3 py-1.5 text-[11px] font-medium leading-5 text-[var(--text-primary)]">
                {row.name}
              </div>
              <div className="px-3 py-1.5">
                <div className="flex items-center justify-end gap-2">
                  <span className="w-5 text-right text-[11px] font-bold text-[var(--text-primary)]">{row.value}</span>
                  <span className="relative h-3 w-28 overflow-hidden rounded-sm bg-[oklch(0.94_0.01_145)]">
                    <span
                      className="absolute inset-y-0 left-0 rounded-sm"
                      style={{
                        width: `${Math.max(10, (row.value / maxValue) * 100)}%`,
                        backgroundColor: accent,
                      }}
                    />
                  </span>
                </div>
              </div>
            </button>
          ))}
          {rows.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">Tidak ada data</div>
          )}
        </div>
        {rows.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2">
            <span className="text-[10px] font-medium text-[var(--text-muted)]">
              {startIdx}-{endIdx} / {rows.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="rounded-md border border-[oklch(0.88_0.02_145_/_0.85)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)] disabled:opacity-40"
                disabled={currentPage === 0}
                onClick={() => setPage((prev) => Math.max(0, prev - 1))}
              >
                Prev
              </button>
              <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                {currentPage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="rounded-md border border-[oklch(0.88_0.02_145_/_0.85)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)] disabled:opacity-40"
                disabled={currentPage >= totalPages - 1}
                onClick={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </HeatmapTableCard>
  );
}

function AreaDetailTable({
  title,
  areaLabel,
  rows,
  onOpenDetail,
}: {
  title: string;
  areaLabel: string;
  rows: AreaDetailRow[];
  onOpenDetail: (report: Report, context: string) => void;
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const startIdx = rows.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const endIdx = Math.min(rows.length, safePage * PAGE_SIZE + pageRows.length);

  const toggleRow = (id: string) => {
    setExpandedIds((current) => ({ ...current, [id]: !current[id] }));
  };

  return (
    <HeatmapTableCard title={title} accent="oklch(0.65 0.18 160)" className="p-3 sm:p-4">
      <div className="overflow-hidden rounded-xl border border-[oklch(0.86_0.03_150_/_0.9)] bg-white/70">
        <div className="overflow-auto">
          <table className="min-w-full border-separate border-spacing-0 text-[11px]">
            <thead className="sticky top-0 z-20 bg-white">
              <tr>
                {[ 'Case Classification', areaLabel, 'Airlines', 'Category', 'Identification of Root', 'See Details' ].map((label, index) => (
                  <th
                    key={label}
                    className={`border-b border-[oklch(0.88_0.02_145_/_0.75)] px-2 py-2 text-left text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] ${index === 5 ? 'text-right' : ''}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada data
                  </td>
                </tr>
              ) : (
                pageRows.map((row, index) => {
                  const isExpanded = Boolean(expandedIds[row.id]);
                  const isLastRow = index === pageRows.length - 1 && !isExpanded;

                  return (
                    <Fragment key={row.id}>
                      <tr className="hover:bg-[var(--surface-2)]/60">
                        <td className={`px-2 py-2 align-top font-semibold text-[var(--text-primary)] ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>{row.caseClassification}</td>
                        <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>{row.areaCategory}</td>
                        <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>{row.airlines}</td>
                        <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>{row.category}</td>
                        <td className={`px-2 py-2 align-top text-[var(--text-primary)] ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>{row.identificationOfRoot}</td>
                        <td className={`px-2 py-2 text-right align-top ${!isLastRow ? 'border-b border-[oklch(0.9_0.01_90_/_0.5)]' : ''}`}>
                          <button
                            type="button"
                            onClick={() => toggleRow(row.id)}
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
                          <td colSpan={6} className="border-b border-[oklch(0.9_0.01_90_/_0.5)] px-4 py-4">
                            <div className="grid gap-4 lg:grid-cols-2">
                              <DetailBlock label="Detail Root Caused" value={row.detailRoot} />
                              <DetailBlock label="Action Taken" value={row.action} />
                              <DetailBlock label="Preventive Action" value={row.preventive} />
                              <DetailBlock label="Status" value={row.status} />
                              <div className="rounded-2xl border border-[oklch(0.9_0.01_90_/_0.7)] bg-white/80 p-4">
                                <p className="mb-2 text-[0.65rem] font-black uppercase tracking-[0.2em] text-[var(--text-muted)]">
                                  Evidence Links
                                </p>
                                <div className="space-y-2">
                                  {row.evidenceLinks.length === 0 ? (
                                    <p className="text-sm text-[var(--text-muted)]">No evidence link.</p>
                                  ) : (
                                    row.evidenceLinks.map((link, linkIndex) => (
                                      <a
                                        key={`${row.id}-evidence-${linkIndex}`}
                                        href={link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block truncate text-sm text-[var(--brand-emerald-700)] underline-offset-2 hover:underline"
                                      >
                                        {link}
                                      </a>
                                    ))
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="mt-4 flex justify-end">
                              <button
                                type="button"
                                onClick={() => onOpenDetail(row.rawReport, `${title}: ${row.caseClassification}`)}
                                className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-emerald-500)] bg-[var(--brand-emerald-500)] px-3 py-2 text-[10px] font-black uppercase tracking-[0.14em] text-white"
                              >
                                <ExternalLink size={12} />
                                Open Detail
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {rows.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[oklch(0.88_0.02_145_/_0.75)] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <span>{startIdx}-{endIdx} of {rows.length}</span>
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
      </div>
    </HeatmapTableCard>
  );
}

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
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <SummarySectionCard title={title} subtitle="">
        <div className="flex h-full flex-col gap-5 rounded-[24px] border border-[oklch(0.9_0.01_90_/_0.75)] bg-white/80 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-3">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[oklch(0.65_0.18_160_/_0.12)] text-[var(--brand-emerald-700)]">
              <QrCode size={20} />
            </div>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="block break-all text-sm leading-6 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {url}
            </a>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--text-primary)] px-4 py-2.5 text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]"
            >
              <ExternalLink size={18} />
              <span>Buka Dashboard</span>
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="ml-2 inline-flex items-center gap-2 rounded-2xl border border-[var(--surface-4)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--text-primary)] transition-all hover:bg-[var(--surface-2)] active:scale-[0.98]"
            >
              <Copy size={18} />
              <span>{copied ? 'Link Tersalin' : 'Salin Link'}</span>
            </button>
          </div>

          <div className="flex justify-center sm:justify-end">
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="rounded-[24px] border border-[var(--surface-4)] bg-white p-3 shadow-sm transition hover:bg-[var(--surface-2)]"
              aria-label={`Tampilkan QR code ${title}`}
            >
              <img
                src={qrUrl}
                alt={`QR code ${title}`}
                className="h-36 w-36 rounded-2xl object-contain"
                loading="lazy"
                decoding="async"
              />
            </button>
          </div>
        </div>
      </SummarySectionCard>

      {showQrModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 backdrop-blur-sm">
          <button
            type="button"
            className="absolute inset-0"
            onClick={() => setShowQrModal(false)}
            aria-label="Tutup popup QR"
          />
          <div className="relative z-10 w-full max-w-md rounded-[30px] border border-[oklch(0.88_0.01_90_/_0.85)] bg-white p-6 shadow-[0_32px_80px_-28px_rgba(15,23,42,0.45)]">
            <h3 className="text-xl font-black tracking-[-0.03em] text-[var(--text-primary)]">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
              Scan QR code atau buka dashboard Lookers secara langsung.
            </p>

            <div className="mt-5 flex justify-center">
              <div className="rounded-[28px] border border-[var(--surface-4)] bg-white p-4 shadow-sm">
                <img
                  src={qrUrl}
                  alt={`QR code ${title}`}
                  className="h-64 w-64 rounded-2xl object-contain"
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>

            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[var(--text-primary)] px-4 py-2.5 text-sm font-bold text-white transition-all hover:opacity-90 active:scale-[0.98]"
            >
              <ExternalLink size={18} />
              <span>Buka Dashboard</span>
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-[var(--surface-4)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--text-primary)] transition-all hover:bg-[var(--surface-2)] active:scale-[0.98]"
            >
              <Copy size={18} />
              <span>{copied ? 'Link Tersalin' : 'Salin Link'}</span>
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
