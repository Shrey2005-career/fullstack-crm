import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useResource } from "../../shared/api/useResource";
import { stages, stageLabels, type Stage } from "../../shared/stages";
import { leadPath, saveLead, type Lead, type LeadList } from "./api";
import { listLeadsPath, pageSize, pipelinePage, pipelinePath } from "./paths";
import "./leads.css";

function LeadCard({ lead, search, onMoved }: { lead: Lead; search: string; onMoved: () => void }) {
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState("");

  async function move(stage: Stage) {
    setMoving(true);
    setError("");
    try {
      await saveLead(lead.id, { stage });
      onMoved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not move this lead.");
    } finally { setMoving(false); }
  }
  return <article className="lead-card">
    <h3><Link to={leadPath(lead.id) + "/edit" + search}>{lead.title}</Link></h3>
    <p>{lead.customerName}</p>
    <label>
      Stage
      <select aria-label={"Stage for " + lead.title} value={lead.stage} disabled={moving}
        onChange={event => void move(event.target.value as Stage)}>
        {stages.map(stage => <option key={stage} value={stage}>{stageLabels[stage]}</option>)}
      </select>
    </label>
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function PipelinePage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const stage = params.get("stage") ?? "";
  const customerId = params.get("customerId") ?? "";
  const page = pipelinePage(params.get("page"));
  const { result, retry } = useResource<LeadList>(listLeadsPath(stage, customerId, page));
  const [moveNotice, setMoveNotice] = useState("");
  const data = result?.status === "ready" ? result.data : undefined;
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  if (data && page > lastPage) return <Navigate replace to={pipelinePath(stage, customerId, lastPage)} state={location.state} />;
  const notice = moveNotice || (location.state?.leadNotice === "created" ? "Lead created." :
    location.state?.leadNotice === "updated" ? "Lead updated." : "");
  return <section className="customer-page lead-page">
    <header className="customer-heading"><h1>Sales pipeline</h1>
      <Link className="customer-primary" to={"/leads/new" + location.search}>Add lead</Link>
    </header>
    <div className="customer-actions">
      <label>Filter by stage
        <select value={stage} onChange={event => { setMoveNotice(""); navigate(pipelinePath(event.target.value, customerId)); }}>
          <option value="">All stages</option>
          {stages.map(s => <option key={s} value={s}>{stageLabels[s]}</option>)}
        </select>
      </label>
      {(stage || customerId) && <Link to="/leads" onClick={() => setMoveNotice("")}>Clear filters</Link>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {!result && <p role="status">Loading leads…</p>}
    {result?.status === "error" && <><p role="alert">{result.error.message}</p><button onClick={retry}>Retry</button></>}
    {data && (data.total === 0 ? <p role="status">{stage || customerId ? "No leads match these filters." : "Your pipeline is empty."}</p> : <>
      <p>Showing {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + data.items.length} of {data.total} leads</p>
      <div className="lead-board">{stages.filter(s => !stage || stage === s).map(s => {
        const items = data.items.filter(lead => lead.stage === s);
        return <section className="lead-column" key={s} aria-label={stageLabels[s]}>
          <h2>{stageLabels[s]}</h2>
          {items.length === 0 && <p>No leads on this page.</p>}
          {items.map(lead => <LeadCard key={lead.id} lead={lead} search={location.search}
            onMoved={() => { setMoveNotice("Stage updated."); retry(); }} />)}
        </section>;
      })}</div>
      {lastPage > 1 && <nav className="customer-actions customer-pagination" aria-label="Pipeline pages">
        {page > 1 && <Link to={pipelinePath(stage, customerId, page - 1)}>Previous page</Link>}
        <span>Page {page} of {lastPage}</span>
        {page < lastPage && <Link to={pipelinePath(stage, customerId, page + 1)}>Next page</Link>}
      </nav>}
    </>)}
  </section>;
}
