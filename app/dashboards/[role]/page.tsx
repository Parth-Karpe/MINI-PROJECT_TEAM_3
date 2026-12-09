import { notFound } from "next/navigation";
import { RoleDashboard } from "@/components/RoleDashboard";
import { isRole } from "@/lib/publishedTimetable";
export default async function DashboardPage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  return <RoleDashboard role={role} />;
}
