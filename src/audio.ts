import { createAudio, type AudioManager } from '@pillowfort/web-kit/audio';

const TRACKS: Record<string, string> = {
  bgm: 'assets/audio/bgm_oshogatsu.mp3',
  slide: 'assets/audio/sfx_slide.wav',
  slap: 'assets/audio/sfx_slap.wav',
  foul: 'assets/audio/sfx_foul.wav',
  capture: 'assets/audio/sfx_capture.wav',
  cpuTake: 'assets/audio/sfx_cpu_take.wav',
  click: 'assets/audio/sfx_click.wav',
  roundStart: 'assets/audio/sfx_round_start.wav',
  fanfare: 'assets/audio/sfx_fanfare.wav',
};

export class KarutaAudio {
  private mgr: AudioManager;
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;
  private bgmWanted = false;

  constructor() {
    this.mgr = createAudio({
      bgmVolume: 0.38,
      sfxVolume: 0.85,
      muteStorageKey: 'shinshun_karuta_muted',
      defaultSfxMinGapMs: 45,
    });
  }

  public async unlockAndLoad(): Promise<void> {
    this.mgr.unlock();
    if (this.loaded) return;
    if (!this.loadingPromise) {
      this.loadingPromise = this.mgr
        .load(TRACKS)
        .then(() => {
          this.loaded = true;
          if (this.bgmWanted && !this.mgr.isMuted()) {
            this.mgr.playBgm('bgm', { loop: true, volume: 0.36, fadeMs: 600 });
          }
        })
        .catch(() => {
          // Graceful fallback if audio decode fails
        });
    }
    await this.loadingPromise;
  }

  public startBgm(): void {
    this.bgmWanted = true;
    this.mgr.unlock();
    if (this.loaded) {
      this.mgr.playBgm('bgm', { loop: true, volume: 0.36, fadeMs: 500 });
    } else {
      void this.unlockAndLoad();
    }
  }

  public stopBgm(): void {
    this.bgmWanted = false;
    this.mgr.stopBgm(400);
  }

  public playSlide(): void {
    this.mgr.playSfx('slide', { volume: 0.88, jitter: 0.06 });
  }

  public playSlap(): void {
    this.mgr.playSfx('slap', { volume: 0.92, jitter: 0.05 });
  }

  public playFoul(): void {
    this.mgr.playSfx('foul', { volume: 0.82, jitter: 0.03 });
  }

  public playCapture(): void {
    this.mgr.playSfx('capture', { volume: 0.85 });
  }

  public playCpuTake(): void {
    this.mgr.playSfx('cpuTake', { volume: 0.72 });
  }

  public playClick(): void {
    this.mgr.playSfx('click', { volume: 0.65, jitter: 0.04 });
  }

  public playRoundStart(): void {
    this.mgr.playSfx('roundStart', { volume: 0.75 });
  }

  public playFanfare(): void {
    this.mgr.playSfx('fanfare', { volume: 0.9 });
  }

  public isMuted(): boolean {
    return this.mgr.isMuted();
  }

  public toggleMute(): boolean {
    this.mgr.toggleMute();
    if (!this.mgr.isMuted() && this.bgmWanted && this.loaded) {
      this.mgr.playBgm('bgm', { loop: true, volume: 0.36, fadeMs: 300 });
    }
    return this.mgr.isMuted();
  }
}
