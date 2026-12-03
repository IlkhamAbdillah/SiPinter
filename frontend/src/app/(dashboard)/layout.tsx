import { redirect } from "next/navigation";
import { PageBackground } from "@/components/layout/page-background";
import { Sidebar } from "@/components/layout/sidebar";
import { getCurrentUser } from "@/features/auth/server/get-current-user";

// Redirects visitors without a valid session. This only controls navigation:
// every protected API endpoint checks the session and role itself.
export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <>
      <PageBackground />
      <div className="relative z-10 min-h-screen md:grid md:grid-cols-[220px_1fr]">
        <Sidebar user={user} />
        <main className="min-w-0 px-5 py-6 md:px-8 md:py-7">{children}</main>
      </div>
    </>
  );
}
