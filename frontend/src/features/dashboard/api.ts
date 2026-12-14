import { useResource } from "../../shared/api/useResource";
import type { Stage } from "../../shared/stages";

type Dashboard = {
  customerCount: number;
  totalLeadCount: number;
  openLeadCount: number;
  countsByStage: Record<Stage, number>;
};

export function useDashboard() {
  return useResource<Dashboard>("/dashboard");
}
