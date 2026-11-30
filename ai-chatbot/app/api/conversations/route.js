import { auth } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import { Conversation } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { userId } = await auth();
  if (!userId) return new Response('Unauthorized', { status: 401 });

  await connectDB();
  const docs = await Conversation.find({ userId }).sort({ lastMessageAt: -1 }).limit(100).lean();
  return Response.json({
    conversations: docs.map((d) => ({ id: String(d._id), title: d.title })),
  });
}
