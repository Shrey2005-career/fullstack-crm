import { Link, Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom";
import { AuthPage, AuthProvider, LogoutButton, RequireAuth, useAuth } from "../features/auth";
import { CustomerDetailsPage, CustomerFormPage, CustomerListPage } from "../features/customers";
import { DashboardPage } from "../features/dashboard";
import { LeadFormPage, PipelinePage } from "../features/leads";

function AppShell() {
  const { user } = useAuth();
  return <>
    <header className="app-header">
      <div className="app-bar">
        <Link className="app-brand" to="/dashboard" aria-label="CRM home">CRM</Link>
        <nav aria-label="Primary">
          <NavLink to="/dashboard">Dashboard</NavLink>
          <NavLink to="/customers">Customers</NavLink>
          <NavLink to="/leads">Pipeline</NavLink>
        </nav>
        <span className="app-account">{user?.email}</span>
        <LogoutButton />
      </div>
    </header>
    <main><Outlet /></main>
  </>;
}

export function App() {
  return <AuthProvider><Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route element={<RequireAuth />}><Route element={<AppShell />}>
      <Route index element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/leads" element={<PipelinePage />} />
      <Route path="/leads/new" element={<LeadFormPage key="new" />} />
      <Route path="/leads/:leadId/edit" element={<LeadFormPage key="edit" />} />
      <Route path="/customers" element={<CustomerListPage />} />
      <Route path="/customers/new" element={<CustomerFormPage key="new" />} />
      <Route path="/customers/:customerId" element={<CustomerDetailsPage />} />
      <Route path="/customers/:customerId/edit" element={<CustomerFormPage key="edit" />} />
      <Route path="*" element={<section className="app-fallback"><h1>Page not found</h1><Link to="/dashboard">Return to dashboard</Link></section>} />
    </Route></Route>
  </Routes></AuthProvider>;
}
