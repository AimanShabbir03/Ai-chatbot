export function SidebarSkeleton() {
  return (
    <div className="skel-list" aria-busy="true" aria-label="Loading conversations">
      {[70, 90, 55, 80, 65].map((w, i) => (
        <div key={i} className="skel skel-line" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <section className="chat" aria-busy="true" aria-label="Loading conversation">
      <header className="chat-head">
        <div className="skel skel-line" style={{ width: 180 }} />
      </header>
      <div className="scroll">
        <div className="thread">
          <div className="skel skel-block user-skel" />
          <div className="skel skel-block" style={{ height: 96 }} />
          <div className="skel skel-block user-skel" style={{ width: '40%' }} />
          <div className="skel skel-block" style={{ height: 64 }} />
        </div>
      </div>
    </section>
  );
}
