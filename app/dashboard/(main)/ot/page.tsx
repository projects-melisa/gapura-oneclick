import { DivisionDashboardClientLoader } from '@/components/dashboard/DivisionDashboardClientLoader';
import { DIVISIONS } from '@/lib/constants/divisions';

export default function OTDashboard() {
    return <DivisionDashboardClientLoader division={DIVISIONS.OT} />;
}
