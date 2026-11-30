import { Suspense } from 'react';
import { UserButton } from '@clerk/nextjs';
import ChatShell from '@/components/ChatShell';
import ConversationList from '@/components/ConversationList';
import { SidebarSkeleton } from '@/components/Skeletons';

export default function ChatLayout({ children }) {
  return (
    <ChatShell
      sidebar={
        <Suspense fallback={<SidebarSkeleton />}>
          <ConversationList />
        </Suspense>
      }
      user={<UserButton />}
    >
      {children}
    </ChatShell>
  );
}
