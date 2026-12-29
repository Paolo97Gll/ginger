import type { CueKind } from './cues';

/** Frequency and length of each cue. The warning is lower and shorter than the contact beep. */
const SOUNDS: Record<CueKind, { hz: number; seconds: number }> = {
  contact: { hz: 880, seconds: 0.4 },
  warning: { hz: 587, seconds: 0.15 },
};

/**
 * Plays the cues with a Web Audio oscillator (no audio files). Browsers only start audio after a user gesture:
 * {@link Beeper.unlock} must be called from a tap handler.
 */
export class Beeper {
  #context: AudioContext | undefined;

  /** True when a cue would be heard. */
  get ready(): boolean {
    return this.#context?.state === 'running';
  }

  /** Creates (or resumes) the audio context; call it from a user gesture. Resolves false without Web Audio. */
  async unlock(): Promise<boolean> {
    try {
      const Context =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return false;
      this.#context ??= new Context();
      if (this.#context.state !== 'running') await this.#context.resume();
      return true;
    } catch {
      return false;
    }
  }

  /** Plays a cue; silent when the audio is not unlocked. */
  play(kind: CueKind): void {
    const context = this.#context;
    if (!context || context.state !== 'running') return;
    const { hz, seconds } = SOUNDS[kind];
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    oscillator.frequency.value = hz;
    // Short ramps avoid the clicks of an abrupt start and stop.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.4, start + 0.01);
    gain.gain.setValueAtTime(0.4, start + seconds - 0.03);
    gain.gain.linearRampToValueAtTime(0, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }

  /** Releases the audio hardware. */
  close(): void {
    void this.#context?.close().catch((): void => undefined);
    this.#context = undefined;
  }
}

/** Shared with the detail screen: the tap that opens the live screen is what unlocks the audio on touch devices. */
export const beeper = new Beeper();
