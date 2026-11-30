import mongoose from 'mongoose';
import { notFound } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import { Conversation, Message } from '@/lib/models';
import ChatWindow from './ChatWindow';

// React Server Component: reads history straight from MongoDB on the server.
export default async function ChatLoader({ conversationId }) {
  if (!conversationId) {
    return <ChatWindow initialMessages={[]} initialConversationId={null} title="New conversation" />;
  }

  const { userId } = await auth();
  if (!mongoose.isValidObjectId(conversationId)) notFound();

  await connectDB();
  const conv = await Conversation.findOne({ _id: conversationId, userId }).lean();
  if (!conv) notFound();

  const docs = await Message.find({ conversationId }).sort({ createdAt: 1, _id: 1 }).lean();
  const initialMessages = docs.map((m) => ({
    id: String(m._id),
    role: m.role,
    content: m.content,
    status: 'done',
  }));

  return (
    <ChatWindow
      key={conversationId}
      initialMessages={initialMessages}
      initialConversationId={conversationId}
      title={conv.title}
    />
  );
}
