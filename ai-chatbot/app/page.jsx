import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect('/chat');

  return (
    <main className="landing">
      <div className="landing-copy">
        <p className="landing-brand">Lumen</p>
        <h1>Talk it through. Watch the answer arrive.</h1>
        <p className="landing-sub">
          A chat assistant that streams replies as they are written, listens when you speak,
          and remembers what you said earlier in the conversation.
        </p>
        <div className="landing-actions">
          <Link href="/sign-up" className="btn btn-primary">Create an account</Link>
          <Link href="/sign-in" className="btn btn-ghost">Sign in</Link>
        </div>
      </div>

      <div className="landing-demo" aria-hidden="true">
        <div className="demo-user">Plan a 3-day trip to Hunza, I like quiet places.</div>
        <div className="demo-bot">
          <span className="demo-avatar">L</span>
          <p>
            Day 1: settle into Karimabad and walk up to Baltit Fort at sunset. Day 2: Attabad Lake
            by boat in the early morning, before the crowds<span className="caret" />
          </p>
        </div>
      </div>
    </main>
  );
}
