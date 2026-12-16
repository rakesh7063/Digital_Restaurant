import { useCallback, useEffect, useRef, useState } from 'react';

export function playNotes(
  context: AudioContext,
  notes: number[],
  start: number,
) {
  notes.forEach((hz, index) => {
    const at = start + index * 0.16;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.14, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.26);
  });
  return start + notes.length * 0.16 + 0.15;
}
function preference(key: string) {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
}
export function useAudio(key: string) {
  const audio = useRef<AudioContext | null>(null);
  const end = useRef(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  function close() {
    const context = audio.current;
    audio.current = null;
    end.current = 0;
    if (context) {
      context.onstatechange = null;
      void context.close().catch(() => {});
    }
  }
  useEffect(() => close, []);
  const play = useCallback((notes: number[]) => {
    const context = audio.current;
    if (!context || context.state !== 'running') return;
    // Keep simultaneous events distinct without queuing a long backlog.
    if (end.current - context.currentTime > 2) return;
    end.current = playNotes(
      context,
      notes,
      Math.max(end.current, context.currentTime + 0.02),
    );
  }, []);
  async function enable(sample: boolean) {
    try {
      const context = audio.current ?? new AudioContext();
      audio.current = context;
      context.onstatechange = () => setReady(context.state === 'running');
      if (context.state !== 'running') await context.resume();
      if (audio.current !== context) return;
      setReady(context.state === 'running');
      setFailed(context.state !== 'running');
      if (sample) play([659, 880]);
    } catch {
      setFailed(true);
      setReady(false);
    }
  }
  useEffect(() => {
    if (!preference(key)) return;
    const unlock = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-sound]'))
        return;
      if (preference(key) && audio.current?.state !== 'running')
        void enable(false);
    };
    document.addEventListener('click', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('click', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, [key]);
  function toggle() {
    try {
      localStorage.setItem(key, ready ? 'off' : 'on');
    } catch {
      /* Storage may be disabled. */
    }
    if (ready) {
      close();
      setReady(false);
    } else void enable(true);
  }
  return { play, toggle, ready, failed };
}
