'use client';

import dynamic from 'next/dynamic';
import { DIVISIONS } from '@/lib/constants/divisions';

const DivisionAnalystDashboard = dynamic(
    () => import('@/components/dashboard/DivisionAnalystDashboard').then(mod => ({ default: mod.DivisionAnalystDashboard })),
    {
        ssr: false,
        loading: () => (
            <div className="min-h-[80vh] flex items-center justify-center">
                <div className="space-y-6 text-center">
                    <div className="w-10 h-10 rounded-full border-4 animate-spin mx-auto" style={{ borderColor: 'var(--surface-4)', borderTopColor: 'var(--brand-primary)' }} />
                    <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>Memuat dashboard Analyst...</p>
                </div>
            </div>
        ),
    }
);

export default function AnalystDashboardOSStyle() {
    return <DivisionAnalystDashboard division={DIVISIONS.ANALYST} />;
}
