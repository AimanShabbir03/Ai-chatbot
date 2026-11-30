import { auth } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import { Conversation } from '@/lib/models';
import SidebarList from './SidebarList';

// Server Component: loads the sidebar list; the client component keeps it fresh.
export default async function ConversationList() {
  const { userId } = await auth();
  await connectDB();
  const docs = await Conversation.find({ userId }).sort({ lastMessageAt: -1 }).limit(100).lean();
  const initial = docs.map((d) => ({ id: String(d._id), title: d.title }));
  return <SidebarList initial={initial} />;
}
