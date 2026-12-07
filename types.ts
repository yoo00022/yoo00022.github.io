export interface KillRecord {
  id?: number;
  time: number;
  killerId: string;
}

export interface BossChannel {
  id: number;
  lastKillTime: number | null;
  lastKillerId: string | null;
  name: string;
  history: KillRecord[];
  supervisorIds?: string[]; // VúF˝ĘÄÂl
  lastAlertTime?: number | null; // VúFSćxńÔFL
  lastAlertUserId: string | null;
  isTimeInaccurate?: boolean; // VúFÔÂ\s
}

export interface TimerStatus {
  status: "IDLE" | "WAITING" | "WINDOW_OPEN" | "OVERDUE";
  color: string;
  label: string;
}

export const RESPAWN_CONFIG = {
  MIN_HOURS: 2,
  MAX_HOURS: 5,
};

export const ADMIN_PASSWORD = "bns888";
