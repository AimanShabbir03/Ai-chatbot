// Text-to-speech: OpenAI TTS via /api/speak, browser speechSynthesis as fallback.

let currentAudio = null;

export function stopSpeaking() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

function cleanForSpeech(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' code block. ')
    .replace(/[*_#`>~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

export async function speak(text, { onEnd } = {}) {
  stopSpeaking();
  const clean = cleanForSpeech(text);
  if (!clean) return onEnd?.();

  try {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
    });
    if (res.ok) {
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      currentAudio = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        currentAudio = null;
        onEnd?.();
      };
      await audio.play();
      return;
    }
  } catch {
    /* fall through to browser TTS */
  }

  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.onend = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
  } else {
    onEnd?.();
  }
}
