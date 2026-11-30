'use client';

import { useRef, useState } from 'react';
import { MicIcon, SendIcon, StopIcon } from './icons';

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return (
    ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
      MediaRecorder.isTypeSupported(t)
    ) || ''
  );
}

export default function Composer({ onSend, onStop, streaming, voiceMode }) {
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');

  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const areaRef = useRef(null);

  function resize() {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }

  function submit() {
    if (!text.trim() || streaming) return;
    onSend(text);
    setText('');
    requestAnimationFrame(resize);
  }

  async function transcribe(blob) {
    setTranscribing(true);
    setError('');
    try {
      const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      const form = new FormData();
      form.append('audio', blob, `voice.${ext}`);
      const res = await fetch('/api/transcribe', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Transcription failed.');
      if (!data.text) throw new Error('No speech detected. Try again.');

      if (voiceMode) onSend(data.text);
      else {
        setText((prev) => (prev ? `${prev} ${data.text}` : data.text));
        requestAnimationFrame(resize);
        areaRef.current?.focus();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setTranscribing(false);
    }
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) transcribe(blob);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      setError('Microphone access was blocked. Allow it in your browser settings and try again.');
    }
  }

  return (
    <div className="composer-wrap">
      {error && <p className="composer-error" role="alert">{error}</p>}
      <div className="composer">
        <textarea
          ref={areaRef}
          rows={1}
          value={text}
          placeholder={
            recording ? 'Listening... tap the microphone again to finish' :
            transcribing ? 'Transcribing...' : 'Message Lumen'
          }
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          aria-label="Message"
        />
        <button
          className="icon-btn"
          data-recording={recording}
          onClick={toggleRecording}
          disabled={transcribing}
          aria-label={recording ? 'Stop recording' : 'Record a voice message'}
          title={recording ? 'Stop recording' : 'Record a voice message'}
        >
          <MicIcon />
        </button>
        {streaming ? (
          <button className="icon-btn send" onClick={onStop} aria-label="Stop generating">
            <StopIcon />
          </button>
        ) : (
          <button className="icon-btn send" onClick={submit} disabled={!text.trim()} aria-label="Send message">
            <SendIcon />
          </button>
        )}
      </div>
      <p className="composer-hint">Enter to send, Shift+Enter for a new line.</p>
    </div>
  );
}
