import { Link, useMatchRoute } from "@tanstack/react-router";
import {
  Building2Icon,
  CarIcon,
  ChevronsUpDownIcon,
  LogOutIcon,
  LuggageIcon,
  PercentIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { staffRoleLabel } from "@/features/admin-users/labels";
import { useSignOut } from "@/features/auth/use-sign-out";
import type { SessionUser } from "@/lib/auth";

// "Tamika Rolle" becomes "TR".
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2 py-2">
      <BrandMark />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-sidebar-accent-foreground">
          Ka'Mello Escapes
        </span>
        <span className="text-xs text-sidebar-muted-foreground">Admin</span>
      </div>
    </div>
  );
}

function UserMenu({ user }: { user: SessionUser }) {
  const signOut = useSignOut("staff");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
        <Avatar className="size-8">
          <AvatarFallback className="bg-sidebar-accent text-sidebar-primary">
            {initials(user.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate font-medium text-sidebar-accent-foreground">{user.name}</span>
          <span className="truncate text-xs text-sidebar-muted-foreground">
            {staffRoleLabel[user.role]}
          </span>
        </div>
        <ChevronsUpDownIcon className="text-sidebar-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Signed-in staff layout: black sidebar on wide screens, a top bar with a menu button on phones.
export function AdminShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  const matchRoute = useMatchRoute();
  return (
    <SidebarProvider>
      <Sidebar collapsible="offcanvas">
        <SidebarHeader className="border-b border-sidebar-border">
          <Brand />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/clients", fuzzy: true }))}
                    render={<Link to="/admin/clients" />}
                  >
                    <UsersIcon />
                    Clients
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/bookings", fuzzy: true }))}
                    render={<Link to="/admin/bookings" />}
                  >
                    <LuggageIcon />
                    Bookings
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/transport", fuzzy: true }))}
                    render={<Link to="/admin/transport" />}
                  >
                    <CarIcon />
                    Transportation
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/suppliers", fuzzy: true }))}
                    render={<Link to="/admin/suppliers" />}
                  >
                    <Building2Icon />
                    Suppliers
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/commission", fuzzy: true }))}
                    render={<Link to="/admin/commission" />}
                  >
                    <PercentIcon />
                    Commission
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          {/* Only privileged admins manage access (Handover §1 "Roles"). */}
          {user.role === "owner" && (
            <SidebarGroup>
              <SidebarGroupLabel>Settings</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive={Boolean(matchRoute({ to: "/admin/settings/access" }))}
                      render={<Link to="/admin/settings/access" />}
                    >
                      <ShieldCheckIcon />
                      Admin access
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>
        <SidebarFooter className="border-t border-sidebar-border">
          <SidebarMenu>
            <SidebarMenuItem>
              <UserMenu user={user} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      {/* min-w-0 lets a wide table scroll inside its own box instead of widening the page. */}
      <SidebarInset className="min-w-0">
        <header className="flex h-14 items-center gap-3 border-b bg-card px-4 md:hidden">
          <SidebarTrigger />
          <span className="font-semibold">Ka'Mello Escapes</span>
        </header>
        {/* SidebarInset is already the page's <main>; a second one would confuse screen readers. */}
        {/* Centered and capped: tables and figures get hard to scan when stretched across very wide screens. */}
        <div className="mx-auto w-full max-w-[1600px] px-4 py-6 md:px-8 md:py-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
