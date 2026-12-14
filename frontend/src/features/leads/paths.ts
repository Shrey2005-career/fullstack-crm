const pageSize = 25;

export function pipelinePage(raw: string | null) {
  const page = Number(raw);
  return /^\d+$/.test(raw ?? "") && page > 0 && Number.isSafeInteger(page * pageSize) ? page : 1;
}

function filters(stage: string, customerId: string) {
  const params = new URLSearchParams();
  if (stage) params.set("stage", stage);
  if (customerId) params.set("customerId", customerId);
  return params;
}

export function pipelinePath(stage: string, customerId: string, page = 1) {
  const params = filters(stage, customerId);
  if (page > 1) params.set("page", String(page));
  return "/leads" + (params.size ? "?" + params : "");
}

export function listLeadsPath(stage: string, customerId: string, page: number) {
  const params = filters(stage, customerId);
  params.set("limit", String(pageSize));
  params.set("offset", String((page - 1) * pageSize));
  return "/leads?" + params;
}

export { pageSize };
