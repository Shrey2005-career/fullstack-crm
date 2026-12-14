import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../shared/api/client";
import { customerPath, saveCustomer, useCustomerResource, type Contact, type Customer } from "./api";
import { LoadError } from "./LoadError";

const labels = { name: "Name", company: "Company", email: "Email", phone: "Phone" };
const fieldNames = Object.keys(labels) as (keyof Contact)[];

function ContactForm({ customer }: { customer?: Customer }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [draft, setDraft] = useState({
    name: customer?.name ?? "", company: customer?.company ?? "",
    email: customer?.email ?? "", phone: customer?.phone ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const cancelPath = (customer ? customerPath(customer.id) : "/customers") + search;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setErrors({});
    setMessage("");
    if (!draft.name.trim()) {
      setErrors({ name: "Enter a customer name." });
      event.currentTarget.querySelector("input")?.focus();
      return;
    }
    const contact: Partial<Contact> = {};
    for (const field of fieldNames) {
      const value = draft[field].trim();
      if (!customer || value !== (customer[field] ?? "")) {
        if (field === "name") contact.name = value;
        else contact[field] = value || null;
      }
    }
    if (customer && !Object.keys(contact).length) {
      navigate(cancelPath);
      return;
    }
    setPending(true);
    try {
      const saved = await saveCustomer(customer?.id, contact);
      if (mounted.current) navigate(customerPath(saved.id) + search, {
        replace: true, state: { customerNotice: customer ? "updated" : "created" },
      });
    } catch (reason) {
      if (mounted.current) {
        setErrors(reason instanceof ApiError ? reason.fields ?? {} : {});
        setMessage(reason instanceof Error ? reason.message : "Could not save the customer.");
        setPending(false);
      }
    }
  }
  return <>
    <Link to={cancelPath}>{customer ? "Back to customer" : "Back to directory"}</Link>
    <h1>{customer ? "Edit customer" : "Add customer"}</h1>
    <form className="customer-form" onSubmit={submit}>
      <fieldset disabled={pending}>
        <legend>Contact information</legend>
        {fieldNames.map(field => <div key={field} className="customer-field">
          <label htmlFor={"contact-" + field}>{labels[field]}{field === "name" ? " (required)" : ""}</label>
          <input id={"contact-" + field} name={field}
            type={field === "email" ? "email" : field === "phone" ? "tel" : "text"}
            required={field === "name"} value={draft[field]}
            aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? field + "-error" : undefined}
            onChange={event => {
              setDraft({ ...draft, [field]: event.target.value });
              if (errors[field]) setErrors({ ...errors, [field]: "" });
            }} />
          {errors[field] && <span id={field + "-error"} className="customer-field-error">{errors[field]}</span>}
        </div>)}
        {message && <p role="alert">{message}</p>}
        <div className="customer-actions">
          <button className="customer-primary" type="submit">{pending ? "Saving…" : "Save customer"}</button>
          <Link to={cancelPath}>Cancel</Link>
        </div>
      </fieldset>
    </form>
  </>;
}

function EditForm({ id }: { id: string }) {
  const { result, retry } = useCustomerResource<Customer>(customerPath(id));
  if (!result) return <p role="status">Loading customer…</p>;
  if (result.status === "error") return <LoadError error={result.error} retry={retry} />;
  return <ContactForm key={id} customer={result.data} />;
}

export function CustomerFormPage() {
  const { customerId } = useParams();
  return <section className="customer-page">{customerId ? <EditForm id={customerId} /> : <ContactForm />}</section>;
}
