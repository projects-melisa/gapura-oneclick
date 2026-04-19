'use client';

import { useMemo } from 'react';
import { calculateComparisonData } from '@/lib/utils/comparison-utils';
import type { Report, AnalyticsData, ComparisonData } from '@/types';
import type { DivisionConfig } from '@/components/dashboard/AnalyticsDashboard';

// These chart components are already dynamically imported by the parent.
// We re-export them here so the lazy boundary is preserved.
import dynamic from 'next/dynamic';

const AnalystCharts = dynamic(
  () => import('@/components/dashboard/analyst/AnalystCharts'),
  { ssr: false, loading: () => <ChartSpinner /> }
);
const OSAnalystCharts = dynamic(
  () => import('@/components/dashboard/analyst/OSAnalystCharts'),
  { ssr: false, loading: () => <ChartSpinner /> }
);
const OPAnalystCharts = dynamic(
  () => import('@/components/dashboard/analyst/OPAnalystCharts'),
  { ssr: false, loading: () => <ChartSpinner /> }
);

function ChartSpinner() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center">
      <div
        className="w-8 h-8 rounded-full border-4 animate-spin"
        style={{ borderColor: 'var(--surface-4)', borderTopColor: 'var(--brand-primary)' }}
      />
    </div>
  );
}

interface ChartSectionProps {
  division: DivisionConfig;
  filteredReports: Report[];
  reports: Report[];
  analytics: AnalyticsData | null;
  globalFilters: {
    hubs: string[];
    branches: string[];
    airlines: string[];
    categories: string[];
  };
  setGlobalFilters: React.Dispatch<React.SetStateAction<{
    hubs: string[];
    branches: string[];
    airlines: string[];
    categories: string[];
  }>>;
  availableOptions: {
    hubs: string[];
    branches: string[];
    airlines: string[];
    categories: string[];
  };
  drilldownUrl: (type: string, value: string) => string;
  onDrilldown: (url: string) => void;
}

/**
 * Renders division-specific chart components with all chart data computations.
 *
 * This component is designed to be rendered ONLY when charts become visible
 * (e.g., inside DeferredChartRegion). All useMemo hooks here are dormant
 * until the component mounts, saving ~15 array transformations per render
 * when charts are below the fold.
 */
