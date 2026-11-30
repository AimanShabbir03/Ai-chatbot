'use client';

import { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { CopyIcon, SpeakerIcon } from './icons';
import { speak, stopSpeaking } from '@/lib/voice';

function MessageBubble({ message, onRetry }) {
  const { role, content, status, error, stopped } = message;
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  if (role === 'user') {
    return (
      <div className="msg user" data-status={status}>
        <div className="bubble">{content}</div>
        {status === 'sending' && <span className="meta">Sending</span>}
        {status === 'failed' && <span className="meta meta-err">Not sent</span>}
      </div>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  function toggleSpeak() {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
    } else {
      setSpeaking(true);
      speak(content, { onEnd: () => setSpeaking(false) });
    }
  }

  return (
    <div className="msg bot">
      <div className="avatar" aria-hidden="true">L</div>
      <div className="body">
        {content ? (
          <div className="md">
            <ReactMarkdown>{content}</ReactMarkdown>
            {status === 'streaming' && <span className="caret" />}
          </div>
        ) : status === 'streaming' ? (
          <div className="dots" aria-label="Lumen is thinking"><i /><i /><i /></div>
        ) : null}

        {status === 'error' && (
          <div className="err" role="alert">
            <span>{error}</span>
            <button onClick={() => onRetry(message.id)}>Retry</button>
          </div>
        )}
        {stopped && <span className="meta">Stopped</span>}

        {status === 'done' && content && (
          <div className="actions">
            <button onClick={copy} aria-label="Copy reply"><CopyIcon /> {copied ? 'Copied' : 'Copy'}</button>
            <button onClick={toggleSpeak} aria-label="Read reply aloud" data-on={speaking}>
              <SpeakerIcon /> {speaking ? 'Stop' : 'Listen'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(MessageBubble);
