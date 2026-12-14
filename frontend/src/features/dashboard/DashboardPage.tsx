import { Link } from "react-router-dom";
import { stages, stageLabels } from "../../shared/stages";
import { useDashboard } from "./api";
import "./dashboard.css";

export function DashboardPage() {
  const { result, retry } = useDashboard();
  const dashboard = result?.status === "ready" ? result.data : undefined;
  return <section className="dashboard-page">
    <h1>Dashboard</h1>
    {!result && <p role="status">Loading dashboard…</p>}
    {result?.status === "error" && <>
      <p role="alert">{result.error.message || "Could not load the dashboard."}</p>
      <button type="button" onClick={retry}>Retry</button>
    </>}
    {dashboard && <>
      <dl className="dashboard-totals">
        <div><dt>Customers</dt><dd>{dashboard.customerCount}</dd></div>
        <div><dt>Total leads</dt><dd>{dashboard.totalLeadCount}</dd></div>
        <div><dt>Open leads</dt><dd>{dashboard.openLeadCount}</dd></div>
      </dl>
      <section className="dashboard-stages" aria-labelledby="dashboard-stages-heading">
        <h2 id="dashboard-stages-heading">Leads by stage</h2>
        {dashboard.totalLeadCount === 0 && <p>Your pipeline is empty. {dashboard.customerCount === 0
          ? <Link to="/customers/new">Add your first customer</Link>
          : <Link to="/leads/new">Create your first lead</Link>}.</p>}
        <ul>{stages.map(stage =>
          <li key={stage}><Link to={"/leads?stage=" + stage}>
            <span>{stageLabels[stage]}</span>
            <strong>{dashboard.countsByStage[stage]}</strong>
          </Link></li>
        )}</ul>
      </section>
    </>}
  </section>;
}
