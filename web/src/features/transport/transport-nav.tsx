import { Link } from "@tanstack/react-router";

const pages = [
  { to: "/admin/transport", label: "Dashboard" },
  { to: "/admin/transport/requests", label: "Requests" },
  { to: "/admin/transport/assignment", label: "Assignment" },
  { to: "/admin/transport/drivers", label: "Drivers" },
] as const;

// Under the header of the transport pages, so staff can move between them.
export function TransportNav() {
  return (
    <nav aria-label="Transport pages" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b">
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          activeOptions={{ exact: true, includeSearch: false }}
          className="-mb-px border-b-2 border-transparent px-3 py-2 font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
