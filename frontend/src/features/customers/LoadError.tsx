import { Link, useLocation } from "react-router-dom";
import { ApiError } from "../../shared/api/client";

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  const { search } = useLocation();
  if (error instanceof ApiError && error.status === 404) {
    return <><p role="alert">Customer not found.</p><Link to={"/customers" + search}>Back to directory</Link></>;
  }
  return <><p role="alert">{error.message || "Could not load customer data."}</p><button onClick={retry}>Retry</button></>;
}
