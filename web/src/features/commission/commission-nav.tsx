import { Link } from "@tanstack/react-router";

const pages = [
  { to: "/admin/commission", label: "Dashboard" },
  { to: "/admin/commission/records", label: "Records" },
  { to: "/admin/commission/rules", label: "Rules" },
] as const;

// Under the header of A25, A27 and A26, so staff can move between the three.
export function CommissionNav() {
  return (
    <nav aria-label="Commission pages" className="-mt-2 mb-6 flex gap-1 border-b">
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          activeOptions={{ exact: true, includeSearch: false }}
          className="-mb-px border-b-2 border-transparent px-3 py-2 font-medium text-muted-foreground hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
