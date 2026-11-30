import mongoose from 'mongoose';
import { auth } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import { Conversation, Message } from '@/lib/models';

export const dynamic = 'force-dynamic';

export async function DELETE(_req, { params }) {
  const { userId } = await auth();
  if (!userId) return new Response('Unauthorized', { status: 401 });

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return new Response('Bad request', { status: 400 });

  await connectDB();
  const conv = await Conversation.findOneAndDelete({ _id: id, userId });
  if (conv) await Message.deleteMany({ conversationId: id });
  return Response.json({ ok: true });
}
