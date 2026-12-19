// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Beeper } from '../../src/eclipses/live/beeper';

/** Minimal Web Audio fake: starts suspended, like browsers before a user gesture. */
function installAudio() {
  const oscillators: { frequency: { value: number }; start: ReturnType<typeof vi.fn> }[] = [];
  class FakeContext {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    resume = vi.fn(async () => {
      this.state = 'running';
    });
    close = vi.fn(async () => undefined);
    createGain() {
      const node = { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: () => node };
      return node;
    }
    createOscillator() {
      const node = { frequency: { value: 0 }, start: vi.fn(), stop: vi.fn(), connect: (next: unknown) => next };
      oscillators.push(node);
      return node;
    }
  }
  Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeContext });
  return oscillators;
}

describe('Beeper', () => {
  afterEach(() => Reflect.deleteProperty(window, 'AudioContext'));

  it('is silent until unlocked, then plays the cue frequencies', async () => {
    const oscillators = installAudio();
    const beeper = new Beeper();
    beeper.play('contact');
    expect(oscillators).toHaveLength(0);
    expect(await beeper.unlock()).toBe(true);
    beeper.play('contact');
    beeper.play('warning');
    expect(oscillators.map((o) => o.frequency.value)).toEqual([880, 587]);
    beeper.close();
    beeper.play('contact');
    expect(oscillators).toHaveLength(2);
  });

  it('reports a browser without Web Audio', async () => {
    expect(await new Beeper().unlock()).toBe(false);
  });
});
