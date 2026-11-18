import "./customers.css";

type MockCustomer = {
  id: string;
  name: string;
  company: string;
  email: string;
};

const mockCustomers: MockCustomer[] = [
  { id: "c9700401-fc2a-4b6c-913c-448f65cd15a2", name: "Maya Shah", company: "Juniper Studio", email: "maya@example.com" },
  { id: "b7257a62-8bdb-4afe-9118-bf7ab0e655ab", name: "Leo Chen", company: "Harbor Supply", email: "leo@example.com" },
  { id: "edd0e754-0ec1-4db2-b288-1058d4b605ee", name: "Nora Ellis", company: "Alder Works", email: "nora@example.com" },
];

export function CustomerListPage() {
  return (
    <main className="customer-directory">
      <h1>Customer directory</h1>
      <div className="customer-table-container">
        <table>
          <caption>Mock customers ({mockCustomers.length})</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Company</th>
              <th scope="col">Email</th>
            </tr>
          </thead>
          <tbody>
            {mockCustomers.map((customer) => (
              <tr key={customer.id}>
                <th scope="row">{customer.name}</th>
                <td>{customer.company}</td>
                <td>{customer.email}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
