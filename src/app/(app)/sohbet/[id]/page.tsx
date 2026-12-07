import { ConversationLoader } from "@/components/chat/conversation-loader";

export default async function ConversationPage({ params }: PageProps<"/sohbet/[id]">) {
  const { id } = await params;
  return <ConversationLoader key={id} id={id} />;
}
