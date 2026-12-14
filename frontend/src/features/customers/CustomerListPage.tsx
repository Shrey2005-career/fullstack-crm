import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { customerPath, listPath, pageSize, useCustomerResource, type Directory } from "./api";
import { LoadError } from "./LoadError";
import "./customers.css";

function directoryUrl(q: string, page = 1) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  return "/customers" + (params.size ? "?" + params : "");
}

function SearchForm({ query, onSearch }: { query: string; onSearch: (q: string) => void }) {
  const [draft, setDraft] = useState(query);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch(draft.trim());
  }
  return <form onSubmit={submit} role="search" className="customer-search">
    <label htmlFor="customer-query">Search by name, company, or email</label>
    <div className="customer-actions">
      <input id="customer-query" type="search" value={draft} onChange={event => setDraft(event.target.value)} />
      <button type="submit">Search</button>
      {query && <Link to="/customers">Clear search</Link>}
    </div>
  </form>;
}

export function CustomerListPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const q = params.get("q") ?? "";
  const rawPage = params.get("page") ?? "1";
  const n = Number(rawPage);
  const page = /^\d+$/.test(rawPage) && n > 0 && Number.isSafeInteger(n * pageSize) ? n : 1;
  const { result, retry } = useCustomerResource<Directory>(listPath(q, page));
  const directory = result?.status === "ready" ? result.data : undefined;
  const lastPage = Math.max(1, Math.ceil((directory?.total ?? 0) / pageSize));
  if (directory && page > lastPage) return <Navigate replace to={directoryUrl(q, lastPage)} state={location.state} />;

  return <section className="customer-page">
    <header className="customer-heading">
      <h1>Customer directory</h1>
      <Link className="customer-primary" to={"/customers/new" + location.search}>Add customer</Link>
    </header>
    {location.state?.customerNotice === "deleted" && <p role="status">Customer deleted.</p>}
    <SearchForm key={q} query={q} onSearch={value => setParams(value ? { q: value } : {})} />
    {!result && <p role="status">Loading customers…</p>}
    {result?.status === "error" && <LoadError error={result.error} retry={retry} />}
    {directory && (directory.total === 0
      ? <p role="status">{q ? "No customers match your search." : "Your directory is empty. Add your first customer to get started."}</p>
      : <>
        <div className="customer-table-container">
          <table>
            <caption>Showing {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + directory.items.length} of {directory.total} customers</caption>
            <thead><tr><th scope="col">Name</th><th scope="col">Company</th><th scope="col">Email</th></tr></thead>
            <tbody>{directory.items.map(customer =>
              <tr key={customer.id}>
                <th scope="row"><Link to={customerPath(customer.id) + location.search}>{customer.name}</Link></th>
                <td>{customer.company ?? "—"}</td><td>{customer.email ?? "—"}</td>
              </tr>)}</tbody>
          </table>
        </div>
        {lastPage > 1 && <nav aria-label="Customer pages" className="customer-actions customer-pagination">
          {page > 1 && <Link to={directoryUrl(q, page - 1)}>Previous page</Link>}
          <span>Page {page} of {lastPage}</span>
          {page < lastPage && <Link to={directoryUrl(q, page + 1)}>Next page</Link>}
        </nav>}
      </>)}
  </section>;
}
