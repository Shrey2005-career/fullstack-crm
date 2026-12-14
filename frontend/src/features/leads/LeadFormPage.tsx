import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { listPath, pageSize, type Directory } from "../customers/api";
import { ApiError } from "../../shared/api/client";
import { useResource } from "../../shared/api/useResource";
import { stages, stageLabels, type Stage } from "../../shared/stages";
import { leadPath, saveLead, type Lead } from "./api";

type Contact = { id: string; name: string };

function CustomerPicker({ selected, onChange, error }: {
  selected?: Contact; onChange: (customer?: Contact) => void; error?: string;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { result, retry } = useResource<Directory>(listPath(query.trim(), page));
  const data = result?.status === "ready" ? result.data : undefined;
  const choices = data?.items ?? [];
  return <div className="customer-field">
    <label htmlFor="search-customers">Search customers</label>
    <input type="search" id="search-customers" value={query}
      onChange={event => { setQuery(event.target.value); setPage(1); }} />
    {!result && <p role="status">Loading customers…</p>}
    {result?.status === "error" && <p role="alert">{result.error.message} <button type="button" onClick={retry}>Retry</button></p>}
    {data?.total === 0 && (query.trim() ? <p role="status">No matching customers.</p>
      : <p><Link to="/customers/new">Add your first customer</Link></p>)}
    <label htmlFor="lead-customer">Customer (required)</label>
    <select id="lead-customer" value={selected?.id ?? ""} required aria-invalid={!!error}
      onChange={event => onChange(choices.find(item => item.id === event.target.value))}>
      <option value="">Choose a customer</option>
      {selected && !choices.some(item => item.id === selected.id) && <option value={selected.id}>{selected.name}</option>}
      {choices.map(item => <option value={item.id} key={item.id}>{item.name}{item.company ? " — " + item.company : ""}</option>)}
    </select>
    {error && <span role="alert">{error}</span>}
    {data && (page > 1 || data.total > pageSize) && <div className="customer-actions">
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous customers</button>
      <button type="button" disabled={page * pageSize >= data.total} onClick={() => setPage(page + 1)}>Next customers</button>
    </div>}
  </div>;
}

function LeadForm({ lead }: { lead?: Lead }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [title, setTitle] = useState(lead?.title ?? "");
  const [customer, setCustomer] = useState<Contact | undefined>(lead && { id: lead.customerId, name: lead.customerName });
  const [stage, setStage] = useState<Stage>(lead?.stage ?? "new");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!customer || !title.trim()) {
      setErrors({ title: title.trim() ? "" : "Enter a lead title.", customerId: customer ? "" : "Select a customer." });
      return;
    }
    const changes = {
      ...(title.trim() !== lead?.title && { title: title.trim() }),
      ...(customer.id !== lead?.customerId && { customerId: customer.id }),
      ...(lead && stage !== lead.stage && { stage }),
    };
    if (!Object.keys(changes).length) {
      navigate("/leads" + search, { replace: true });
      return;
    }
    setPending(true);
    setErrors({});
    try {
      await saveLead(lead?.id, changes);
      if (mounted.current) navigate("/leads" + (lead ? search : ""), {
        replace: true, state: { leadNotice: lead ? "updated" : "created" },
      });
    } catch (error) {
      setErrors(error instanceof ApiError && error.fields ? error.fields :
        { form: error instanceof Error ? error.message : "Could not save the lead." });
      setPending(false);
    }
  }

  return <form className="customer-form" onSubmit={submit} noValidate>
    <fieldset disabled={pending}>
      <div className="customer-field">
        <label htmlFor="lead-title">Title (required)</label>
        <input id="lead-title" required value={title} aria-invalid={!!errors.title} onChange={event => setTitle(event.target.value)} />
        {errors.title && <span role="alert">{errors.title}</span>}
      </div>
      <CustomerPicker selected={customer} onChange={setCustomer} error={errors.customerId} />
      {lead ? <div className="customer-field"><label htmlFor="lead-stage">Stage</label>
        <select id="lead-stage" value={stage} onChange={event => setStage(event.target.value as Stage)}>
          {stages.map(value => <option value={value} key={value}>{stageLabels[value]}</option>)}
        </select></div> : <p>Stage: New</p>}
      {errors.form && <p role="alert">{errors.form}</p>}
      <button className="customer-primary" type="submit">{pending ? "Saving…" : "Save lead"}</button>
    </fieldset>
  </form>;
}

function EditLead({ id }: { id: string }) {
  const { result, retry } = useResource<Lead>(leadPath(id));
  if (!result) return <p role="status">Loading lead…</p>;
  if (result.status === "error") return <><p role="alert">{result.error.message}</p><button onClick={retry}>Retry</button></>;
  return <LeadForm key={id} lead={result.data} />;
}

export function LeadFormPage() {
  const { leadId } = useParams();
  const { search } = useLocation();
  return <section className="customer-page lead-page">
    <Link to={"/leads" + search}>Back to pipeline</Link>
    <h1>{leadId ? "Edit lead" : "Add lead"}</h1>
    {leadId ? <EditLead id={leadId} /> : <LeadForm />}
  </section>;
}
