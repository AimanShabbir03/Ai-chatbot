'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MenuIcon } from './icons';

export default function ChatShell({ sidebar, user, children }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="shell" data-open={open}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <Link href="/chat" className="brand">Lumen</Link>
          <Link href="/chat" className="btn-new">New chat</Link>
        </div>
        <nav className="sidebar-scroll" aria-label="Conversations">{sidebar}</nav>
        <div className="sidebar-foot">
          {user}
          <span>Your account</span>
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} />
      <main className="main">
        <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open conversations">
          <MenuIcon />
        </button>
        {children}
      </main>
    </div>
  );
}
