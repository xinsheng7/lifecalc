export interface WorkVersion {
  id: string;
  version: string;
  releaseDate: string;
  notes: string;
}

export interface WorkLogState {
  entries: WorkVersion[];
}
