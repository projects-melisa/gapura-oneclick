import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

export interface DivisionShortcutConfig {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  colorScheme: 'amber' | 'rose' | 'emerald' | 'cyan' | 'fuchsia' | 'blue' | 'purple' | 'teal';
  badge?: ReactNode;
}

// Example: You will need to fill in the correct icons and onClick handlers in the dashboard file.
export const OP_SHORTCUTS: Omit<DivisionShortcutConfig, 'onClick'>[] = [
  {
    label: 'Complaint per Category',
    icon: null, // Fill in icon in usage
    colorScheme: 'amber',
  },
  {
    label: 'Root Cause Dominan',
    icon: null,
    colorScheme: 'purple',
  },
  {
    label: 'Joumpa Handling',
    icon: null,
    colorScheme: 'blue',
  },
  {
    label: 'GSE Dashboard',
    icon: null,
    colorScheme: 'emerald',
    badge: 'OT',
  },
  {
    label: 'Monitoring Efektivitas',
    icon: null,
    colorScheme: 'emerald',
    badge: 'UQ',
  },
  {
    label: 'Monitoring Kesesuaian Standar',
    icon: null,
    colorScheme: 'purple',
    badge: 'UQ',
  },
];

// Repeat for OS, OT, UQ as needed.
