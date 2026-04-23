import { FC } from 'react';

interface ReportFilterBarProps {
  search: string;
  onSearch: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  severity: string;
  onSeverity: (v: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
}

export const ReportFilterBar: FC<ReportFilterBarProps> = ({
  search,
  onSearch,
  status,
  onStatus,
  severity,
  onSeverity,
  refreshing,
  onRefresh,
}) => {
  // TODO: Implement UI and logic, replace filter bar in dashboard with this component
  return (
    <div className="flex gap-2 items-center w-full">
      {/* Search, status, severity, refresh button, etc. */}
      {/* Implement actual UI during integration */}
    </div>
  );
};