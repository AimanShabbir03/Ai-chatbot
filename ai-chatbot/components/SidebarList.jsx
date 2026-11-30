'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { TrashIcon } from './icons';

export default function SidebarList({ initial }) {
  const [items, setItems] = useState(initial);
  const pathname = usePathname();
  const router = useRouter();
  const activeId = pathname.startsWith('/chat/') ? pathname.split('/')[2] : null;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/conversations', { cache: 'no-store' });
      if (res.ok) setItems((await res.json()).conversations);
    } catch {}
  }, []);

  // ChatWindow fires this whenever a conversation is created or retitled
  useEffect(() => {
    window.addEventListener('chat:updated', refresh);
    return () => window.removeEventListener('chat:updated', refresh);
  }, [refresh]);

  async function remove(id) {
    setItems((list) => list.filter((c) => c.id !== id)); // optimistic
    if (id === activeId) router.push('/chat');
    const res = await fetch(`/api/conversations/${id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) refresh();
  }

  if (!items.length) {
    return <p className="side-empty">Your conversations will show up here.</p>;
  }

  return (
    <ul className="conv-list">
      {items.map((c) => (
        <li key={c.id} className="conv" data-active={c.id === activeId}>
          <Link href={`/chat/${c.id}`} className="conv-link">{c.title}</Link>
          <button className="conv-del" onClick={() => remove(c.id)} aria-label={`Delete ${c.title}`}>
            <TrashIcon />
          </button>
        </li>
      ))}
    </ul>
  );
}
