/**
 * Reliable Japanese voice reader using Web Speech API (speechSynthesis, ja-JP).
 *
 * Mitigates well-known browser speechSynthesis bugs:
 * 1. Keeps strong references to active utterances so GC never kills them mid-speech.
 * 2. Cancels cleanly and waits a brief tick before speaking to prevent Chrome/Safari
 *    cancel-then-speak race drops.
 * 3. Runs a periodic resume() keep-alive to prevent Chrome's silent pause hang.
 * 4. Runs a start-detection retry and length-based completion watchdog so callbacks
 *    and game/UI state never stall even if onend/onerror fails to fire.
 * 5. Prefers local ja-JP voices over cloud voices that can stall offline.
 */
export interface SpeakOptions {
  rate?: number;
  pitch?: number;
  tag?: string;
  onFinish?: () => void;
}

export class KarutaSpeech {
  private enabled = true;
  private jaVoice: SpeechSynthesisVoice | null = null;
  private supported = false;
  private unlocked = false;

  // Strong reference & GC guard for active utterances
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private gcGuard = new Set<SpeechSynthesisUtterance>();

  private speakToken = 0;
  private currentTag: string | null = null;
  private speaking = false;
  private activeFinishCb: (() => void) | null = null;

  private delayTimer: number | null = null;
  private startWatchdogTimer: number | null = null;
  private keepAliveTimer: number | null = null;
  private completionWatchdogTimer: number | null = null;

  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    if (this.supported) {
      this.pickVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.pickVoice();
      });
    }
  }

  private pickVoice(): void {
    if (!this.supported) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;
      const isJaJp = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-') === 'ja-jp';
      const isJa = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().startsWith('ja');

      // Prefer localService ja-JP voices first (reliable offline & low latency)
      this.jaVoice =
        voices.find((v) => isJaJp(v) && v.localService) ??
        voices.find((v) => isJa(v) && v.localService) ??
        voices.find((v) => isJaJp(v)) ??
        voices.find((v) => isJa(v)) ??
        null;
    } catch {
      this.jaVoice = null;
    }
  }

  /**
   * Call inside a user gesture (click/tap) to wake up iOS/Chrome speechSynthesis
   * and refresh available Japanese voices.
   */
  public unlock(): void {
    if (!this.supported) return;
    this.pickVoice();
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      if (!this.unlocked) {
        this.unlocked = true;
        // Prime the engine gently on iOS/Chrome without audible output
        if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          const primer = new SpeechSynthesisUtterance('');
          primer.lang = 'ja-JP';
          primer.volume = 0;
          if (this.jaVoice) primer.voice = this.jaVoice;
          window.speechSynthesis.speak(primer);
        }
      }
    } catch {
      // Ignore browser unlock restrictions
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public getCurrentTag(): string | null {
    return this.speaking ? this.currentTag : null;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.cancel();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    if (this.enabled) {
      this.unlock();
    }
    return this.enabled;
  }

  private clearTimers(): void {
    if (this.delayTimer !== null) {
      window.clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
    if (this.startWatchdogTimer !== null) {
      window.clearTimeout(this.startWatchdogTimer);
      this.startWatchdogTimer = null;
    }
    if (this.keepAliveTimer !== null) {
      window.clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    if (this.completionWatchdogTimer !== null) {
      window.clearTimeout(this.completionWatchdogTimer);
      this.completionWatchdogTimer = null;
    }
  }

  private finalizeSpeech(token: number, invokeCallback: boolean): void {
    if (token !== this.speakToken) return;
    this.clearTimers();
    if (this.activeUtterance) {
      this.gcGuard.delete(this.activeUtterance);
      this.activeUtterance = null;
    }
    this.speaking = false;
    this.currentTag = null;
    const cb = this.activeFinishCb;
    this.activeFinishCb = null;
    if (invokeCallback && cb) {
      try {
        cb();
      } catch {
        // Never allow UI callback errors to break speech cleanup
      }
    }
  }

  public cancel(): void {
    this.speakToken += 1;
    this.clearTimers();
    if (this.activeUtterance) {
      this.gcGuard.delete(this.activeUtterance);
      this.activeUtterance = null;
    }
    this.speaking = false;
    this.currentTag = null;
    const cb = this.activeFinishCb;
    this.activeFinishCb = null;

    if (this.supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors in restricted browsers
      }
    }
    if (cb) {
      try {
        cb();
      } catch {
        // Ignore callback errors
      }
    }
  }

  public speak(text: string, rateOrOpts: number | SpeakOptions = 0.92, pitchArg = 1.0): void {
    const opts: SpeakOptions =
      typeof rateOrOpts === 'number'
        ? { rate: rateOrOpts, pitch: pitchArg }
        : rateOrOpts;
    const rate = opts.rate ?? 0.92;
    const pitch = opts.pitch ?? 1.0;
    const tag = opts.tag ?? null;
    const onFinish = opts.onFinish ?? null;

    const cleanText = text.trim();
    if (!this.enabled || !this.supported || !cleanText) {
      if (onFinish) {
        try {
          onFinish();
        } catch {
          // Ignore
        }
      }
      return;
    }

    // Cancel any previous utterance cleanly and advance token
    this.cancel();
    const token = ++this.speakToken;
    this.speaking = true;
    this.currentTag = tag;
    this.activeFinishCb = onFinish;

    if (!this.jaVoice) {
      this.pickVoice();
    }

    // Short delay after cancel() avoids Chrome/Safari dropping the next utterance
    this.delayTimer = window.setTimeout(() => {
      this.delayTimer = null;
      if (token !== this.speakToken || !this.enabled) return;
      this.dispatchUtterance(cleanText, rate, pitch, token, 0);
    }, 55);
  }

  private dispatchUtterance(
    text: string,
    rate: number,
    pitch: number,
    token: number,
    attempt: number,
  ): void {
    if (token !== this.speakToken || !this.enabled || !this.supported) return;

    try {
      const synth = window.speechSynthesis;
      if (synth.paused) {
        synth.resume();
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      if (this.jaVoice) {
        utter.voice = this.jaVoice;
      }
      utter.rate = rate;
      utter.pitch = pitch;
      utter.volume = 0.96;

      // Retain strong references to prevent Chrome/Safari GC bug
      this.activeUtterance = utter;
      this.gcGuard.add(utter);

      let started = false;

      utter.onstart = () => {
        if (token !== this.speakToken) return;
        started = true;
        if (this.startWatchdogTimer !== null) {
          window.clearTimeout(this.startWatchdogTimer);
          this.startWatchdogTimer = null;
        }
      };

      utter.onend = () => {
        this.gcGuard.delete(utter);
        this.finalizeSpeech(token, true);
      };

      utter.onerror = (ev) => {
        this.gcGuard.delete(utter);
        // 'canceled' / 'interrupted' are expected when a newer speak() cancels this one
        const errCode = (ev as SpeechSynthesisErrorEvent)?.error;
        if (token !== this.speakToken) return;
        if (errCode !== 'canceled' && errCode !== 'interrupted' && attempt < 1) {
          // Retry once without explicit voice in case a specific voice failed
          this.jaVoice = null;
          this.clearTimers();
          try {
            synth.cancel();
          } catch {
            // Ignore
          }
          this.delayTimer = window.setTimeout(() => {
            this.delayTimer = null;
            this.dispatchUtterance(text, rate, pitch, token, attempt + 1);
          }, 80);
          return;
        }
        this.finalizeSpeech(token, true);
      };

      synth.speak(utter);
      // Extra resume nudge for Chrome/Android WebView where queue starts paused
      if (synth.paused) {
        synth.resume();
      }

      // Start watchdog: if onstart never fires within 1.3s, nudge resume or retry once
      this.startWatchdogTimer = window.setTimeout(() => {
        this.startWatchdogTimer = null;
        if (token !== this.speakToken || started || !this.enabled) return;
        try {
          if (synth.paused) {
            synth.resume();
          }
          if (!synth.speaking && attempt < 1) {
            synth.cancel();
            this.delayTimer = window.setTimeout(() => {
              this.delayTimer = null;
              this.dispatchUtterance(text, rate, pitch, token, attempt + 1);
            }, 80);
          }
        } catch {
          // Ignore
        }
      }, 1300);

      // Chrome 15-second pause keep-alive heartbeat
      this.keepAliveTimer = window.setInterval(() => {
        if (token !== this.speakToken) {
          this.clearTimers();
          return;
        }
        try {
          if (synth.paused) {
            synth.resume();
          }
        } catch {
          // Ignore
        }
      }, 2400);

      // Completion fallback watchdog based on Japanese character count + rate
      const expectedMs = Math.ceil((text.length / Math.max(2.2, rate * 3.8)) * 1000);
      const maxWaitMs = Math.max(5500, expectedMs + 4500);
      this.completionWatchdogTimer = window.setTimeout(() => {
        if (token !== this.speakToken) return;
        try {
          if (synth.speaking || synth.pending) {
            synth.cancel();
          }
        } catch {
          // Ignore
        }
        this.finalizeSpeech(token, true);
      }, maxWaitMs);
    } catch {
      this.finalizeSpeech(token, true);
    }
  }

  /**
   * Speak the full poem (kami-no-ku then pause then shimo-no-ku) at karuta chanting pace.
   */
  public readPoem(kamiReading: string, shimoReading: string, opts?: Pick<SpeakOptions, 'tag' | 'onFinish'>): void {
    this.speak(`${kamiReading}、${shimoReading}`, {
      rate: 0.86,
      pitch: 1.02,
      tag: opts?.tag,
      onFinish: opts?.onFinish,
    });
  }

  /**
   * Speak the 2nd half (下の句) and celebratory winner callout on capture.
   */
  public speakCaptureCallout(shimoReading: string, winnerName: string, isPlayer: boolean): void {
    const suffix = isPlayer ? `！お見事、${winnerName}の獲得！` : `！${winnerName}が取りました！`;
    this.speak(`${shimoReading}${suffix}`, { rate: 1.04, pitch: 1.08 });
  }
}