export function ChartSection({
  division,
  filteredReports,
  reports,
  analytics,
  globalFilters,
  setGlobalFilters,
  availableOptions,
  drilldownUrl,
  onDrilldown,
}: ChartSectionProps) {
  // ── Chart data computations (only run when this component mounts) ──

  const caseCategoryData = useMemo(() => {
    const irregularity = filteredReports.filter((r) => r.category === 'Irregularity').length;
    const complaint = filteredReports.filter((r) => r.category === 'Complaint').length;
    const compliment = filteredReports.filter((r) => r.category === 'Compliment').length;
    return [
      { name: 'Irregularity', value: irregularity, fill: '#10b981' },
      { name: 'Complaint', value: complaint, fill: '#ec4899' },
      { name: 'Compliment', value: compliment, fill: '#06b6d4' },
    ];
  }, [filteredReports]);

  const branchReportData = useMemo(() => {
    const stations: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const station = r.stations?.code || 'Unknown';
      stations[station] = (stations[station] || 0) + 1;
    });
    return Object.entries(stations)
      .map(([station, count]) => ({ station, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [filteredReports]);

  const monthlyReportData = useMemo(() => {
    const dataMap = new Map<string, { irregularity: number; complaint: number; compliment: number; date: Date }>();
    filteredReports.forEach((r) => {
      const dateStr = r.date_of_event || r.created_at;
      if (!dateStr) return;
      let d: Date;
      if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const [y, m, day] = dateStr.split('-').map(Number);
        d = new Date(y, m - 1, day);
      } else {
        d = new Date(dateStr);
      }
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!dataMap.has(key)) dataMap.set(key, { irregularity: 0, complaint: 0, compliment: 0, date: d });
      const entry = dataMap.get(key)!;
      if (r.category === 'Irregularity') entry.irregularity++;
      else if (r.category === 'Complaint') entry.complaint++;
      else if (r.category === 'Compliment') entry.compliment++;
    });
    return Array.from(dataMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([_, val]) => ({
        month: `${val.date.getFullYear()} ${val.date.toLocaleString('en-US', { month: 'short' })}`,
        irregularity: val.irregularity,
        complaint: val.complaint,
        compliment: val.compliment,
      }))
      .slice(-14);
  }, [filteredReports]);

  const categoryByAreaData = useMemo(() => {
    const areas: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const raw = (r.area || '').toString().trim().toLowerCase();
      let area: string | null = null;
      if (raw.includes('terminal')) area = 'Terminal Area';
      else if (raw.includes('apron')) area = 'Apron Area';
      else if (raw.includes('general')) area = 'General';
      if (area) areas[area] = (areas[area] || 0) + 1;
    });
    const sorted = Object.entries(areas)
      .map(([area, count]) => ({ name: area, value: count }))
      .sort((a, b) => b.value - a.value);
    const fills = ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6'];
    return sorted.map((item, i) => ({ ...item, fill: fills[i % fills.length] }));
  }, [filteredReports]);

  const categoryByBranchData = useMemo(() => {
    const branchData: Record<string, { irregularity: number; complaint: number; compliment: number }> = {};
    filteredReports.forEach((r) => {
      const branch = r.stations?.code || 'Unknown';
      if (!branchData[branch]) branchData[branch] = { irregularity: 0, complaint: 0, compliment: 0 };
      if (r.category === 'Irregularity') branchData[branch].irregularity++;
      else if (r.category === 'Complaint') branchData[branch].complaint++;
      else if (r.category === 'Compliment') branchData[branch].compliment++;
    });
    return Object.entries(branchData)
      .map(([branch, data]) => ({ branch, ...data }))
      .sort((a, b) => (b.irregularity + b.complaint + b.compliment) - (a.irregularity + a.complaint + a.compliment))
      .slice(0, 10);
  }, [filteredReports]);

  const areaSubCategoryData = useMemo(() => {
    const dataMap: Record<string, Record<string, number>> = {};
    filteredReports.forEach((r) => {
      const raw = (r.area || '').toString().trim().toLowerCase();
      let area: string | null = null;
      if (raw.includes('terminal')) area = 'Terminal Area';
      else if (raw.includes('apron')) area = 'Apron Area';
      else if (raw.includes('general')) area = 'General';
      if (!area) return;
      const subCat = r.category || 'Uncategorized';
      if (!dataMap[area]) dataMap[area] = {};
      dataMap[area][subCat] = (dataMap[area][subCat] || 0) + 1;
    });
    return Object.entries(dataMap).map(([area, counts]) => ({ area, ...counts }));
  }, [filteredReports]);

  const categoryByAirlinesData = useMemo(() => {
    const airlinesData: Record<string, { irregularity: number; complaint: number; compliment: number }> = {};
    filteredReports.forEach((r) => {
      const airline = r.airlines || 'Unknown';
      if (!airlinesData[airline]) airlinesData[airline] = { irregularity: 0, complaint: 0, compliment: 0 };
      if (r.category === 'Irregularity') airlinesData[airline].irregularity++;
      else if (r.category === 'Complaint') airlinesData[airline].complaint++;
      else if (r.category === 'Compliment') airlinesData[airline].compliment++;
    });
    return Object.entries(airlinesData)
      .map(([airline, data]) => ({ airline, ...data }))
      .sort((a, b) => (b.irregularity + b.complaint + b.compliment) - (a.irregularity + a.complaint + a.compliment))
      .slice(0, 8);
  }, [filteredReports]);

  const topReportersData = useMemo(() => {
    const reporterMap: Record<string, { name: string; station: string; count: number }> = {};
    filteredReports.forEach((r) => {
      const name = r.users?.full_name || r.reporter_name || 'Unknown';
      const station = r.stations?.code || r.branch || '-';
      const key = name;
      if (!reporterMap[key]) reporterMap[key] = { name, station, count: 0 };
      reporterMap[key].count++;
    });
    return Object.values(reporterMap).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [filteredReports]);

  const monthlyComparisonData = useMemo(() => {
    const dataMap = new Map<string, { masuk: number; selesai: number; date: Date }>();
    filteredReports.forEach((r) => {
      const dateStrCreated = r.date_of_event || r.created_at;
      if (dateStrCreated) {
        let dCreated: Date;
        if (typeof dateStrCreated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStrCreated)) {
          const [y, m, day] = dateStrCreated.split('-').map(Number);
          dCreated = new Date(y, m - 1, day);
        } else {
          dCreated = new Date(dateStrCreated);
        }
        if (!isNaN(dCreated.getTime())) {
          const keyCreated = `${dCreated.getFullYear()}-${String(dCreated.getMonth() + 1).padStart(2, '0')}`;
          if (!dataMap.has(keyCreated)) dataMap.set(keyCreated, { masuk: 0, selesai: 0, date: dCreated });
          dataMap.get(keyCreated)!.masuk++;
        }
      }
      if (r.resolved_at) {
        const dResolved = new Date(r.resolved_at);
        if (!isNaN(dResolved.getTime())) {
          const keyResolved = `${dResolved.getFullYear()}-${String(dResolved.getMonth() + 1).padStart(2, '0')}`;
          if (!dataMap.has(keyResolved)) dataMap.set(keyResolved, { masuk: 0, selesai: 0, date: dResolved });
          dataMap.get(keyResolved)!.selesai++;
        }
      }
    });
    return Array.from(dataMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([_, val]) => {
        const rate = val.masuk > 0 ? Math.round((val.selesai / val.masuk) * 100) : 0;
        return {
          month: `${val.date.getFullYear()} ${val.date.toLocaleString('en-US', { month: 'short' })}`,
          masuk: val.masuk,
          selesai: val.selesai,
          rate,
        };
      })
      .slice(-14);
  }, [filteredReports]);

  const hubDistributionData = useMemo(() => {
    const hubMap: Record<string, number> = {};
    filteredReports.forEach((r) => { const hub = r.hub || 'Unknown'; hubMap[hub] = (hubMap[hub] || 0) + 1; });
    return Object.entries(hubMap).map(([hub, count]) => ({ hub, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  }, [filteredReports]);

  const resolutionByBranchData = useMemo(() => {
    const branchMap: Record<string, { total: number; resolved: number }> = {};
    filteredReports.forEach((r) => {
      const branch = r.stations?.code || r.branch || 'Unknown';
      if (!branchMap[branch]) branchMap[branch] = { total: 0, resolved: 0 };
      branchMap[branch].total++;
      if (r.status === 'CLOSED') branchMap[branch].resolved++;
    });
    return Object.entries(branchMap)
      .map(([branch, data]) => ({ branch, total: data.total, resolved: data.resolved, rate: data.total > 0 ? Math.round((data.resolved / data.total) * 100) : 0 }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [filteredReports]);

  const caseReportByAreaData = useMemo(() => {
    const branchMap: Record<string, Record<string, { terminal: number; apron: number; general: number }>> = {};
    filteredReports.forEach((r) => {
      const branch = r.branch || r.stations?.code || 'Unknown';
      const airline = (r.airlines || (r as any).airline || 'Unknown').trim() || 'Unknown';
      const area = (r.area || '').toLowerCase();
      if (!branchMap[branch]) branchMap[branch] = {};
      if (!branchMap[branch][airline]) branchMap[branch][airline] = { terminal: 0, apron: 0, general: 0 };
      if (area.includes('terminal')) branchMap[branch][airline].terminal++;
      else if (area.includes('apron')) branchMap[branch][airline].apron++;
      else if (area.includes('general')) branchMap[branch][airline].general++;
    });
    return Object.entries(branchMap)
      .map(([branch, airlineData]) => {
        const airlines = Object.entries(airlineData)
          .map(([name, c]) => ({ name, terminal: c.terminal, apron: c.apron, general: c.general, total: c.terminal + c.apron + c.general }))
          .sort((a, b) => b.total - a.total);
        return {
          branch, airlines,
          totalTerminal: Object.values(airlineData).reduce((s, v) => s + v.terminal, 0),
          totalApron: Object.values(airlineData).reduce((s, v) => s + v.apron, 0),
          totalGeneral: Object.values(airlineData).reduce((s, v) => s + v.general, 0),
          grandTotal: Object.values(airlineData).reduce((s, v) => s + v.terminal + v.apron + v.general, 0),
        };
      })
      .sort((a, b) => b.grandTotal - a.grandTotal);
  }, [filteredReports]);

  const terminalAreaCategoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const rawArea = (r.area || '').toString().trim().toLowerCase();
      if (!rawArea.includes('terminal')) return;
      const cat = (r as any).terminal_area_category as string | undefined;
      if (cat) counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filteredReports]);

  const apronAreaCategoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const rawArea = (r.area || '').toString().trim().toLowerCase();
      if (!rawArea.includes('apron')) return;
      const cat = (r as any).apron_area_category as string | undefined;
      if (cat) counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filteredReports]);

  const generalCategoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const rawArea = (r.area || '').toString().trim().toLowerCase();
      if (!rawArea.includes('general')) return;
      const cat = (r as any).general_category as string | undefined;
      if (cat) counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filteredReports]);

  const caseClassificationData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const cat = (r as any).case_classification as string | undefined;
      if (cat) counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [filteredReports]);

  const comparisonData = useMemo(() => calculateComparisonData(filteredReports), [filteredReports]);

  // ── Common props for all chart variants ──
  const chartProps = {
    analytics,
    caseCategoryData,
    branchReportData,
    monthlyReportData,
    categoryByAreaData,
    categoryByBranchData,
    areaSubCategoryData,
    categoryByAirlinesData,
    topReportersData,
    monthlyComparisonData,
    hubDistributionData,
    resolutionByBranchData,
    filteredReports,
    caseReportByAreaData,
    terminalAreaCategoryData,
    apronAreaCategoryData,
    generalCategoryData,
    caseClassificationData,
    comparisonData,
    onDrilldown,
    drilldownUrl,
    globalFilters,
    setGlobalFilters,
    availableOptions,
  };

  if (division.code === 'OS' || division.code === 'ANALYST') {
    return <OSAnalystCharts {...chartProps} />;
  }
  if (division.code === 'OP') {
    return <OPAnalystCharts {...chartProps} allReports={reports} />;
  }
  return <AnalystCharts {...chartProps} allReports={reports} />;
}
