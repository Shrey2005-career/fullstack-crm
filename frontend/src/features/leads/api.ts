import { apiRequest } from "../../shared/api/client";
import type { Stage } from "../../shared/stages";

export type Lead = {
  id: string;
  title: string;
  customerId: string;
  customerName: string;
  stage: Stage;
  createdAt: string;
  updatedAt: string;
};

type LeadChanges = Partial<Pick<Lead, "title" | "customerId" | "stage">>;
export type LeadList = { items: Lead[]; total: number };
export function leadPath(id: string) {
  return "/leads/" + encodeURIComponent(id);
}

export function saveLead(id: string | undefined, fields: LeadChanges) {
  return apiRequest<Lead>(id ? leadPath(id) : "/leads", {
    method: id ? "PATCH" : "POST", body: JSON.stringify(fields),
  });
}
