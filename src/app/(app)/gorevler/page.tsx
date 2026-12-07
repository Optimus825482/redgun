import type { Metadata } from "next";
import { TasksView } from "@/components/routines/tasks-view";

export const metadata: Metadata = { title: "Görevler" };

export default function TasksPage() {
  return <TasksView />;
}
