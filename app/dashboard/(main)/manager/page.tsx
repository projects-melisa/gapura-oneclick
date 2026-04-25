'use client';

import { useMemo } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
    ResponsiveContainer, PieChart, Pie, Cell,
    AreaChart, Area,
} from 'recharts';
import {
    BarChart3, ShieldCheck, AlertTriangle, TrendingUp,
    MapPin, Activity,
} from 'lucide-react';
import { useAuthContext } from '@/lib/auth-context';
import { useData } from '@/lib/swr';

const COLORS = {
    primary: '#0072B2',
    secondary: '#E69300',
    tertiary: '#009E9D',
    accent: '#D55E00',
    purple: '#792F8E',
    yellow: '#F0E442',
    steel: '#6B7FAF',
    dark: '#0F4C5A',
};

const CATEGORY_COLORS: Record<string, string> = {
    'Irregularity': COLORS.secondary,
    'Complaint': COLORS.accent,
    'Compliment': COLORS.tertiary,
};

const SEVERITY_COLORS: Record<string, string> = {
    'CRITICAL': COLORS.accent,
    'HIGH': COLORS.secondary,
    'MEDIUM': COLORS.yellow,
    'LOW': COLORS.tertiary,
};

const STATUS_COLORS: Record<string, string> = {
    'Open': COLORS.secondary,
    'Closed': COLORS.tertiary,
};

interface DashboardData {
    station: { code: string; name: string };
    summary: { total: number; open: number; closed: number; resolutionRate: number };
    categoryDistribution: { name: string; value: number }[];
    severityDistribution: { name: string; value: number }[];
    areaDistribution: { name: string; value: number }[];
    topAirlines: { name: string; value: number }[];
    monthlyTrend: { month: string; total: number; Irregularity: number; Complaint: number; Compliment: number }[];
    statusDistribution: { name: string; value: number }[];
}

