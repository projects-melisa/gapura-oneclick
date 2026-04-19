import { DivisionAnalystDashboard } from '@/components/dashboard/DivisionAnalystDashboard';
import { DIVISIONS } from '@/lib/constants/divisions';

export default function AnalystPage() {
    return <DivisionAnalystDashboard division={DIVISIONS.ANALYST} />;
}
