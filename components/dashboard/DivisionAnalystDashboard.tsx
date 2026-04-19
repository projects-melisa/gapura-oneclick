'use client';

import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode, memo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useData } from '@/lib/swr';
import { RefreshCw, Loader2, Search, Filter, ChevronDown, ChevronUp, AlertTriangle, Link as LinkIcon, ExternalLink } from 'lucide-react';

import { ResponsiveHeader } from '@/components/dashboard/analyst/ResponsiveHeader';
import { ResponsiveStatsGrid } from '@/components/dashboard/analyst/ResponsiveStatsGrid';
import { PresentationSlide } from '@/components/dashboard/PresentationSlide';

import { exportToExcel as doExportExcel, exportToPDF as doExportPDF } from '@/lib/analyst-export';
import { useExternalLinks } from '@/lib/hooks/useExternalLinks';
import { getLinkUrl } from '@/lib/external-links';
import type { Report, AnalyticsData } from '@/types';
import type { DivisionConfig } from '@/components/dashboard/AnalyticsDashboard';
import { DashboardWorkspaceSkeleton } from '@/components/dashboard/DashboardWorkspaceSkeleton';

const ReportsTableSection = dynamic(
  () =>
    import('@/components/dashboard/analyst/ReportsTableSection').then(
      (mod) => mod.ReportsTableSection
    ),
  {
    ssr: false,
    loading: () => (
      <PresentationSlide
        title="Laporan Hari Ini"
        subtitle="Menyiapkan daftar laporan terbaru"
        className="animate-fade-in-up"
      >
        <div className="space-y-3 rounded-[24px] border border-[var(--surface-3)] bg-[var(--surface-1)] p-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-16 animate-pulse rounded-2xl bg-[var(--surface-2)]"
            />
          ))}
        </div>
      </PresentationSlide>
    ),
  }
);

const ReportsList = dynamic(
  () => import('@/components/dashboard/analyst/ReportsList').then((mod) => mod.ReportsList),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-[24px] bg-[var(--surface-1)]"
          />
        ))}
      </div>
    ),
  }
);

const AISummaryKPICards = dynamic(
  () => import('@/components/dashboard/ai-summary').then((mod) => mod.AISummaryKPICards),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-[24px] bg-[var(--surface-1)]"
          />
        ))}
      </div>
    ),
  }
);

const ReportDetailModal = dynamic(
  () => import('@/components/dashboard/ReportDetailModal').then((mod) => mod.ReportDetailModal),
  { ssr: false }
);

const CustomerFeedbackFilterModal = dynamic(
  () =>
    import('@/components/dashboard/analyst/CustomerFeedbackFilterModal').then(
      (mod) => mod.CustomerFeedbackFilterModal
    ),
  { ssr: false }
);

const DashboardLinkModals = dynamic(
  () => import('@/components/dashboard/analyst/DashboardLinkModals').then(
    (mod) => mod.DashboardLinkModals
  ),
  { ssr: false }
);

import { ChartSection } from '@/components/dashboard/analyst/ChartSection';


interface DivisionAnalystDashboardProps {
  division: DivisionConfig;
}

type DashboardView = 'dashboard' | 'reports';

interface ExecutiveShortcutConfig {
  label: string;
  href: string;
  gradientClass: string;
  shadowClass: string;
  icon: ReactNode;
  sourceBadge?: 'OT' | 'UQ';
}

