import type { Metadata } from "next";
import { IncidentsBrowser } from "@/components/incidents/incidents-browser";

export const metadata: Metadata = { title: "Arıza Kayıtları" };

export default function IncidentsPage() {
  return <IncidentsBrowser />;
}
