export { useResource as useCustomerResource } from "../../shared/api/useResource";
import { apiRequest } from "../../shared/api/client";

export type Customer = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
};
export type Contact = Pick<Customer, "name" | "company" | "email" | "phone">;
export type Directory = { items: Customer[]; total: number };
export const pageSize = 25;

export function listPath(q: string, page: number) {
  const params = new URLSearchParams({ limit: String(pageSize), offset: String((page - 1) * pageSize) });
  if (q) params.set("q", q);
  return "/customers?" + params;
}

export function customerPath(id: string) {
  return "/customers/" + encodeURIComponent(id);
}

export function saveCustomer(id: string | undefined, contact: Partial<Contact>) {
  return apiRequest<Customer>(id ? customerPath(id) : "/customers", {
    method: id ? "PATCH" : "POST", body: JSON.stringify(contact),
  });
}

export function deleteCustomer(id: string) {
  return apiRequest<void>(customerPath(id), { method: "DELETE" });
}
