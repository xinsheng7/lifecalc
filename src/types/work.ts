export type WorkProjectStatus = 'active' | 'on-hold' | 'done';

export interface WorkVersion {
  id: string;
  version: string;
  releaseDate: string;
  notes: string;
  projectId?: string;
}

export interface WorkProject {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  status?: WorkProjectStatus;
}

export interface WorkHoliday {
  id: string;
  date: string;
  name: string;
  usEasternDates: string;
  remarks: string;
  highlight?: boolean;
}

export interface WorkLeaveBalance {
  current: number;
  nextYear: number;
}

export interface WorkLeaveEntry {
  id: string;
  startDate: string;
  endDate: string;
  note: string;
}

export interface WorkLogState {
  entries: WorkVersion[];
  projects?: WorkProject[];
  holidays?: WorkHoliday[];
  leaveBalance?: WorkLeaveBalance;
  leaveEntries?: WorkLeaveEntry[];
}
