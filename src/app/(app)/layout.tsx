import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { APP_CONFIG } from "@/lib/config";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }

  return (
    <AppShell
      appName={APP_CONFIG.appName}
      user={ctx.user}
      workspace={ctx.workspace}
      role={ctx.role}
      workspaces={ctx.memberships}
    >
      {children}
    </AppShell>
  );
}