const ExecutiveShortcutButton = memo(function ExecutiveShortcutButton({
  shortcut,
  onNavigate,
}: {
  shortcut: ExecutiveShortcutConfig;
  onNavigate: (href: string) => void;
}) {
  return (
    <button
      onClick={() => onNavigate(shortcut.href)}
      className={`group flex min-h-[68px] w-full items-center justify-between gap-3 rounded-[22px] px-4 py-3 text-left text-white transition-all duration-300 active:scale-[0.98] shadow-lg hover:shadow-xl ${shortcut.gradientClass} ${shortcut.shadowClass}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/12">
          {shortcut.icon}
        </span>
        <span className="truncate text-sm font-bold tracking-tight sm:text-[15px]">
          {shortcut.label}
        </span>
      </div>
      {shortcut.sourceBadge && (
        <span className="inline-flex shrink-0 items-center rounded-full border border-white/20 bg-white/14 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.24em] text-white/92">
          {shortcut.sourceBadge}
        </span>
      )}
    </button>
  );
});

const DeferredChartRegion = memo(function DeferredChartRegion({
  children,
}: {
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (isVisible) return;

    const node = containerRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      {
        // 100px pre-load margin — starts loading charts just before they enter view.
        // Reduced from 320px which was eagerly parsing 1.5 screens of JS on mobile.
        rootMargin: '100px 0px',
      }
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [isVisible]);

  return (
    <div ref={containerRef}>
      {isVisible ? (
        children
      ) : (
        <section
          aria-label="Loading analytics charts"
          className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]"
        >
          <div className="space-y-4 rounded-[28px] border border-[var(--surface-3)] bg-[var(--surface-1)] p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-2">
                <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--surface-3)]" />
                <div className="h-8 w-56 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
              </div>
              <div className="h-10 w-28 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-72 animate-pulse rounded-[24px] bg-[var(--surface-2)]" />
              ))}
            </div>
          </div>
          <aside className="space-y-4 rounded-[28px] border border-[var(--surface-3)] bg-[var(--surface-1)] p-5 shadow-sm">
            <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--surface-3)]" />
            <div className="h-8 w-44 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-24 animate-pulse rounded-[24px] bg-[var(--surface-2)]" />
            ))}
          </aside>
        </section>
      )}
    </div>
  );
});

export function DivisionAnalystDashboard({
  division,
  initialReports,
  initialAnalytics,
}: DivisionAnalystDashboardProps & {
  initialReports?: Report[];
  initialAnalytics?: AnalyticsData | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const externalLinks = useExternalLinks();

  // Derived directly — no intermediate useState to avoid double-renders
  const view = searchParams.get('view') === 'reports' ? 'reports' : 'dashboard';
  const isDashboardView = view === 'dashboard';

  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [dateRange, setDateRange] = useState<'all' | 'week' | 'month' | { from: string; to: string }>('all');
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);

  const [cfLoading, setCfLoading] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [filterLoading, setFilterLoading] = useState(false);
  const [listFilter, setListFilter] = useState('all');
  const [listSeverity, setListSeverity] = useState('all');
  const [listSearch, setListSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(100);
  const [showOSDashboardModal, setShowOSDashboardModal] = useState(false);
  const [osDashboardLink, setOsDashboardLink] = useState<string>(getLinkUrl(externalLinks, 'os-dashboard-analyst'));
  const [showOPDashboardModal, setShowOPDashboardModal] = useState(false);
  const [opDashboardLink, setOpDashboardLink] = useState<string>(getLinkUrl(externalLinks, 'op-initial-irregularity'));
  const [showServiceDashboardModal, setShowServiceDashboardModal] = useState(false);
  const [serviceDashboardLink, setServiceDashboardLink] = useState<string>(getLinkUrl(externalLinks, 'service-dashboard-analyst'));

  const needsCustomerFeedbackData = (division.code === 'OS' || division.code === 'ANALYST') && showFilterModal;

  const handleScrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Global Filters State
  const [globalFilters, setGlobalFilters] = useState<{
    hubs: string[];
    branches: string[];
    airlines: string[];
    categories: string[];
  }>({
    hubs: [],
    branches: [],
    airlines: [],
    categories: [],
  });

  // SWR hooks — data consumed directly to avoid double-render (SWR→state→useEffect cascade).
  // Using useData from lib/swr for LRU cache sharing across hooks and routes.
  const { data: reports = [], isLoading: reportsLoading, mutate: mutateReports } = useSWR<Report[]>(
    '/api/admin/reports',
    (url) => fetch(url).then(res => res.json()).then((json) => Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : []),
    { revalidateOnFocus: false, dedupingInterval: 60000, fallbackData: initialReports }
  );

  const { data: analytics = null, isLoading: analyticsLoading, mutate: mutateAnalytics } = useSWR<AnalyticsData>(
    isDashboardView ? '/api/admin/analytics' : null,
    (url) => fetch(url).then(res => res.json()),
    { revalidateOnFocus: false, dedupingInterval: 60000, fallbackData: initialAnalytics ?? undefined }
  );

  const { data: dashboardsData } = useData<{ dashboards: any[] }>(
    needsCustomerFeedbackData ? '/api/dashboards' : null
  );

  // Derive savedDashboards without intermediate setState
  const savedDashboards = useMemo(
    () => (dashboardsData?.dashboards ?? []) as any[],
    [dashboardsData]
  );

  const loading = reportsLoading || (isDashboardView && analyticsLoading);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        mutateReports(),
        ...(isDashboardView ? [mutateAnalytics()] : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [isDashboardView, mutateReports, mutateAnalytics]);
  
  // Debounced search effect
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(listSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [listSearch]);

  // Consolidated localStorage effects
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const savedOs = localStorage.getItem('os_dashboard_link');
        const savedOp = localStorage.getItem('op_dashboard_link');
        const savedService = localStorage.getItem('service_dashboard_link');
        if (savedOs) setOsDashboardLink(savedOs);
        if (savedOp) setOpDashboardLink(savedOp);
        if (savedService) setServiceDashboardLink(savedService);
      }
    } catch {}
  }, []);

  const filteredReports = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    
    let cutoffDate: Date;
    let explicitEndDate: Date | null = null;

    if (typeof dateRange === 'object') {
      cutoffDate = new Date(dateRange.from);
      cutoffDate.setHours(0, 0, 0, 0);
      explicitEndDate = new Date(dateRange.to);
      explicitEndDate.setHours(23, 59, 59, 999);
    } else if (dateRange === 'all') {
      cutoffDate = new Date(0);
    } else if (dateRange === 'month') {
      cutoffDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
    } else {
      cutoffDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    }
    
    const endDate = explicitEndDate || today;

    const safeReports = Array.isArray(reports) ? reports : [];
    const base = safeReports.filter((r) => {
      const dateStr = r.date_of_event || r.created_at;
      if (!dateStr) return false;
      
      let d: Date;
      if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const [y, m, day] = dateStr.split('-').map(Number);
        d = new Date(y, m - 1, day);
      } else {
        d = new Date(dateStr);
      }
      
      return d >= cutoffDate && d <= endDate;
    });

    let result = base;

    if (globalFilters.hubs.length > 0) {
      result = result.filter(r => globalFilters.hubs.includes(r.hub || ''));
    }
    if (globalFilters.branches.length > 0) {
      result = result.filter(r => {
        const branchCode = r.stations?.code || r.branch || '';
        return globalFilters.branches.includes(branchCode);
      });
    }
    if (globalFilters.airlines.length > 0) {
      result = result.filter(r => {
        const airlineCode = r.airlines || r.airline || '';
        return globalFilters.airlines.includes(airlineCode);
      });
    }
    if (globalFilters.categories.length > 0) {
      result = result.filter(r => globalFilters.categories.includes(r.main_category || ''));
    }

    return result;
  }, [reports, dateRange, globalFilters, division.code]);
  const listReports = useMemo(() => {
    const s = debouncedSearch.toLowerCase();

    return (Array.isArray(reports) ? reports : []).filter(r => {
      if (listFilter !== 'all' && r.status !== listFilter) return false;
      if (listSeverity !== 'all') {
        if (listSeverity === 'CRITICAL') {
          if (r.severity !== 'CRITICAL' && r.severity !== 'TOP RISK') return false;
        } else {
          if (r.severity !== listSeverity) return false;
        }
      }
      if (!s) return true;
      return (r.title || '').toLowerCase().includes(s) ||
        (r.report || '').toLowerCase().includes(s) ||
        (r.location || '').toLowerCase().includes(s) ||
        (r.users?.full_name || r.reporter_name || '').toLowerCase().includes(s) ||
        (r.stations?.name || '').toLowerCase().includes(s) ||
        r.id.toLowerCase().includes(s) ||
        (r.reference_number || '').toLowerCase().includes(s) ||
        (r.flight_number || '').toLowerCase().includes(s);
    });
  }, [reports, listFilter, listSeverity, debouncedSearch, division.code, view]);
  const setView = useCallback(
    (nextView: DashboardView) => {
      const basePath = `/dashboard/${division.code.toLowerCase()}`;
      const sp = new URLSearchParams(searchParams.toString());

      if (nextView === 'reports') {
        sp.set('view', 'reports');
      } else {
        sp.delete('view');
      }

      const query = sp.toString();
      router.push(query ? `${basePath}?${query}` : basePath);
    },
    [division.code, router, searchParams]
  );

  // Reset visible count when filter/search/view changes
  useEffect(() => {
    if (view === 'reports') {
      setVisibleCount(100);
    }
  }, [view, listFilter, listSeverity, listSearch]);

  const filteredStats = useMemo(() => {
    const total = filteredReports.length;
    const resolved = filteredReports.filter((r) => r.status === 'CLOSED').length;
    const pending = filteredReports.filter(
      (r) => r.status === 'OPEN'
    ).length;
    const highSeverity = filteredReports.filter(
      (r) => r.severity === 'CRITICAL' || r.severity === 'HIGH' || r.severity === 'TOP RISK'
    ).length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    return { total, resolved, pending, highSeverity, resolutionRate };
  }, [filteredReports]);

  const drilldownUrl = (type: string, value: string) =>
    `/dashboard/analyst/drilldown?type=${type}&value=${encodeURIComponent(
      value
    )}&period=${dateRange}`;

  // Filter options
  const availableOptions = useMemo(() => {
    const hubs = new Set<string>();
    const branches = new Set<string>();
    const airlines = new Set<string>();
    const categories = new Set<string>();

    (Array.isArray(reports) ? reports : []).forEach((r) => {
      if (r.hub) hubs.add(r.hub);
      if (r.stations?.code) branches.add(r.stations.code);
      else if (r.branch) branches.add(r.branch);
      if (r.airlines) airlines.add(r.airlines);
      else if (r.airline) airlines.add(r.airline);
      if (r.main_category) categories.add(r.main_category);
    });

    return {
      hubs: Array.from(hubs).sort(),
      branches: Array.from(branches).sort(),
      airlines: Array.from(airlines).sort(),
      categories: Array.from(categories).sort(),
    };
  }, [reports]);

  const handleCustomerFeedbackShortcut = useCallback(async () => {
    setCfLoading(true);
    try {
      const cachedSlug = localStorage.getItem('cf_dashboard_slug');

      if (cachedSlug) {
        const checkRes = await fetch(`/api/dashboards?slug=${cachedSlug}`);
        if (checkRes.ok) {
          const checkData = await checkRes.json();
          if (checkData.dashboards?.length > 0) {
            router.push(`/embed/custom/${cachedSlug}`);
            return;
          }
        }
        localStorage.removeItem('cf_dashboard_slug');
      }

      const res = await fetch('/api/dashboards/customer-feedback-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!res.ok) throw new Error('Failed to generate dashboard');

      const data = await res.json();
      if (data.dashboard?.slug) {
        localStorage.setItem('cf_dashboard_slug', data.dashboard.slug);
        router.push(`/embed/custom/${data.dashboard.slug}`);
      } else {
        throw new Error('No slug returned');
      }
    } catch (err) {
      console.error('Customer Feedback shortcut error:', err);
      alert('Gagal membuka Customer Feedback Dashboard. Silakan coba lagi.');
    } finally {
      setCfLoading(false);
    }
  }, [router]);

  const existingFolders = useMemo(
    () =>
      Array.from(
        new Set(
          savedDashboards
            .map((d) => d.folder)
            .filter((f): f is string => !!f)
        )
      ),
    [savedDashboards]
  );

  const handleApplyFilter = async (filterData: any) => {
    setFilterLoading(true);
    try {
      const res = await fetch('/api/dashboards/customer-feedback-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(filterData),
      });

      if (!res.ok) throw new Error('Failed to generate dashboard');

      const data = await res.json();
      if (data.dashboard?.slug) {
        router.push(`/embed/custom/${data.dashboard.slug}`);
      }
    } catch (err) {
      console.error('Filter apply error:', err);
      alert('Gagal menerapkan filter');
    } finally {
      setFilterLoading(false);
      setShowFilterModal(false);
    }
  };

  const exportToExcel = async () => {
    setExporting('excel');
    try {
      await doExportExcel({ reports, filteredReports, analytics, dateRange });
    } finally {
      setExporting(null);
    }
  };

  const exportToPDF = async () => {
    setExporting('pdf');
    try {
      await doExportPDF({ reports, filteredReports, analytics, dateRange });
    } finally {
      setExporting(null);
    }
  };

  const handleStatClick = (type: string) => {
    switch (type) {
      case 'total':
        router.push(drilldownUrl('severity', 'all'));
        break;
      case 'resolved':
        router.push(drilldownUrl('status', 'CLOSED'));
        break;
      case 'pending':
        router.push(drilldownUrl('status', 'OPEN'));
        break;
      case 'high':
        router.push(drilldownUrl('severity', 'CRITICAL'));
        break;
    }
  };

  // Chart data computations moved to ChartSection component, which only
  // mounts when DeferredChartRegion becomes visible (IntersectionObserver).
  // This saves ~15 useMemo array transformations per render when charts
  // are below the fold.

  const isOpDivision = division.code === 'OP';

  const handleExecutiveShortcutNavigation = useCallback(
    (href: string) => {
      router.push(href);
    },
    [router]
  );

  const executiveShortcuts = useMemo<ExecutiveShortcutConfig[]>(
    () => [
      {
        label: 'Complaint per Category',
        href: '/dashboard/op/complaint-by-category',
        gradientClass: 'bg-gradient-to-br from-amber-500 to-orange-600',
        shadowClass: 'shadow-amber-500/25 hover:shadow-amber-500/35',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 2v4" />
            <path d="M8 2v4" />
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M3 10h18" />
          </svg>
        ),
      },
      {
        label: 'Root Cause Dominan',
        href: '/dashboard/op/root-cause-dominant',
        gradientClass: 'bg-gradient-to-br from-violet-500 to-indigo-600',
        shadowClass: 'shadow-violet-500/25 hover:shadow-violet-500/35',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
        ),
      },
      {
        label: 'Joumpa Handling',
        href: '/dashboard/op/joumpa',
        gradientClass: 'bg-gradient-to-br from-blue-500 to-indigo-600',
        shadowClass: 'shadow-blue-500/25 hover:shadow-blue-500/35',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="7" height="9" x="3" y="3" rx="1" />
            <rect width="7" height="5" x="14" y="3" rx="1" />
            <rect width="7" height="9" x="14" y="12" rx="1" />
            <rect width="7" height="5" x="3" y="16" rx="1" />
          </svg>
        ),
      },
      {
        label: 'GSE Dashboard',
        href: '/dashboard/ot/gse',
        gradientClass: 'bg-gradient-to-br from-emerald-500 to-teal-600',
        shadowClass: 'shadow-emerald-500/25 hover:shadow-emerald-500/35',
        sourceBadge: 'OT',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
          </svg>
        ),
      },
      {
        label: 'Monitoring Efektivitas',
        href: '/dashboard/charts/monthly-report/detail?hideFilters=true&sourcePage=uq',
        gradientClass: 'bg-gradient-to-br from-emerald-500 to-teal-600',
        shadowClass: 'shadow-emerald-500/25 hover:shadow-emerald-500/35',
        sourceBadge: 'UQ',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3v18h18" />
            <path d="M18 17V9" />
            <path d="M13 17V5" />
            <path d="M8 17v-3" />
          </svg>
        ),
      },
      {
        label: 'Monitoring Kesesuaian Standar',
        href: '/dashboard/charts/category-by-area/detail?hideFilters=true&sourcePage=uq',
        gradientClass: 'bg-gradient-to-br from-violet-500 to-indigo-600',
        shadowClass: 'shadow-violet-500/25 hover:shadow-violet-500/35',
        sourceBadge: 'UQ',
        icon: (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect width="7" height="9" x="3" y="3" rx="1" />
            <rect width="7" height="5" x="14" y="3" rx="1" />
            <rect width="7" height="9" x="14" y="12" rx="1" />
            <rect width="7" height="5" x="3" y="16" rx="1" />
          </svg>
        ),
      },
    ],
    []
  );

  if (loading) {
    return (
      <DashboardWorkspaceSkeleton
        title={`Preparing ${division.name} dashboard`}
        subtitle="Loading above-the-fold analytics with reserved layout slots."
      />
    );
  }

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundImage: `
          linear-gradient(oklch(0.65 0.18 160 / 0.03) 1px, transparent 1px),
          linear-gradient(90deg, oklch(0.65 0.18 160 / 0.03) 1px, transparent 1px),
          radial-gradient(circle at 0% 0%, oklch(0.65 0.18 160 / 0.08) 0%, transparent 40%),
          radial-gradient(circle at 100% 100%, oklch(0.58 0.2 162 / 0.06) 0%, transparent 40%)
        `,
        backgroundSize: '24px 24px, 24px 24px, 100% 100%, 100% 100%',
        backgroundPosition: '0 0, 0 0, 0 0, 0 0',
        backgroundColor: 'var(--surface-0)',
      }}
    >
      <div className="space-y-4 sm:space-y-6 md:space-y-8 pb-24 pt-0 px-3 sm:px-4 md:px-6 w-full max-w-none min-w-0 overflow-x-hidden">
        <PresentationSlide className="!p-3 sm:!p-4 md:!p-5 !min-h-0 !bg-[var(--surface-1)] !shadow-sm !border !border-[var(--surface-3)] rounded-xl sm:rounded-2xl md:rounded-[24px] !overflow-visible">
          <ResponsiveHeader
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            onRefresh={refreshData}
            refreshing={refreshing}
            onCustomerFeedback={division.code === 'OS' || division.code === 'ANALYST' ? handleCustomerFeedbackShortcut : undefined}
            cfLoading={division.code === 'OS' || division.code === 'ANALYST' ? cfLoading : false}
            onFilterClick={division.code === 'OS' || division.code === 'ANALYST' ? () => setShowFilterModal(true) : undefined}
            onExportExcel={exportToExcel}
            onExportPDF={exportToPDF}
            exporting={exporting}
            divisionDashboardActions={
              division.code === 'OP'
                ? [
                    {
                      label: 'Dashboard Operation Lookers Version',
                      onClick: () => setShowOPDashboardModal(true),
                    },
                    {
                      label: 'Dashboard Service Lookers Version',
                      onClick: () => setShowServiceDashboardModal(true),
                    },
                  ]
                : undefined
            }
            onSwitchDivision={() => router.push('/dashboard/eskalasi/select')}
            variant={isOpDivision ? 'op-executive' : 'default'}
            title={isOpDivision ? 'Pusat Analytics' : undefined}
            subtitle={isOpDivision ? 'Ringkasan operasional dan akses cepat Divisi Operasi' : undefined}
            activeView={isOpDivision ? view : undefined}
            onViewChange={isOpDivision ? setView : undefined}
          />
          {!isOpDivision && (
            <div className="mt-2 sm:mt-3 flex flex-wrap gap-1.5 sm:gap-2">
              <button
                onClick={() => setView('reports')}
                aria-label="Lihat semua laporan"
                className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold tracking-wide transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 ${view === 'reports' ? 'bg-[var(--brand-primary)] text-white' : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)]'}`}
              >
                <span className="truncate max-w-[140px] sm:max-w-none">Semua Laporan</span>
              </button>
            </div>
          )}
          {view === 'dashboard' && (division.code === 'OS' || division.code === 'ANALYST') && (
            <div className="mt-2 sm:mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => window.open(getLinkUrl(externalLinks, 'analyst-joumpa'), '_blank', 'noopener,noreferrer')}
                aria-label="Buka JOUMPA Dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>
                <span>JOUMPA</span>
              </button>
              <button
                onClick={() => setShowOSDashboardModal(true)}
                aria-label="Buka Dashboard OS"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-slate-700 text-white hover:bg-slate-800 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <LinkIcon size={14} aria-hidden="true" />
                <span>Dashboard OS</span>
              </button>
              <button
                onClick={() => window.open(getLinkUrl(externalLinks, 'analyst-op-weekly'), '_blank')}
                aria-label="Buka Survey Dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-blue-600 text-white hover:bg-blue-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                <span>Survey</span>
              </button>
              <button
                onClick={() => window.open(getLinkUrl(externalLinks, 'analyst-ot-dashboard'), '_blank', 'noopener,noreferrer')}
                aria-label="Buka SLA Dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-violet-600 text-white hover:bg-violet-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>
                <span>SLA</span>
              </button>
              <button
                onClick={() => router.push('/dashboard/os/wsn')}
                aria-label="Buka WSN Dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-cyan-600 text-white hover:bg-cyan-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1"/><path d="M14 3h7v5h-7z"/><path d="M14 12h7v9h-7z"/></svg>
                <span>WSN</span>
              </button>
              <button
                onClick={() => window.open(getLinkUrl(externalLinks, 'analyst-branch-perf'), '_blank')}
                aria-label="Buka Tentang OS"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-amber-600 text-white hover:bg-amber-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7h5l2 2h11v9a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7z"/><path d="M3 7V5a2 2 0 0 1 2-2h3.5a2 2 0 0 1 1.4.6L12 5"/></svg>
                <span>Tentang OS</span>
              </button>
            </div>
          )}
          {view === 'dashboard' && division.code === 'OT' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => router.push('/dashboard/ot/complaint-by-category')}
                aria-label="Buka Complaint per Category"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-amber-600 text-white hover:bg-amber-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 2v4"/><path d="M8 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/></svg>
                <span>Complaint per Category</span>
              </button>
              <button
                onClick={() => router.push('/dashboard/ot/risk-severity')}
                aria-label="Buka Risk & Severity"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-rose-600 text-white hover:bg-rose-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="m21 18-8-14-8 14Z"/></svg>
                <span>Risk & Severity</span>
              </button>
              <button
                onClick={() => router.push('/dashboard/ot/case-status')}
                aria-label="Buka Status Case"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-cyan-600 text-white hover:bg-cyan-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
                <span>Status Case</span>
              </button>
              <button
                onClick={() => router.push('/dashboard/ot/gse')}
                aria-label="Buka GSE Dashboard"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                <span>GSE Dashboard</span>
              </button>
            </div>
          )}
          {view === 'dashboard' && division.code === 'OP' && (
            <div className="mt-4 rounded-[28px] border border-slate-200/80 bg-[linear-gradient(180deg,rgba(255,255,255,0.96),rgba(248,250,252,0.98))] p-4 sm:p-5 md:p-6 shadow-[0_24px_70px_rgba(15,23,42,0.05)]">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-2">
                {executiveShortcuts.map((shortcut) => (
                  <ExecutiveShortcutButton
                    key={shortcut.label}
                    shortcut={shortcut}
                    onNavigate={handleExecutiveShortcutNavigation}
                  />
                ))}
              </div>
            </div>
          )}
          {division.code === 'UQ' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() =>
                  router.push('/dashboard/charts/report-by-case-category/detail?hideFilters=true&sourcePage=uq')
                }
                aria-label="Buka Complaint per Category"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-amber-600 text-white hover:bg-amber-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 2v4"/><path d="M8 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/></svg>
                <span>Complaint per Category</span>
              </button>

              <button
                onClick={() =>
                  router.push('/dashboard/charts/monthly-report/detail?hideFilters=true&sourcePage=uq')
                }
                aria-label="Buka Monitoring Efektivitas"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>
                <span>Monitoring Efektivitas</span>
              </button>
              <button
                onClick={() =>
                  router.push('/dashboard/charts/category-by-area/detail?hideFilters=true&sourcePage=uq')
                }
                aria-label="Buka Monitoring Kesesuaian Standar"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all duration-200 bg-violet-600 text-white hover:bg-violet-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 shadow-sm hover:shadow-md"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>
                <span>Monitoring Kesesuaian Standar</span>
              </button>
            </div>
          )}
          {view === 'reports' && (
            <div className="mt-6">
              <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <div className="flex flex-col lg:flex-row gap-4 items-center">
                  <div className="relative flex-1 w-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden="true" />
                    <label htmlFor="report-search" className="sr-only">Cari laporan</label>
                    <input
                      id="report-search"
                      type="text"
                      placeholder="Cari laporan..."
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      className="w-full h-12 pl-12 pr-4 rounded-xl bg-gray-50 border border-gray-200 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all text-sm font-medium text-slate-700 outline-none"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
                    <div className="relative min-w-0 w-full sm:min-w-[150px] sm:w-auto">
                      <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-600 pointer-events-none" aria-hidden="true" />
                      <label htmlFor="status-filter" className="sr-only">Filter Status</label>
                      <select
                        id="status-filter"
                        value={listFilter}
                        onChange={(e) => setListFilter(e.target.value)}
                        className="w-full h-12 pl-10 pr-8 appearance-none bg-gray-50 rounded-xl border border-gray-200 hover:bg-gray-100 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-colors text-xs font-semibold uppercase tracking-wide text-slate-600 outline-none cursor-pointer"
                      >
                        <option value="all">Semua Status</option>
                        <option value="OPEN">Open</option>
                        <option value="ON PROGRESS">On Progress</option>
                        <option value="CLOSED">Closed</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden="true" />
                    </div>
                    <div className="relative min-w-0 w-full sm:min-w-[150px] sm:w-auto">
                      <AlertTriangle className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500 pointer-events-none" aria-hidden="true" />
                      <label htmlFor="severity-filter" className="sr-only">Filter Severity</label>
                      <select
                        id="severity-filter"
                        value={listSeverity}
                        onChange={(e) => setListSeverity(e.target.value)}
                        className="w-full h-12 pl-10 pr-8 appearance-none bg-gray-50 rounded-xl border border-gray-200 hover:bg-gray-100 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-colors text-xs font-semibold uppercase tracking-wide text-slate-600 outline-none cursor-pointer"
                      >
                        <option value="all">Semua Severity</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" aria-hidden="true" />
                    </div>
                    <button
                      onClick={refreshData}
                      disabled={refreshing}
                      aria-label="Refresh data"
                      className="h-12 w-full sm:w-12 lg:w-auto px-4 sm:px-3 lg:px-4 flex items-center justify-center gap-2 rounded-xl bg-gray-100 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed text-slate-600 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                    >
                      <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                      <span className="text-xs font-semibold sm:hidden lg:inline">
                        Refresh
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </PresentationSlide>

        {view === 'dashboard' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
            <div className="lg:col-span-2">
              <PresentationSlide className="!p-0 !min-h-0 !bg-transparent !shadow-none !border-0">
                <ResponsiveStatsGrid
                  stats={filteredStats}
                  onStatClick={handleStatClick}
                  compact
                />
              </PresentationSlide>
            </div>
            <div className="lg:col-span-3">
              <ReportsTableSection
                reports={filteredReports}
                dateRange={dateRange}
                onViewReport={setSelectedReport}
                drilldownUrl={drilldownUrl}
              />
            </div>
          </div>
        )}
        {view === 'reports' && (
          <div className="max-w-[1700px] mx-auto w-full">
            {/* AI Summary KPI Cards */}
            <div className="mb-6">
              <AISummaryKPICards showHeader={true} hideActionIntelligence={true} />
            </div>
            
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-2 w-2 rounded-full animate-pulse bg-emerald-500" />
                <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-[var(--text-muted)]">Daftar Laporan</h2>
              </div>
              <p className="text-xs font-bold text-[var(--text-muted)] bg-[var(--surface-3)] px-3 py-1 rounded-full uppercase tracking-tighter">
                {listReports.length} laporan
              </p>
            </div>
            <ReportsList
              reports={listReports.slice(0, visibleCount)}
              onReportClick={setSelectedReport}
              loading={loading || refreshing}
              disableAnimation={visibleCount > 150 || listReports.length > 150}
            />
            {listReports.length > visibleCount && (
              <div className="flex justify-center mt-6">
                <button
                  onClick={() => setVisibleCount((c) => Math.min(c + 300, listReports.length))}
                  className="px-6 py-3 rounded-2xl text-sm font-bold bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-[var(--text-primary)] border border-[var(--surface-4)] active:scale-95 transition-all"
                >
                  Tampilkan 300 lagi ({visibleCount}/{listReports.length})
                </button>
              </div>
            )}
          </div>
        )}

        {view === 'dashboard' && (
          <DeferredChartRegion>
            <ChartSection
              division={division}
              filteredReports={filteredReports}
              reports={reports}
              analytics={analytics}
              globalFilters={globalFilters}
              setGlobalFilters={setGlobalFilters}
              availableOptions={availableOptions}
              drilldownUrl={drilldownUrl}
              onDrilldown={(url) => router.push(url)}
            />
          </DeferredChartRegion>
        )}

        {division.code === 'OP' && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleScrollToTop}
              aria-label="Kembali ke bagian atas halaman"
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--surface-4)] bg-white px-5 py-3 text-sm font-bold text-[var(--text-primary)] shadow-sm transition-all hover:shadow-md hover:bg-[var(--surface-2)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <ChevronUp size={18} />
              <span>Kembali ke Atas</span>
            </button>
          </div>
        )}

        <DashboardLinkModals
          showOP={showOPDashboardModal}
          showService={showServiceDashboardModal}
          showOS={showOSDashboardModal}
          opLink={opDashboardLink}
          serviceLink={serviceDashboardLink}
          osLink={osDashboardLink}
          onOpLinkChange={setOpDashboardLink}
          onServiceLinkChange={setServiceDashboardLink}
          onOsLinkChange={setOsDashboardLink}
          onCloseOP={() => setShowOPDashboardModal(false)}
          onCloseService={() => setShowServiceDashboardModal(false)}
          onCloseOS={() => setShowOSDashboardModal(false)}
          onSaveOP={() => {
            try { localStorage.setItem('op_dashboard_link', opDashboardLink); } catch {}
            setShowOPDashboardModal(false);
          }}
          onSaveService={() => {
            try { localStorage.setItem('service_dashboard_link', serviceDashboardLink); } catch {}
            setShowServiceDashboardModal(false);
          }}
          onSaveOS={() => {
            try { localStorage.setItem('os_dashboard_link', osDashboardLink); } catch {}
            setShowOSDashboardModal(false);
          }}
          onResetOP={() => {
            const saved = typeof window !== 'undefined' ? localStorage.getItem('op_dashboard_link') : null;
            setOpDashboardLink(saved || getLinkUrl(externalLinks, 'op-initial-irregularity'));
          }}
          onResetService={() => {
            const saved = typeof window !== 'undefined' ? localStorage.getItem('service_dashboard_link') : null;
            setServiceDashboardLink(saved || getLinkUrl(externalLinks, 'service-dashboard-analyst'));
          }}
          onResetOS={() => {
            const saved = typeof window !== 'undefined' ? localStorage.getItem('os_dashboard_link') : null;
            setOsDashboardLink(saved || getLinkUrl(externalLinks, 'os-dashboard-analyst'));
          }}
        />

        <ReportDetailModal
          isOpen={!!selectedReport}
          onClose={() => setSelectedReport(null)}
          report={selectedReport}
          userRole={`DIVISI_${division.code}` as any}
        />

        <CustomerFeedbackFilterModal
          isOpen={showFilterModal}
          onClose={() => setShowFilterModal(false)}
          onApply={handleApplyFilter}
          loading={filterLoading}
          availableHubs={availableOptions.hubs}
          availableBranches={availableOptions.branches}
          availableAirlines={availableOptions.airlines}
          availableCategories={availableOptions.categories}
          existingFolders={existingFolders}
        />

      </div>
    </div>
  );
}
