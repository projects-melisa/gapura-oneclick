'use client';

import { JoumpaDashboard } from '../../../../../components/dashboard/JoumpaDashboard';
import { AnalyticsSection, AnalyticsSourceStrip, AnalyticsUnavailable } from '@/components/dashboard/analytics-source-strip';
import { getShortcutSourceConfig } from '@/lib/op-shortcut-source-matrix';

const SOURCE_CONFIG = getShortcutSourceConfig('joumpa');

export default function OPJoumpa() {
  return (
    <div className="space-y-6 px-4 py-6 md:px-6">
      <AnalyticsSourceStrip
        title="Joumpa Handling"
        description="The Joumpa page still uses the dedicated JOUMPA_SHEET_ID dataset. The real dashboard is left intact, then AI status is confirmed as unavailable."
        realSource={SOURCE_CONFIG.realSource}
      />

      <AnalyticsSection
        title="Real Joumpa Data"
        description="The dashboard below still comes from route `/api/joumpa` and sheet `Form Responses 1`."
        variant="real"
      >
        <div className="-mx-5 -mb-5 mt-[-0.5rem] md:-mx-6 md:-mb-6">
          <JoumpaDashboard backPath="/dashboard/op" />
        </div>
      </AnalyticsSection>

      <AnalyticsSection
        title="AI Analytics"
        description="There is currently no specific AI endpoint for the Joumpa dataset, so this page remains real-data only."
        variant="ai"
      >
        <AnalyticsUnavailable
          title="AI insight not yet available"
          description="No AI endpoint specifically reads the Joumpa sheet, so this page still uses the real dashboard without an AI layer."
        />
      </AnalyticsSection>
    </div>
  );
}