function KPICard({ label, value, subtitle, icon: Icon, color }: {
    label: string; value: string | number; subtitle?: string;
    icon: React.ElementType; color: string;
}) {
    return (
        <div className="bg-white rounded-[1.5rem] p-5 md:p-6 border border-gray-100 shadow-sm relative overflow-hidden group">
            <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl opacity-[0.07] transition-opacity duration-700 group-hover:opacity-[0.14]`}
                style={{ background: color }} />
            <div className="flex justify-between items-start relative z-10">
                <p className="text-[10px] font-mono font-bold tracking-[0.2em] uppercase" style={{ color: 'var(--text-secondary)' }}>
                    {label}
                </p>
                <div className="p-2.5 rounded-xl border border-gray-100" style={{ background: `${color}10` }}>
                    <Icon size={18} style={{ color }} />
                </div>
            </div>
            <div className="mt-5 relative z-10">
                <p className="text-4xl md:text-5xl font-display font-extrabold tracking-tighter" style={{ color: 'var(--text-primary)' }}>
                    {value}
                </p>
                {subtitle && (
                    <p className="text-xs font-medium mt-1.5" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>
                )}
            </div>
        </div>
    );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="bg-white rounded-[1.5rem] p-5 md:p-6 border border-gray-100 shadow-sm">
            <h3 className="text-xs font-display font-bold tracking-tight mb-4" style={{ color: 'var(--text-primary)' }}>
                {title}
            </h3>
            {children}
        </div>
    );
}

const PIE_COLORS = [COLORS.primary, COLORS.secondary, COLORS.tertiary, COLORS.accent, COLORS.purple, COLORS.steel, COLORS.dark, COLORS.yellow];

export default function ManagerDashboard() {
    const { user } = useAuthContext();
    const { data, isLoading } = useData<DashboardData>('/api/dashboard/manager-cabang');

    const stationName = useMemo(() => {
        if (!data) return user?.station?.name || '...';
        return data.station.name;
    }, [data, user]);

    const stationCode = useMemo(() => {
        if (!data) return user?.station?.code || '...';
        return data.station.code;
    }, [data, user]);

    if (isLoading || !data) {
        return (
            <div className="p-6 md:p-8 pb-24 space-y-6">
                <div className="space-y-2">
                    <div className="skeleton h-8 w-64" />
                    <div className="skeleton h-4 w-40" />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[...Array(4)].map((_, i) => <div key={i} className="skeleton h-36" />)}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[...Array(4)].map((_, i) => <div key={i} className="skeleton h-72" />)}
                </div>
            </div>
        );
    }

    const { summary, categoryDistribution, severityDistribution, areaDistribution, topAirlines, monthlyTrend, statusDistribution } = data;

    return (
        <div className="p-6 md:p-8 pb-24 space-y-6 stagger-children">

            <header className="animate-fade-in-up">
                <div className="flex items-center gap-2 mb-3">
                    <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--brand-primary)' }} />
                    <p className="text-[10px] font-mono font-bold tracking-[0.2em] uppercase" style={{ color: 'var(--brand-primary)' }}>
                        Operasional Bandara
                    </p>
                </div>
                <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight font-display" style={{ color: 'var(--text-primary)' }}>
                    Dashboard{' '}
                    <span className="bg-clip-text text-transparent" style={{
                        backgroundImage: `linear-gradient(to right, var(--brand-gradient-start), var(--brand-gradient-end))`
                    }}>
                        {stationCode}
                    </span>
                </h1>
                <div className="flex items-center gap-2 mt-2">
                    <MapPin size={14} style={{ color: 'var(--text-muted)' }} />
                    <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                        {stationName}
                    </p>
                </div>
            </header>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <KPICard
                    label="Total Laporan"
                    value={summary.total}
                    subtitle="Seluruh periode"
                    icon={BarChart3}
                    color={COLORS.primary}
                />
                <KPICard
                    label="Open"
                    value={summary.open}
                    subtitle="Belum diselesaikan"
                    icon={AlertTriangle}
                    color={COLORS.accent}
                />
                <KPICard
                    label="Closed"
                    value={summary.closed}
                    subtitle="Berhasil diselesaikan"
                    icon={ShieldCheck}
                    color={COLORS.tertiary}
                />
                <KPICard
                    label="Resolution"
                    value={`${summary.resolutionRate}%`}
                    subtitle="Tingkat penyelesaian"
                    icon={TrendingUp}
                    color={COLORS.purple}
                />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ChartCard title="Distribusi Kategori">
                    <div style={{ height: 260, width: '100%' }}>
                        {categoryDistribution.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={categoryDistribution}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={50}
                                        outerRadius={80}
                                        paddingAngle={3}
                                        dataKey="value"
                                        nameKey="name"
                                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                                    >
                                        {categoryDistribution.map((entry, i) => (
                                            <Cell key={i} fill={CATEGORY_COLORS[entry.name] || PIE_COLORS[i % PIE_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                    <Legend />
                                </PieChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 260 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>

                <ChartCard title="Distribusi Severity">
                    <div style={{ height: 260, width: '100%' }}>
                        {severityDistribution.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={severityDistribution} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" />
                                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" name="Jumlah" radius={[6, 6, 0, 0]}>
                                        {severityDistribution.map((entry, i) => (
                                            <Cell key={i} fill={SEVERITY_COLORS[entry.name] || PIE_COLORS[i]} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 260 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>

                <ChartCard title="Status Laporan">
                    <div style={{ height: 260, width: '100%' }}>
                        {statusDistribution.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={statusDistribution}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={50}
                                        outerRadius={80}
                                        paddingAngle={4}
                                        dataKey="value"
                                        nameKey="name"
                                        label={({ name, value }) => `${name}: ${value}`}
                                    >
                                        {statusDistribution.map((entry, i) => (
                                            <Cell key={i} fill={STATUS_COLORS[entry.name] || PIE_COLORS[i]} />
                                        ))}
                                    </Pie>
                                    <Tooltip />
                                    <Legend />
                                </PieChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 260 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ChartCard title="Tren Bulanan (12 Bulan Terakhir)">
                    <div style={{ height: 320, width: '100%' }}>
                        {monthlyTrend.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={monthlyTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                                    <defs>
                                        <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.15} />
                                            <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" />
                                    <XAxis dataKey="month" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" height={50} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <Tooltip />
                                    <Legend />
                                    <Area type="monotone" dataKey="total" name="Total" stroke={COLORS.primary} fill="url(#gradTotal)" strokeWidth={2.5} dot={{ r: 3 }} />
                                </AreaChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 320 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>

                <ChartCard title="Tren Bulanan per Kategori">
                    <div style={{ height: 320, width: '100%' }}>
                        {monthlyTrend.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={monthlyTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" />
                                    <XAxis dataKey="month" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" height={50} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <Tooltip />
                                    <Legend />
                                    <Bar dataKey="Irregularity" name="Irregularity" fill={COLORS.secondary} radius={[3, 3, 0, 0]} stackId="a" />
                                    <Bar dataKey="Complaint" name="Complaint" fill={COLORS.accent} radius={[3, 3, 0, 0]} stackId="a" />
                                    <Bar dataKey="Compliment" name="Compliment" fill={COLORS.tertiary} radius={[3, 3, 0, 0]} stackId="a" />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 320 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ChartCard title="Distribusi Area">
                    <div style={{ height: 280, width: '100%' }}>
                        {areaDistribution.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={areaDistribution} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" />
                                    <XAxis type="number" tick={{ fontSize: 11 }} />
                                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill={COLORS.primary} radius={[0, 6, 6, 0]} barSize={28}>
                                        {areaDistribution.map((_, i) => (
                                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 280 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>

                <ChartCard title="Top 10 Maskapai">
                    <div style={{ height: 280, width: '100%' }}>
                        {topAirlines.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={topAirlines} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" />
                                    <XAxis type="number" tick={{ fontSize: 11 }} />
                                    <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 10 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill={COLORS.secondary} radius={[0, 6, 6, 0]} barSize={22} />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div style={{ height: 280 }} className="flex items-center justify-center text-xs text-gray-400">Tidak ada data</div>
                        )}
                    </div>
                </ChartCard>
            </div>

            <div className="flex items-center gap-2 pt-2">
                <Activity size={12} style={{ color: 'var(--text-muted)' }} />
                <p className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                    Data dari reports_sync &bull; Scope: stasiun {stationCode}
                </p>
            </div>
        </div>
    );
}
