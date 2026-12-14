import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { customerPath, deleteCustomer, useCustomerResource, type Customer } from "./api";
import { LoadError } from "./LoadError";

function CustomerRecord({ customer }: { customer: Customer }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function remove() {
    setError("");
    setPending(true);
    try {
      await deleteCustomer(customer.id);
      if (mounted.current) navigate("/customers" + location.search, { replace: true, state: { customerNotice: "deleted" } });
    } catch (reason) {
      if (mounted.current) {
        setError(reason instanceof Error ? reason.message : "Could not delete the customer.");
        setPending(false);
      }
    }
  }
  return <>
    <Link to={"/customers" + location.search}>Back to directory</Link>
    <header className="customer-heading">
      <h1>{customer.name}</h1>
      <Link className="customer-primary" to={customerPath(customer.id) + "/edit" + location.search}>Edit customer</Link>
    </header>
    {location.state?.customerNotice === "created" && <p role="status">Customer created.</p>}
    {location.state?.customerNotice === "updated" && <p role="status">Customer updated.</p>}
    <dl className="customer-record">
      <dt>Company</dt><dd>{customer.company ?? "—"}</dd>
      <dt>Email</dt><dd>{customer.email ?? "—"}</dd>
      <dt>Phone</dt><dd>{customer.phone ?? "—"}</dd>
    </dl>
    {confirming ? <section aria-labelledby="delete-prompt" className="customer-confirm">
      <h2 id="delete-prompt">Delete {customer.name}?</h2>
      <p>This permanently removes the customer from your directory.</p>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions">
        <button autoFocus disabled={pending} onClick={() => setConfirming(false)}>Cancel</button>
        <button className="customer-danger" disabled={pending} onClick={remove}>{pending ? "Deleting…" : "Confirm deletion"}</button>
      </div>
    </section> : <button className="customer-danger" onClick={() => { setConfirming(true); setError(""); }}>Delete customer</button>}
  </>;
}

export function CustomerDetailsPage() {
  const { customerId } = useParams();
  const { result, retry } = useCustomerResource<Customer>(customerPath(customerId!));
  return <section className="customer-page">
    {!result && <p role="status">Loading customer…</p>}
    {result?.status === "error" && <LoadError error={result.error} retry={retry} />}
    {result?.status === "ready" && <CustomerRecord key={result.data.id} customer={result.data} />}
  </section>;
}
