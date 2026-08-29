export interface ScenarioRecord<T> {
  id: string;
  name: string;
  updatedAt: string;
  state: T;
}

export interface ScenarioCollection<T> {
  activeId: string;
  items: Array<ScenarioRecord<T>>;
}
