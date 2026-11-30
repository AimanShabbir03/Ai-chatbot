import { Suspense } from 'react';
import ChatLoader from '@/components/ChatLoader';
import { ChatSkeleton } from '@/components/Skeletons';

// /chat       -> new conversation
// /chat/<id>  -> existing conversation (history streamed in via Suspense)
export default async function ChatPage({ params }) {
  const { id } = await params;
  const conversationId = id?.[0] ?? null;

  return (
    <Suspense key={conversationId ?? 'new'} fallback={<ChatSkeleton />}>
      <ChatLoader conversationId={conversationId} />
    </Suspense>
  );
}
