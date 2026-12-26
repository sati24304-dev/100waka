(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../tmp/pf-build-phaser-shim-4vOvqs/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-4vOvqs/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());

  // ../opt/pillowfort/web-kit/platform.ts
  var HOST_STORAGE_TIMEOUT_MS = 2e3;
  var timedOutStorages = /* @__PURE__ */ new WeakSet();
  function getPillowfort() {
    return globalThis.pillowfort;
  }
  function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
  function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
  function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
  async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
  async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }

  // ../opt/pillowfort/web-kit/audio.ts
  function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
  async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
  function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
  function createAudio(options = {}) {
    let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
    let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
    let muted = Boolean(options.muted ?? false);
    const muteStorageKey = options.muteStorageKey;
    const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
    const now = options.now ?? (() => performance.now());
    let ctx = null;
    let masterGain = null;
    let bgmGain = null;
    let sfxGain = null;
    let disposed = false;
    let muteExplicitlySet = false;
    const rawBytes = /* @__PURE__ */ new Map();
    const decoded = /* @__PURE__ */ new Map();
    const pendingLoads = /* @__PURE__ */ new Map();
    const registeredKeys = /* @__PURE__ */ new Set();
    const pendingDecodes = /* @__PURE__ */ new Map();
    const lastSfxAt = /* @__PURE__ */ new Map();
    let currentBgm = null;
    let pendingBgm = null;
    let loadingBgmKey = null;
    let bgmGeneration = 0;
    if (muteStorageKey) {
      void readSavedMute(muteStorageKey).then((saved) => {
        if (!disposed && !muteExplicitlySet && saved !== null) {
          muted = saved;
          syncGains();
        }
      });
    }
    function syncGains() {
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
      if (bgmGain) bgmGain.gain.value = bgmVolume;
      if (sfxGain) sfxGain.gain.value = sfxVolume;
    }
    function ensureContext() {
      if (disposed) return null;
      if (ctx) return ctx;
      const ctor = options.createContext ?? (() => {
        const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        return new AudioCtx();
      });
      try {
        ctx = ctor();
        masterGain = ctx.createGain();
        bgmGain = ctx.createGain();
        sfxGain = ctx.createGain();
        bgmGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);
        syncGains();
        return ctx;
      } catch {
        ctx = null;
        return null;
      }
    }
    async function fetchBytes(url) {
      try {
        const res = await fetch(String(url));
        if (!res.ok) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    }
    async function resolveBuffer(keyOrUrl) {
      if (disposed) return null;
      const cached = decoded.get(keyOrUrl);
      if (cached) return cached;
      const inflight = pendingDecodes.get(keyOrUrl);
      if (inflight) return inflight;
      const task = (async () => {
        try {
          const pendingLoad = pendingLoads.get(keyOrUrl);
          if (pendingLoad) {
            await pendingLoad;
            if (disposed) return null;
            const afterLoad = decoded.get(keyOrUrl);
            if (afterLoad) return afterLoad;
          }
          const audioCtx = ensureContext();
          if (!audioCtx) return null;
          let bytes = rawBytes.get(keyOrUrl);
          if (!bytes) {
            if (registeredKeys.has(keyOrUrl)) return null;
            const fetched = await fetchBytes(keyOrUrl);
            if (!fetched || disposed) return null;
            bytes = fetched;
          }
          const buf = await audioCtx.decodeAudioData(bytes.slice(0));
          if (disposed) return null;
          rawBytes.delete(keyOrUrl);
          decoded.set(keyOrUrl, buf);
          return buf;
        } catch {
          rawBytes.delete(keyOrUrl);
          return null;
        } finally {
          pendingDecodes.delete(keyOrUrl);
        }
      })();
      pendingDecodes.set(keyOrUrl, task);
      return task;
    }
    function stopBgm(fadeMs = 0) {
      bgmGeneration++;
      pendingBgm = null;
      loadingBgmKey = null;
      if (!currentBgm) return;
      const active = currentBgm;
      currentBgm = null;
      try {
        if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          active.gain.gain.cancelScheduledValues?.(t);
          active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
          active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1e3);
          active.source.stop(t + fadeMs / 1e3);
        } else {
          active.source.stop();
        }
      } catch {
      }
    }
    function startBgmNow(key, opts, gen) {
      loadingBgmKey = key;
      void resolveBuffer(key).then((buffer) => {
        if (gen === bgmGeneration && loadingBgmKey === key) {
          loadingBgmKey = null;
        }
        if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) {
          return;
        }
        if (ctx.state === "suspended") {
          pendingBgm = { key, opts };
          return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const targetVol = clamp01(opts.volume ?? 1);
        source.buffer = buffer;
        source.loop = opts.loop ?? true;
        source.connect(gain);
        gain.connect(bgmGain);
        const fadeMs = Math.max(0, opts.fadeMs ?? 0);
        if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime?.(0, t);
          gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1e3);
        } else {
          gain.gain.value = targetVol;
        }
        source.onended = () => {
          if (currentBgm?.source === source) {
            currentBgm = null;
          }
        };
        source.start();
        currentBgm = { key, source, gain };
      });
    }
    function playBgm(keyOrUrl, opts = {}) {
      if (disposed) return;
      if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
      stopBgm(opts.fadeMs ?? 0);
      const gen = ++bgmGeneration;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === "suspended") {
        pendingBgm = { key: keyOrUrl, opts };
        return;
      }
      startBgmNow(keyOrUrl, opts, gen);
    }
    async function unlock() {
      if (disposed) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch {
          return;
        }
      }
      if (audioCtx.state === "running") {
        abort.abort();
        if (pendingBgm && !disposed) {
          const { key, opts } = pendingBgm;
          pendingBgm = null;
          startBgmNow(key, opts, bgmGeneration);
        }
      }
    }
    const abort = new AbortController();
    const win = globalThis.window;
    if (win?.addEventListener) {
      const onGesture = () => {
        void unlock();
      };
      win.addEventListener("pointerdown", onGesture, { signal: abort.signal });
      win.addEventListener("keydown", onGesture, { signal: abort.signal });
    }
    return {
      get context() {
        return ctx;
      },
      get bgmGain() {
        return bgmGain;
      },
      get sfxGain() {
        return sfxGain;
      },
      unlock,
      async load(tracks) {
        if (disposed) return { loaded: [], failed: Object.keys(tracks) };
        const loaded = [];
        const failed = [];
        await Promise.all(
          Object.entries(tracks).map(([key, url]) => {
            registeredKeys.add(key);
            const task = (async () => {
              const bytes = await fetchBytes(url);
              if (!bytes || disposed) {
                failed.push(key);
                return;
              }
              if (ctx) {
                try {
                  const buf = await ctx.decodeAudioData(bytes.slice(0));
                  if (disposed) {
                    failed.push(key);
                    return;
                  }
                  decoded.set(key, buf);
                  loaded.push(key);
                  return;
                } catch {
                  failed.push(key);
                  return;
                }
              }
              rawBytes.set(key, bytes);
              loaded.push(key);
            })();
            const tracked = task.finally(() => {
              if (pendingLoads.get(key) === tracked) {
                pendingLoads.delete(key);
              }
            });
            pendingLoads.set(key, tracked);
            return tracked;
          })
        );
        return { loaded, failed };
      },
      playBgm,
      stopBgm,
      playSfx(keyOrUrl, opts = {}) {
        if (disposed || muted) return;
        const audioCtx = ensureContext();
        if (!audioCtx || audioCtx.state === "suspended" || !sfxGain) return;
        const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
        const t = now();
        const prev = lastSfxAt.get(keyOrUrl);
        if (minGap > 0 && prev !== void 0 && t - prev < minGap) return;
        lastSfxAt.set(keyOrUrl, t);
        void resolveBuffer(keyOrUrl).then((buffer) => {
          if (disposed || muted || !buffer || !ctx || !sfxGain) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buffer;
          const baseRate = opts.rate ?? 1;
          const jitter = opts.jitter ?? 0;
          if (source.playbackRate) {
            source.playbackRate.value = jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
          }
          gain.gain.value = clamp01(opts.volume ?? 1);
          source.connect(gain);
          gain.connect(sfxGain);
          source.start();
        });
      },
      setMuted(next) {
        muteExplicitlySet = true;
        muted = Boolean(next);
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      },
      toggleMute() {
        muteExplicitlySet = true;
        muted = !muted;
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
        return muted;
      },
      isMuted: () => muted,
      setBgmVolume(volume) {
        bgmVolume = clamp01(volume);
        syncGains();
      },
      setSfxVolume(volume) {
        sfxVolume = clamp01(volume);
        syncGains();
      },
      dispose() {
        disposed = true;
        stopBgm();
        abort.abort();
        const toClose = ctx;
        ctx = null;
        masterGain = null;
        bgmGain = null;
        sfxGain = null;
        void toClose?.close?.().catch(() => {
        });
      }
    };
  }

  // src/audio.ts
  var TRACKS = {
    bgm: "assets/audio/bgm_oshogatsu.mp3",
    slide: "assets/audio/sfx_slide.wav",
    slap: "assets/audio/sfx_slap.wav",
    foul: "assets/audio/sfx_foul.wav",
    capture: "assets/audio/sfx_capture.wav",
    cpuTake: "assets/audio/sfx_cpu_take.wav",
    click: "assets/audio/sfx_click.wav",
    roundStart: "assets/audio/sfx_round_start.wav",
    fanfare: "assets/audio/sfx_fanfare.wav"
  };
  var KarutaAudio = class {
    mgr;
    loaded = false;
    loadingPromise = null;
    bgmWanted = false;
    constructor() {
      this.mgr = createAudio({
        bgmVolume: 0.38,
        sfxVolume: 0.85,
        muteStorageKey: "shinshun_karuta_muted",
        defaultSfxMinGapMs: 45
      });
    }
    async unlockAndLoad() {
      this.mgr.unlock();
      if (this.loaded) return;
      if (!this.loadingPromise) {
        this.loadingPromise = this.mgr.load(TRACKS).then(() => {
          this.loaded = true;
          if (this.bgmWanted && !this.mgr.isMuted()) {
            this.mgr.playBgm("bgm", { loop: true, volume: 0.36, fadeMs: 600 });
          }
        }).catch(() => {
        });
      }
      await this.loadingPromise;
    }
    startBgm() {
      this.bgmWanted = true;
      this.mgr.unlock();
      if (this.loaded) {
        this.mgr.playBgm("bgm", { loop: true, volume: 0.36, fadeMs: 500 });
      } else {
        void this.unlockAndLoad();
      }
    }
    stopBgm() {
      this.bgmWanted = false;
      this.mgr.stopBgm(400);
    }
    playSlide() {
      this.mgr.playSfx("slide", { volume: 0.88, jitter: 0.06 });
    }
    playSlap() {
      this.mgr.playSfx("slap", { volume: 0.92, jitter: 0.05 });
    }
    playFoul() {
      this.mgr.playSfx("foul", { volume: 0.82, jitter: 0.03 });
    }
    playCapture() {
      this.mgr.playSfx("capture", { volume: 0.85 });
    }
    playCpuTake() {
      this.mgr.playSfx("cpuTake", { volume: 0.72 });
    }
    playClick() {
      this.mgr.playSfx("click", { volume: 0.65, jitter: 0.04 });
    }
    playRoundStart() {
      this.mgr.playSfx("roundStart", { volume: 0.75 });
    }
    playFanfare() {
      this.mgr.playSfx("fanfare", { volume: 0.9 });
    }
    isMuted() {
      return this.mgr.isMuted();
    }
    toggleMute() {
      this.mgr.toggleMute();
      if (!this.mgr.isMuted() && this.bgmWanted && this.loaded) {
        this.mgr.playBgm("bgm", { loop: true, volume: 0.36, fadeMs: 300 });
      }
      return this.mgr.isMuted();
    }
  };

  // src/speech.ts
  var KarutaSpeech = class {
    enabled = true;
    jaVoice = null;
    supported = false;
    unlocked = false;
    // Strong reference & GC guard for active utterances
    activeUtterance = null;
    gcGuard = /* @__PURE__ */ new Set();
    speakToken = 0;
    currentTag = null;
    speaking = false;
    activeFinishCb = null;
    delayTimer = null;
    startWatchdogTimer = null;
    keepAliveTimer = null;
    completionWatchdogTimer = null;
    constructor() {
      this.supported = typeof window !== "undefined" && "speechSynthesis" in window;
      if (this.supported) {
        this.pickVoice();
        window.speechSynthesis.addEventListener?.("voiceschanged", () => {
          this.pickVoice();
        });
      }
    }
    pickVoice() {
      if (!this.supported) return;
      try {
        const voices = window.speechSynthesis.getVoices();
        if (!voices || voices.length === 0) return;
        const isJaJp = (v) => v.lang.toLowerCase().replace("_", "-") === "ja-jp";
        const isJa = (v) => v.lang.toLowerCase().startsWith("ja");
        this.jaVoice = voices.find((v) => isJaJp(v) && v.localService) ?? voices.find((v) => isJa(v) && v.localService) ?? voices.find((v) => isJaJp(v)) ?? voices.find((v) => isJa(v)) ?? null;
      } catch {
        this.jaVoice = null;
      }
    }
    /**
     * Call inside a user gesture (click/tap) to wake up iOS/Chrome speechSynthesis
     * and refresh available Japanese voices.
     */
    unlock() {
      if (!this.supported) return;
      this.pickVoice();
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        if (!this.unlocked) {
          this.unlocked = true;
          if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            const primer = new SpeechSynthesisUtterance("");
            primer.lang = "ja-JP";
            primer.volume = 0;
            if (this.jaVoice) primer.voice = this.jaVoice;
            window.speechSynthesis.speak(primer);
          }
        }
      } catch {
      }
    }
    isEnabled() {
      return this.enabled;
    }
    isSpeaking() {
      return this.speaking;
    }
    getCurrentTag() {
      return this.speaking ? this.currentTag : null;
    }
    setEnabled(enabled) {
      this.enabled = enabled;
      if (!enabled) {
        this.cancel();
      }
    }
    toggle() {
      this.setEnabled(!this.enabled);
      if (this.enabled) {
        this.unlock();
      }
      return this.enabled;
    }
    clearTimers() {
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
    finalizeSpeech(token, invokeCallback) {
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
        }
      }
    }
    cancel() {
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
        }
      }
      if (cb) {
        try {
          cb();
        } catch {
        }
      }
    }
    speak(text, rateOrOpts = 0.92, pitchArg = 1) {
      const opts = typeof rateOrOpts === "number" ? { rate: rateOrOpts, pitch: pitchArg } : rateOrOpts;
      const rate = opts.rate ?? 0.92;
      const pitch = opts.pitch ?? 1;
      const tag = opts.tag ?? null;
      const onFinish = opts.onFinish ?? null;
      const cleanText = text.trim();
      if (!this.enabled || !this.supported || !cleanText) {
        if (onFinish) {
          try {
            onFinish();
          } catch {
          }
        }
        return;
      }
      this.cancel();
      const token = ++this.speakToken;
      this.speaking = true;
      this.currentTag = tag;
      this.activeFinishCb = onFinish;
      if (!this.jaVoice) {
        this.pickVoice();
      }
      this.delayTimer = window.setTimeout(() => {
        this.delayTimer = null;
        if (token !== this.speakToken || !this.enabled) return;
        this.dispatchUtterance(cleanText, rate, pitch, token, 0);
      }, 55);
    }
    dispatchUtterance(text, rate, pitch, token, attempt) {
      if (token !== this.speakToken || !this.enabled || !this.supported) return;
      try {
        const synth = window.speechSynthesis;
        if (synth.paused) {
          synth.resume();
        }
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "ja-JP";
        if (this.jaVoice) {
          utter.voice = this.jaVoice;
        }
        utter.rate = rate;
        utter.pitch = pitch;
        utter.volume = 0.96;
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
          const errCode = ev?.error;
          if (token !== this.speakToken) return;
          if (errCode !== "canceled" && errCode !== "interrupted" && attempt < 1) {
            this.jaVoice = null;
            this.clearTimers();
            try {
              synth.cancel();
            } catch {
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
        if (synth.paused) {
          synth.resume();
        }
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
          }
        }, 1300);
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
          }
        }, 2400);
        const expectedMs = Math.ceil(text.length / Math.max(2.2, rate * 3.8) * 1e3);
        const maxWaitMs = Math.max(5500, expectedMs + 4500);
        this.completionWatchdogTimer = window.setTimeout(() => {
          if (token !== this.speakToken) return;
          try {
            if (synth.speaking || synth.pending) {
              synth.cancel();
            }
          } catch {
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
    readPoem(kamiReading, shimoReading, opts) {
      this.speak(`${kamiReading}\u3001${shimoReading}`, {
        rate: 0.86,
        pitch: 1.02,
        tag: opts?.tag,
        onFinish: opts?.onFinish
      });
    }
    /**
     * Speak the 2nd half (下の句) and celebratory winner callout on capture.
     */
    speakCaptureCallout(shimoReading, winnerName, isPlayer) {
      const suffix = isPlayer ? `\uFF01\u304A\u898B\u4E8B\u3001${winnerName}\u306E\u7372\u5F97\uFF01` : `\uFF01${winnerName}\u304C\u53D6\u308A\u307E\u3057\u305F\uFF01`;
      this.speak(`${shimoReading}${suffix}`, { rate: 1.04, pitch: 1.08 });
    }
  };

  // src/karutaScene.ts
  var import_phaser = __toESM(require_phaser_global_shim());

  // src/poems.ts
  var HYAKUNIN_ISSHU = [
    {
      id: 1,
      poet: "\u5929\u667A\u5929\u7687",
      kami: "\u79CB\u306E\u7530\u306E \u304B\u308A\u307B\u306E\u5EB5\u306E \u82EB\u3092\u3042\u3089\u307F",
      kamiReading: "\u3042\u304D\u306E\u305F\u306E\u304B\u308A\u307B\u306E\u3044\u307B\u306E\u3068\u307E\u3092\u3042\u3089\u307F",
      shimo: "\u308F\u304C\u8863\u624B\u306F \u9732\u306B\u306C\u308C\u3064\u3064",
      shimoReading: "\u308F\u304C\u3053\u308D\u3082\u3067\u306F\u3064\u3086\u306B\u306C\u308C\u3064\u3064",
      shimoLines: ["\u308F\u304C\u3053\u308D\u3082", "\u3067\u306F\u3064\u3086\u306B", "\u306C\u308C\u3064\u3064"],
      kimariji: "\u3042\u304D\u306E",
      goro: "\u79CB\u306E\u308F\u304C\u8863\u3067\u306F",
      goroReading: "\u3042\u304D\u306E\u3000\u308F\u304C\u3053\u308D\u3082\u3067\u306F",
      artIndex: 0
    },
    {
      id: 2,
      poet: "\u6301\u7D71\u5929\u7687",
      kami: "\u6625\u3059\u304E\u3066 \u590F\u6765\u306B\u3051\u3089\u3057 \u767D\u5999\u306E",
      kamiReading: "\u306F\u308B\u3059\u304E\u3066\u306A\u3064\u304D\u306B\u3051\u3089\u3057\u3057\u308D\u305F\u3078\u306E",
      shimo: "\u8863\u307B\u3059\u3066\u3075 \u5929\u306E\u9999\u5177\u5C71",
      shimoReading: "\u3053\u308D\u3082\u307B\u3059\u3066\u3075\u3042\u307E\u306E\u304B\u3050\u3084\u307E",
      shimoLines: ["\u3053\u308D\u3082\u307B\u3059", "\u3066\u3075\u3042\u307E\u306E", "\u304B\u3050\u3084\u307E"],
      kimariji: "\u306F\u308B\u3059",
      goro: "\u6625\u904E\u304E\u3001\u8863\u5E72\u3059",
      goroReading: "\u306F\u308B\u3059\u304E\u3000\u3053\u308D\u3082\u307B\u3059",
      artIndex: 1
    },
    {
      id: 3,
      poet: "\u67FF\u672C\u4EBA\u9EBB\u5442",
      kami: "\u3042\u3057\u3073\u304D\u306E \u5C71\u9CE5\u306E\u5C3E\u306E \u3057\u3060\u308A\u5C3E\u306E",
      kamiReading: "\u3042\u3057\u3073\u304D\u306E\u3084\u307E\u3069\u308A\u306E\u304A\u306E\u3057\u3060\u308A\u304A\u306E",
      shimo: "\u306A\u304C\u306A\u304C\u3057\u591C\u3092 \u3072\u3068\u308A\u304B\u3082\u5BDD\u3080",
      shimoReading: "\u306A\u304C\u306A\u304C\u3057\u3088\u3092\u3072\u3068\u308A\u304B\u3082\u306D\u3080",
      shimoLines: ["\u306A\u304C\u306A\u304C\u3057", "\u3088\u3092\u3072\u3068\u308A", "\u304B\u3082\u306D\u3080"],
      kimariji: "\u3042\u3057",
      goro: "\u8DB3\u306A\u304C\u306A\u304C",
      goroReading: "\u3042\u3057\u3000\u306A\u304C\u306A\u304C",
      artIndex: 2
    },
    {
      id: 4,
      poet: "\u5C71\u90E8\u8D64\u4EBA",
      kami: "\u7530\u5B50\u306E\u6D66\u306B \u3046\u3061\u51FA\u3067\u3066\u307F\u308C\u3070 \u767D\u5999\u306E",
      kamiReading: "\u305F\u3054\u306E\u3046\u3089\u306B\u3046\u3061\u3044\u3067\u3066\u307F\u308C\u3070\u3057\u308D\u305F\u3078\u306E",
      shimo: "\u5BCC\u58EB\u306E\u9AD8\u5DBA\u306B \u96EA\u306F\u964D\u308A\u3064\u3064",
      shimoReading: "\u3075\u3058\u306E\u305F\u304B\u306D\u306B\u3086\u304D\u306F\u3075\u308A\u3064\u3064",
      shimoLines: ["\u3075\u3058\u306E\u305F\u304B", "\u306D\u306B\u3086\u304D\u306F", "\u3075\u308A\u3064\u3064"],
      kimariji: "\u305F\u3054",
      goro: "\u7530\u5B50\u306E\u5BCC\u58EB",
      goroReading: "\u305F\u3054\u306E\u3000\u3075\u3058",
      artIndex: 3
    },
    {
      id: 5,
      poet: "\u733F\u4E38\u5927\u592B",
      kami: "\u5965\u5C71\u306B \u7D05\u8449\u3075\u307F\u308F\u3051 \u9CF4\u304F\u9E7F\u306E",
      kamiReading: "\u304A\u304F\u3084\u307E\u306B\u3082\u307F\u3062\u3075\u307F\u308F\u3051\u306A\u304F\u3057\u304B\u306E",
      shimo: "\u58F0\u304D\u304F\u6642\u305E \u79CB\u306F\u304B\u306A\u3057\u304D",
      shimoReading: "\u3053\u3091\u304D\u304F\u3068\u304D\u305E\u3042\u304D\u306F\u304B\u306A\u3057\u304D",
      shimoLines: ["\u3053\u3091\u304D\u304F\u3068", "\u304D\u305E\u3042\u304D\u306F", "\u304B\u306A\u3057\u304D"],
      kimariji: "\u304A\u304F",
      goro: "\u7F6E\u304F\u58F0",
      goroReading: "\u304A\u304F\u3000\u3053\u3048",
      artIndex: 4
    },
    {
      id: 6,
      poet: "\u4E2D\u7D0D\u8A00\u5BB6\u6301",
      kami: "\u304B\u3055\u3055\u304E\u306E \u6E21\u305B\u308B\u6A4B\u306B \u304A\u304F\u971C\u306E",
      kamiReading: "\u304B\u3055\u3055\u304E\u306E\u308F\u305F\u305B\u308B\u306F\u3057\u306B\u304A\u304F\u3057\u3082\u306E",
      shimo: "\u767D\u304D\u3092\u307F\u308C\u3070 \u591C\u305E\u3075\u3051\u306B\u3051\u308B",
      shimoReading: "\u3057\u308D\u304D\u3092\u307F\u308C\u3070\u3088\u305E\u3075\u3051\u306B\u3051\u308B",
      shimoLines: ["\u3057\u308D\u304D\u3092\u307F", "\u308C\u3070\u3088\u305E\u3075", "\u3051\u306B\u3051\u308B"],
      kimariji: "\u304B\u3055",
      goro: "\u5098\u306F\u767D",
      goroReading: "\u304B\u3055\u306F\u3000\u3057\u308D",
      artIndex: 5
    },
    {
      id: 7,
      poet: "\u5B89\u500D\u4EF2\u9EBB\u5442",
      kami: "\u5929\u306E\u539F \u3075\u308A\u3055\u3051\u307F\u308C\u3070 \u6625\u65E5\u306A\u308B",
      kamiReading: "\u3042\u307E\u306E\u306F\u3089\u3075\u308A\u3055\u3051\u307F\u308C\u3070\u304B\u3059\u304C\u306A\u308B",
      shimo: "\u4E09\u7B20\u306E\u5C71\u306B \u51FA\u3067\u3057\u6708\u304B\u3082",
      shimoReading: "\u307F\u304B\u3055\u306E\u3084\u307E\u306B\u3044\u3067\u3057\u3064\u304D\u304B\u3082",
      shimoLines: ["\u307F\u304B\u3055\u306E\u3084", "\u307E\u306B\u3044\u3067\u3057", "\u3064\u304D\u304B\u3082"],
      kimariji: "\u3042\u307E\u306E",
      goro: "\u5929\u306E\u5B9F\u304B\uFF1F",
      goroReading: "\u3042\u307E\u306E\u3000\u307F\u304B\uFF1F",
      artIndex: 6
    },
    {
      id: 8,
      poet: "\u559C\u64B0\u6CD5\u5E2B",
      kami: "\u308F\u304C\u5EB5\u306F \u90FD\u306E\u305F\u3064\u307F \u3057\u304B\u305E\u3059\u3080",
      kamiReading: "\u308F\u304C\u3044\u307B\u306F\u307F\u3084\u3053\u306E\u305F\u3064\u307F\u3057\u304B\u305E\u3059\u3080",
      shimo: "\u4E16\u3092\u3046\u3062\u5C71\u3068 \u4EBA\u306F\u3044\u3075\u306A\u308A",
      shimoReading: "\u3088\u3092\u3046\u3062\u3084\u307E\u3068\u3072\u3068\u306F\u3044\u3075\u306A\u308A",
      shimoLines: ["\u3088\u3092\u3046\u3062\u3084", "\u307E\u3068\u3072\u3068\u306F", "\u3044\u3075\u306A\u308A"],
      kimariji: "\u308F\u304C\u3044",
      goro: "\u308F\u304C\u610F\u3001\u4E16\u3092\u6182\u3057",
      goroReading: "\u308F\u304C\u3044\u3000\u3088\u3092\u3046\u3057",
      artIndex: 7
    },
    {
      id: 9,
      poet: "\u5C0F\u91CE\u5C0F\u753A",
      kami: "\u82B1\u306E\u8272\u306F \u3046\u3064\u308A\u306B\u3051\u308A\u306A \u3044\u305F\u3065\u3089\u306B",
      kamiReading: "\u306F\u306A\u306E\u3044\u308D\u306F\u3046\u3064\u308A\u306B\u3051\u308A\u306A\u3044\u305F\u3065\u3089\u306B",
      shimo: "\u308F\u304C\u8EAB\u4E16\u306B\u3075\u308B \u306A\u304C\u3081\u305B\u3057\u307E\u306B",
      shimoReading: "\u308F\u304C\u307F\u3088\u306B\u3075\u308B\u306A\u304C\u3081\u305B\u3057\u307E\u306B",
      shimoLines: ["\u308F\u304C\u307F\u3088\u306B", "\u3075\u308B\u306A\u304C\u3081", "\u305B\u3057\u307E\u306B"],
      kimariji: "\u306F\u306A\u306E",
      goro: "\u82B1\u306E\u6211\u304C\u8EAB\u3088",
      goroReading: "\u306F\u306A\u306E\u3000\u308F\u304C\u307F\u3088",
      artIndex: 8
    },
    {
      id: 10,
      poet: "\u8749\u4E38",
      kami: "\u3053\u308C\u3084\u3053\u306E \u884C\u304F\u3082\u5E30\u308B\u3082 \u5225\u308C\u3066\u306F",
      kamiReading: "\u3053\u308C\u3084\u3053\u306E\u3086\u304F\u3082\u304B\u3078\u308B\u3082\u308F\u304B\u308C\u3066\u306F",
      shimo: "\u77E5\u308B\u3082\u77E5\u3089\u306C\u3082 \u9022\u5742\u306E\u95A2",
      shimoReading: "\u3057\u308B\u3082\u3057\u3089\u306C\u3082\u3042\u3075\u3055\u304B\u306E\u305B\u304D",
      shimoLines: ["\u3057\u308B\u3082\u3057\u3089", "\u306C\u3082\u3042\u3075\u3055", "\u304B\u306E\u305B\u304D"],
      kimariji: "\u3053\u308C",
      goro: "\u3053\u308C\u77E5\u308B",
      goroReading: "\u3053\u308C\u3000\u3057\u308B",
      artIndex: 9
    },
    {
      id: 11,
      poet: "\u53C2\u8B70\u7BC1",
      kami: "\u308F\u305F\u306E\u539F \u516B\u5341\u5CF6\u304B\u3051\u3066 \u6F15\u304E\u51FA\u3067\u306C\u3068",
      kamiReading: "\u308F\u305F\u306E\u306F\u3089\u3084\u305D\u3057\u307E\u304B\u3051\u3066\u3053\u304E\u3044\u3067\u306C\u3068",
      shimo: "\u4EBA\u306B\u306F\u544A\u3052\u3088 \u3042\u307E\u306E\u91E3\u821F",
      shimoReading: "\u3072\u3068\u306B\u306F\u3064\u3052\u3088\u3042\u307E\u306E\u3064\u308A\u3076\u306D",
      shimoLines: ["\u3072\u3068\u306B\u306F\u3064", "\u3052\u3088\u3042\u307E\u306E", "\u3064\u308A\u3076\u306D"],
      kimariji: "\u308F\u305F\u306E\u306F\u3089\u3084",
      goro: "\u308F\u305F\u306E\u539F\u3084\u3001\u4EBA\u306B\u306F\u544A\u3052\u3088",
      goroReading: "\u308F\u305F\u306E\u306F\u3089\u3084\u3000\u3072\u3068\u306B\u306F\u3064\u3052\u3088",
      artIndex: 10
    },
    {
      id: 12,
      poet: "\u50E7\u6B63\u904D\u662D",
      kami: "\u5929\u3064\u98A8 \u96F2\u306E\u901A\u3072\u8DEF \u5439\u304D\u3068\u3062\u3088",
      kamiReading: "\u3042\u307E\u3064\u304B\u305C\u304F\u3082\u306E\u304B\u3088\u3072\u3062\u3075\u304D\u3068\u3062\u3088",
      shimo: "\u3092\u3068\u3081\u306E\u59FF \u3057\u3070\u3057\u3068\u3069\u3081\u3080",
      shimoReading: "\u3092\u3068\u3081\u306E\u3059\u304C\u305F\u3057\u3070\u3057\u3068\u3069\u3081\u3080",
      shimoLines: ["\u3092\u3068\u3081\u306E\u3059", "\u304C\u305F\u3057\u3070\u3057", "\u3068\u3069\u3081\u3080"],
      kimariji: "\u3042\u307E\u3064",
      goro: "\u5929\u6D25\u4E59\u5973",
      goroReading: "\u3042\u307E\u3064\u3000\u304A\u3068\u3081",
      artIndex: 11
    },
    {
      id: 13,
      poet: "\u967D\u6210\u9662",
      kami: "\u7B51\u6CE2\u5DBA\u306E \u5CF0\u3088\u308A\u843D\u3064\u308B \u307F\u306A\u306E\u5DDD",
      kamiReading: "\u3064\u304F\u3070\u306D\u306E\u307F\u306D\u3088\u308A\u304A\u3064\u308B\u307F\u306A\u306E\u304C\u306F",
      shimo: "\u604B\u305E\u3064\u3082\u308A\u3066 \u6DF5\u3068\u306A\u308A\u306C\u308B",
      shimoReading: "\u3053\u3072\u305E\u3064\u3082\u308A\u3066\u3075\u3061\u3068\u306A\u308A\u306C\u308B",
      shimoLines: ["\u3053\u3072\u305E\u3064\u3082", "\u308A\u3066\u3075\u3061\u3068", "\u306A\u308A\u306C\u308B"],
      kimariji: "\u3064\u304F",
      goro: "\u7A81\u304F\u9BC9\u305E",
      goroReading: "\u3064\u304F\u3000\u3053\u3044\u305E",
      artIndex: 12
    },
    {
      id: 14,
      poet: "\u6CB3\u539F\u5DE6\u5927\u81E3",
      kami: "\u9678\u5965\u306E \u3057\u306E\u3076\u3082\u3062\u305A\u308A \u8AB0\u3086\u3091\u306B",
      kamiReading: "\u307F\u3061\u306E\u304F\u306E\u3057\u306E\u3076\u3082\u3062\u305A\u308A\u305F\u308C\u3086\u3091\u306B",
      shimo: "\u4E71\u308C\u305D\u3081\u306B\u3057 \u308F\u308C\u306A\u3089\u306A\u304F\u306B",
      shimoReading: "\u307F\u3060\u308C\u305D\u3081\u306B\u3057\u308F\u308C\u306A\u3089\u306A\u304F\u306B",
      shimoLines: ["\u307F\u3060\u308C\u305D\u3081", "\u306B\u3057\u308F\u308C\u306A", "\u3089\u306A\u304F\u306B"],
      kimariji: "\u307F\u3061",
      goro: "\u9053\u3001\u4E71\u308C\u305D\u3046",
      goroReading: "\u307F\u3061\u3000\u307F\u3060\u308C\u305D\u3046",
      artIndex: 13
    },
    {
      id: 15,
      poet: "\u5149\u5B5D\u5929\u7687",
      kami: "\u541B\u304C\u305F\u3081 \u6625\u306E\u91CE\u306B\u51FA\u3067\u3066 \u82E5\u83DC\u3064\u3080",
      kamiReading: "\u304D\u307F\u304C\u305F\u3081\u306F\u308B\u306E\u306E\u306B\u3044\u3067\u3066\u308F\u304B\u306A\u3064\u3080",
      shimo: "\u308F\u304C\u8863\u624B\u306B \u96EA\u306F\u964D\u308A\u3064\u3064",
      shimoReading: "\u308F\u304C\u3053\u308D\u3082\u3067\u306B\u3086\u304D\u306F\u3075\u308A\u3064\u3064",
      shimoLines: ["\u308F\u304C\u3053\u308D\u3082", "\u3067\u306B\u3086\u304D\u306F", "\u3075\u308A\u3064\u3064"],
      kimariji: "\u304D\u307F\u304C\u305F\u3081\u306F",
      goro: "\u541B\u304C\u305F\u3081\u306F\u3001\u6211\u304C\u8863\u624B\u306B",
      goroReading: "\u304D\u307F\u304C\u305F\u3081\u306F\u3000\u308F\u304C\u3053\u308D\u3082\u3067\u306B",
      artIndex: 14
    },
    {
      id: 16,
      poet: "\u4E2D\u7D0D\u8A00\u884C\u5E73",
      kami: "\u7ACB\u3061\u5225\u308C \u3044\u306A\u3070\u306E\u5C71\u306E \u5CF0\u306B\u751F\u3075\u308B",
      kamiReading: "\u305F\u3061\u308F\u304B\u308C\u3044\u306A\u3070\u306E\u3084\u307E\u306E\u307F\u306D\u306B\u304A\u3075\u308B",
      shimo: "\u307E\u3064\u3068\u3057\u805E\u304B\u3070 \u4ECA\u5E30\u308A\u6765\u3080",
      shimoReading: "\u307E\u3064\u3068\u3057\u304D\u304B\u3070\u3044\u307E\u304B\u3078\u308A\u3053\u3080",
      shimoLines: ["\u307E\u3064\u3068\u3057\u304D", "\u304B\u3070\u3044\u307E\u304B", "\u3078\u308A\u3053\u3080"],
      kimariji: "\u305F\u3061",
      goro: "\u7ACB\u3061\u5F85\u3064\u3068",
      goroReading: "\u305F\u3061\u3000\u307E\u3064\u3068",
      artIndex: 15
    },
    {
      id: 17,
      poet: "\u5728\u539F\u696D\u5E73\u671D\u81E3",
      kami: "\u3061\u306F\u3084\u3076\u308B \u795E\u4EE3\u3082\u304D\u304B\u305A \u7ADC\u7530\u5DDD",
      kamiReading: "\u3061\u306F\u3084\u3076\u308B\u304B\u307F\u3088\u3082\u304D\u304B\u305A\u305F\u3064\u305F\u304C\u306F",
      shimo: "\u304B\u3089\u304F\u308C\u306A\u3090\u306B \u6C34\u304F\u304F\u308B\u3068\u306F",
      shimoReading: "\u304B\u3089\u304F\u308C\u306A\u3090\u306B\u307F\u3065\u304F\u304F\u308B\u3068\u306F",
      shimoLines: ["\u304B\u3089\u304F\u308C\u306A", "\u3090\u306B\u307F\u3065\u304F", "\u304F\u308B\u3068\u306F"],
      kimariji: "\u3061\u306F",
      goro: "\u5343\u65E9\u304B\u3089",
      goroReading: "\u3061\u306F\u3084\u3000\u304B\u3089",
      artIndex: 16
    },
    {
      id: 18,
      poet: "\u85E4\u539F\u654F\u884C\u671D\u81E3",
      kami: "\u4F4F\u306E\u6C5F\u306E \u5CB8\u306B\u3088\u308B\u6CE2 \u3088\u308B\u3055\u3078\u3084",
      kamiReading: "\u3059\u307F\u306E\u3048\u306E\u304D\u3057\u306B\u3088\u308B\u306A\u307F\u3088\u308B\u3055\u3078\u3084",
      shimo: "\u5922\u306E\u901A\u3072\u8DEF \u4EBA\u76EE\u3088\u304F\u3089\u3080",
      shimoReading: "\u3086\u3081\u306E\u304B\u3088\u3072\u3062\u3072\u3068\u3081\u3088\u304F\u3089\u3080",
      shimoLines: ["\u3086\u3081\u306E\u304B\u3088", "\u3072\u3062\u3072\u3068\u3081", "\u3088\u304F\u3089\u3080"],
      kimariji: "\u3059",
      goro: "\u70AD\u306E\u5922",
      goroReading: "\u3059\u307F\u306E\u3000\u3086\u3081",
      artIndex: 17
    },
    {
      id: 19,
      poet: "\u4F0A\u52E2",
      kami: "\u96E3\u6CE2\u6F5F \u307F\u3058\u304B\u304D\u8606\u306E \u3075\u3057\u306E\u9593\u3082",
      kamiReading: "\u306A\u306B\u306F\u304C\u305F\u307F\u3058\u304B\u304D\u3042\u3057\u306E\u3075\u3057\u306E\u307E\u3082",
      shimo: "\u9022\u306F\u3067\u3053\u306E\u4E16\u3092 \u904E\u3050\u3057\u3066\u3088\u3068\u3084",
      shimoReading: "\u3042\u306F\u3067\u3053\u306E\u3088\u3092\u3059\u3050\u3057\u3066\u3088\u3068\u3084",
      shimoLines: ["\u3042\u306F\u3067\u3053\u306E", "\u3088\u3092\u3059\u3050\u3057", "\u3066\u3088\u3068\u3084"],
      kimariji: "\u306A\u306B\u306F\u304C",
      goro: "\u96E3\u6CE2\u304C\u6CE1\u3067",
      goroReading: "\u306A\u306B\u308F\u304C\u3000\u3042\u308F\u3067",
      artIndex: 18
    },
    {
      id: 20,
      poet: "\u5143\u826F\u89AA\u738B",
      kami: "\u308F\u3073\u306C\u308C\u3070 \u4ECA\u306F\u305F\u540C\u3058 \u96E3\u6CE2\u306A\u308B",
      kamiReading: "\u308F\u3073\u306C\u308C\u3070\u3044\u307E\u306F\u305F\u304A\u306A\u3058\u306A\u306B\u306F\u306A\u308B",
      shimo: "\u307F\u3092\u3064\u304F\u3057\u3066\u3082 \u9022\u306F\u3080\u3068\u305E\u601D\u3075",
      shimoReading: "\u307F\u3092\u3064\u304F\u3057\u3066\u3082\u3042\u306F\u3080\u3068\u305E\u304A\u3082\u3075",
      shimoLines: ["\u307F\u3092\u3064\u304F\u3057", "\u3066\u3082\u3042\u306F\u3080", "\u3068\u305E\u304A\u3082\u3075"],
      kimariji: "\u308F\u3073",
      goro: "\u8A6B\u3073\u308B\u3001\u8EAB\u3092\u5C3D\u304F\u3057\u3066\u3082",
      goroReading: "\u308F\u3073\u308B\u3000\u307F\u3092\u3064\u304F\u3057\u3066\u3082",
      artIndex: 19
    },
    {
      id: 21,
      poet: "\u7D20\u6027\u6CD5\u5E2B",
      kami: "\u4ECA\u6765\u3080\u3068 \u3044\u3072\u3057\u3070\u304B\u308A\u306B \u9577\u6708\u306E",
      kamiReading: "\u3044\u307E\u3053\u3080\u3068\u3044\u3072\u3057\u3070\u304B\u308A\u306B\u306A\u304C\u3064\u304D\u306E",
      shimo: "\u6709\u660E\u306E\u6708\u3092 \u5F85\u3061\u51FA\u3067\u3064\u308B\u304B\u306A",
      shimoReading: "\u3042\u308A\u3042\u3051\u306E\u3064\u304D\u3092\u307E\u3061\u3044\u3067\u3064\u308B\u304B\u306A",
      shimoLines: ["\u3042\u308A\u3042\u3051\u306E", "\u3064\u304D\u3092\u307E\u3061", "\u3044\u3067\u3064\u308B\u304B\u306A"],
      kimariji: "\u3044\u307E\u3053",
      goro: "\u4ECA\u5B50\u87FB",
      goroReading: "\u3044\u307E\u3053\u3000\u3042\u308A",
      artIndex: 20
    },
    {
      id: 22,
      poet: "\u6587\u5C4B\u5EB7\u79C0",
      kami: "\u5439\u304F\u304B\u3089\u306B \u79CB\u306E\u8349\u6728\u306E \u3057\u3092\u308B\u308C\u3070",
      kamiReading: "\u3075\u304F\u304B\u3089\u306B\u3042\u304D\u306E\u304F\u3055\u304D\u306E\u3057\u3092\u308B\u308C\u3070",
      shimo: "\u3080\u3079\u5C71\u98A8\u3092 \u3042\u3089\u3057\u3068\u3044\u3075\u3089\u3080",
      shimoReading: "\u3080\u3079\u3084\u307E\u304B\u305C\u3092\u3042\u3089\u3057\u3068\u3044\u3075\u3089\u3080",
      shimoLines: ["\u3080\u3079\u3084\u307E\u304B", "\u305C\u3092\u3042\u3089\u3057", "\u3068\u3044\u3075\u3089\u3080"],
      kimariji: "\u3075",
      goro: "\u8E0F\u3080\u3079",
      goroReading: "\u3075\u3000\u3080\u3079",
      artIndex: 21
    },
    {
      id: 23,
      poet: "\u5927\u6C5F\u5343\u91CC",
      kami: "\u6708\u307F\u308C\u3070 \u5343\u3005\u306B\u3082\u306E\u3053\u305D \u304B\u306A\u3057\u3051\u308C",
      kamiReading: "\u3064\u304D\u307F\u308C\u3070\u3061\u3062\u306B\u3082\u306E\u3053\u305D\u304B\u306A\u3057\u3051\u308C",
      shimo: "\u308F\u304C\u8EAB\u3072\u3068\u3064\u306E \u79CB\u306B\u306F\u3042\u3089\u306D\u3069",
      shimoReading: "\u308F\u304C\u307F\u3072\u3068\u3064\u306E\u3042\u304D\u306B\u306F\u3042\u3089\u306D\u3069",
      shimoLines: ["\u308F\u304C\u307F\u3072\u3068", "\u3064\u306E\u3042\u304D\u306B", "\u306F\u3042\u3089\u306D\u3069"],
      kimariji: "\u3064\u304D",
      goro: "\u6708\u3001\u308F\u304C\u8EAB\u4E00\u3064",
      goroReading: "\u3064\u304D\u3000\u308F\u304C\u307F\u3072\u3068\u3064",
      artIndex: 22
    },
    {
      id: 24,
      poet: "\u83C5\u5BB6",
      kami: "\u3053\u306E\u305F\u3073\u306F \u5E63\u3082\u3068\u308A\u3042\u3078\u305A \u624B\u5411\u5C71",
      kamiReading: "\u3053\u306E\u305F\u3073\u306F\u306C\u3055\u3082\u3068\u308A\u3042\u3078\u305A\u305F\u3080\u3051\u3084\u307E",
      shimo: "\u7D05\u8449\u306E\u9326 \u795E\u306E\u307E\u306B\u307E\u306B",
      shimoReading: "\u3082\u307F\u3062\u306E\u306B\u3057\u304D\u304B\u307F\u306E\u307E\u306B\u307E\u306B",
      shimoLines: ["\u3082\u307F\u3062\u306E\u306B", "\u3057\u304D\u304B\u307F\u306E", "\u307E\u306B\u307E\u306B"],
      kimariji: "\u3053\u306E",
      goro: "\u3053\u306E\u7D05\u8449",
      goroReading: "\u3053\u306E\u3000\u3082\u307F\u3058",
      artIndex: 23
    },
    {
      id: 25,
      poet: "\u4E09\u6761\u53F3\u5927\u81E3",
      kami: "\u540D\u306B\u3057\u8CA0\u306F\u3070 \u9022\u5742\u5C71\u306E \u3055\u306D\u304B\u3065\u3089",
      kamiReading: "\u306A\u306B\u3057\u304A\u306F\u3070\u3042\u3075\u3055\u304B\u3084\u307E\u306E\u3055\u306D\u304B\u3065\u3089",
      shimo: "\u4EBA\u306B\u77E5\u3089\u308C\u3067 \u6765\u308B\u3088\u3057\u3082\u304C\u306A",
      shimoReading: "\u3072\u3068\u306B\u3057\u3089\u308C\u3067\u304F\u308B\u3088\u3057\u3082\u304C\u306A",
      shimoLines: ["\u3072\u3068\u306B\u3057\u3089", "\u308C\u3067\u304F\u308B\u3088", "\u3057\u3082\u304C\u306A"],
      kimariji: "\u306A\u306B\u3057",
      goro: "\u4F55\u3057\u3001\u4EBA\u306B\u3057",
      goroReading: "\u306A\u306B\u3057\u3000\u3072\u3068\u306B\u3057",
      artIndex: 24
    },
    {
      id: 26,
      poet: "\u8C9E\u4FE1\u516C",
      kami: "\u5C0F\u5009\u5C71 \u5CF0\u306E\u3082\u307F\u3062\u8449 \u5FC3\u3042\u3089\u3070",
      kamiReading: "\u304A\u3050\u3089\u3084\u307E\u307F\u306D\u306E\u3082\u307F\u3062\u3070\u3053\u3053\u308D\u3042\u3089\u3070",
      shimo: "\u4ECA\u3072\u3068\u305F\u3073\u306E \u307F\u3086\u304D\u5F85\u305F\u306A\u3080",
      shimoReading: "\u3044\u307E\u3072\u3068\u305F\u3073\u306E\u307F\u3086\u304D\u307E\u305F\u306A\u3080",
      shimoLines: ["\u3044\u307E\u3072\u3068\u305F", "\u3073\u306E\u307F\u3086\u304D", "\u307E\u305F\u306A\u3080"],
      kimariji: "\u304A\u3050",
      goro: "\u5C0F\u5009\u5C71\u4ECA\u4E00\u5EA6\u306E\u6DF1\u96EA",
      goroReading: "\u304A\u3050\u3089\u3084\u307E\u3000\u3044\u307E\u3072\u3068\u305F\u3073\u306E\u307F\u3086\u304D",
      artIndex: 25
    },
    {
      id: 27,
      poet: "\u4E2D\u7D0D\u8A00\u517C\u8F14",
      kami: "\u307F\u304B\u306E\u539F \u308F\u304D\u3066\u6D41\u308B\u308B \u6CC9\u5DDD",
      kamiReading: "\u307F\u304B\u306E\u306F\u3089\u308F\u304D\u3066\u306A\u304C\u308B\u308B\u3044\u3065\u307F\u304C\u306F",
      shimo: "\u3044\u3064\u898B\u304D\u3068\u3066\u304B \u604B\u3057\u304B\u308B\u3089\u3080",
      shimoReading: "\u3044\u3064\u307F\u304D\u3068\u3066\u304B\u3053\u3072\u3057\u304B\u308B\u3089\u3080",
      shimoLines: ["\u3044\u3064\u307F\u304D\u3068", "\u3066\u304B\u3053\u3072\u3057", "\u304B\u308B\u3089\u3080"],
      kimariji: "\u307F\u304B\u306E",
      goro: "\u307F\u304B\u306E\u539F\u3044\u3064\u898B\u805E\u304D\uFF1F",
      goroReading: "\u307F\u304B\u306E\u306F\u3089\u3000\u3044\u3064\u307F\u304D\u304D",
      artIndex: 26
    },
    {
      id: 28,
      poet: "\u6E90\u5B97\u4E8E\u671D\u81E3",
      kami: "\u5C71\u91CC\u306F \u51AC\u305E\u5BC2\u3057\u3055 \u307E\u3055\u308A\u3051\u308B",
      kamiReading: "\u3084\u307E\u3056\u3068\u306F\u3075\u3086\u305E\u3055\u3073\u3057\u3055\u307E\u3055\u308A\u3051\u308B",
      shimo: "\u4EBA\u76EE\u3082\u8349\u3082 \u304B\u308C\u306C\u3068\u601D\u3078\u3070",
      shimoReading: "\u3072\u3068\u3081\u3082\u304F\u3055\u3082\u304B\u308C\u306C\u3068\u304A\u3082\u3078\u3070",
      shimoLines: ["\u3072\u3068\u3081\u3082\u304F", "\u3055\u3082\u304B\u308C\u306C", "\u3068\u304A\u3082\u3078\u3070"],
      kimariji: "\u3084\u307E\u3056",
      goro: "\u5C71\u91CC\u3001\u3072\u3068\u76EE",
      goroReading: "\u3084\u307E\u3056\u3068\u3000\u3072\u3068\u3081",
      artIndex: 27
    },
    {
      id: 29,
      poet: "\u51E1\u6CB3\u5185\u8EAC\u6052",
      kami: "\u5FC3\u3042\u3066\u306B \u6298\u3089\u3070\u3084\u6298\u3089\u3080 \u521D\u971C\u306E",
      kamiReading: "\u3053\u3053\u308D\u3042\u3066\u306B\u3092\u3089\u3070\u3084\u3092\u3089\u3080\u306F\u3064\u3057\u3082\u306E",
      shimo: "\u304A\u304D\u307E\u3069\u306F\u305B\u308B \u767D\u83CA\u306E\u82B1",
      shimoReading: "\u304A\u304D\u307E\u3069\u306F\u305B\u308B\u3057\u3089\u304E\u304F\u306E\u306F\u306A",
      shimoLines: ["\u304A\u304D\u307E\u3069\u306F", "\u305B\u308B\u3057\u3089\u304E", "\u304F\u306E\u306F\u306A"],
      kimariji: "\u3053\u3053\u308D\u3042",
      goro: "\u3053\u3053\u308D\u9752",
      goroReading: "\u3053\u3053\u308D\u3000\u3042\u304A",
      artIndex: 28
    },
    {
      id: 30,
      poet: "\u58EC\u751F\u5FE0\u5C91",
      kami: "\u6709\u660E\u306E \u3064\u308C\u306A\u304F\u898B\u3048\u3057 \u5225\u308C\u3088\u308A",
      kamiReading: "\u3042\u308A\u3042\u3051\u306E\u3064\u308C\u306A\u304F\u307F\u3048\u3057\u308F\u304B\u308C\u3088\u308A",
      shimo: "\u6681\u3070\u304B\u308A \u3046\u304D\u3082\u306E\u306F\u306A\u3057",
      shimoReading: "\u3042\u304B\u3064\u304D\u3070\u304B\u308A\u3046\u304D\u3082\u306E\u306F\u306A\u3057",
      shimoLines: ["\u3042\u304B\u3064\u304D\u3070", "\u304B\u308A\u3046\u304D\u3082", "\u306E\u306F\u306A\u3057"],
      kimariji: "\u3042\u308A\u3042",
      goro: "\u3042\u308A\u3083\u3001\u8D64",
      goroReading: "\u3042\u308A\u3083\u3000\u3042\u304B",
      artIndex: 29
    },
    {
      id: 31,
      poet: "\u5742\u4E0A\u662F\u5247",
      kami: "\u671D\u307C\u3089\u3051 \u6709\u660E\u306E\u6708\u3068 \u898B\u308B\u307E\u3067\u306B",
      kamiReading: "\u3042\u3055\u307C\u3089\u3051\u3042\u308A\u3042\u3051\u306E\u3064\u304D\u3068\u307F\u308B\u307E\u3067\u306B",
      shimo: "\u5409\u91CE\u306E\u91CC\u306B \u964D\u308C\u308B\u767D\u96EA",
      shimoReading: "\u3088\u3057\u306E\u306E\u3055\u3068\u306B\u3075\u308C\u308B\u3057\u3089\u3086\u304D",
      shimoLines: ["\u3088\u3057\u306E\u306E\u3055", "\u3068\u306B\u3075\u308C\u308B", "\u3057\u3089\u3086\u304D"],
      kimariji: "\u3042\u3055\u307C\u3089\u3051\u3042",
      goro: "\u671D\u307C\u3089\u3051\u6709\u660E\u306E\u5409\u91CE",
      goroReading: "\u3042\u3055\u307C\u3089\u3051\u3042\u308A\u3042\u3051\u306E\u3000\u3088\u3057\u306E",
      artIndex: 30
    },
    {
      id: 32,
      poet: "\u6625\u9053\u5217\u6A39",
      kami: "\u5C71\u5DDD\u306B \u98A8\u306E\u304B\u3051\u305F\u308B \u3057\u304C\u3089\u307F\u306F",
      kamiReading: "\u3084\u307E\u304C\u306F\u306B\u304B\u305C\u306E\u304B\u3051\u305F\u308B\u3057\u304C\u3089\u307F\u306F",
      shimo: "\u6D41\u308C\u3082\u3042\u3078\u306C \u7D05\u8449\u306A\u308A\u3051\u308A",
      shimoReading: "\u306A\u304C\u308C\u3082\u3042\u3078\u306C\u3082\u307F\u3062\u306A\u308A\u3051\u308A",
      shimoLines: ["\u306A\u304C\u308C\u3082\u3042", "\u3078\u306C\u3082\u307F\u3062", "\u306A\u308A\u3051\u308A"],
      kimariji: "\u3084\u307E\u304C",
      goro: "\u5C71\u304C\u6D41\u308C\u308B",
      goroReading: "\u3084\u307E\u304C\u3000\u306A\u304C\u308C\u308B",
      artIndex: 31
    },
    {
      id: 33,
      poet: "\u7D00\u53CB\u5247",
      kami: "\u3072\u3055\u304B\u305F\u306E \u5149\u306E\u3069\u3051\u304D \u6625\u306E\u65E5\u306B",
      kamiReading: "\u3072\u3055\u304B\u305F\u306E\u3072\u304B\u308A\u306E\u3069\u3051\u304D\u306F\u308B\u306E\u3072\u306B",
      shimo: "\u9759\u5FC3\u306A\u304F \u82B1\u306E\u6563\u308B\u3089\u3080",
      shimoReading: "\u3057\u3065\u3054\u3053\u308D\u306A\u304F\u306F\u306A\u306E\u3061\u308B\u3089\u3080",
      shimoLines: ["\u3057\u3065\u3054\u3053\u308D", "\u306A\u304F\u306F\u306A\u306E", "\u3061\u308B\u3089\u3080"],
      kimariji: "\u3072\u3055",
      goro: "\u4E45\u65B9\u306E\u9759",
      goroReading: "\u3072\u3055\u304B\u305F\u306E\u3000\u3057\u3065",
      artIndex: 32
    },
    {
      id: 34,
      poet: "\u85E4\u539F\u8208\u98A8",
      kami: "\u8AB0\u3092\u304B\u3082 \u77E5\u308B\u4EBA\u306B\u305B\u3080 \u9AD8\u7802\u306E",
      kamiReading: "\u305F\u308C\u3092\u304B\u3082\u3057\u308B\u3072\u3068\u306B\u305B\u3080\u305F\u304B\u3055\u3054\u306E",
      shimo: "\u677E\u3082\u6614\u306E \u53CB\u306A\u3089\u306A\u304F\u306B",
      shimoReading: "\u307E\u3064\u3082\u3080\u304B\u3057\u306E\u3068\u3082\u306A\u3089\u306A\u304F\u306B",
      shimoLines: ["\u307E\u3064\u3082\u3080\u304B", "\u3057\u306E\u3068\u3082\u306A", "\u3089\u306A\u304F\u306B"],
      kimariji: "\u305F\u308C",
      goro: "\u8AB0\u5F85\u3064\u3082\u6614",
      goroReading: "\u305F\u308C\u307E\u3064\u3082\u3000\u3080\u304B\u3057",
      artIndex: 33
    },
    {
      id: 35,
      poet: "\u7D00\u8CAB\u4E4B",
      kami: "\u4EBA\u306F\u3044\u3055 \u5FC3\u3082\u77E5\u3089\u305A \u3075\u308B\u3055\u3068\u306F",
      kamiReading: "\u3072\u3068\u306F\u3044\u3055\u3053\u3053\u308D\u3082\u3057\u3089\u305A\u3075\u308B\u3055\u3068\u306F",
      shimo: "\u82B1\u305E\u6614\u306E \u9999\u306B\u306B\u307B\u3072\u3051\u308B",
      shimoReading: "\u306F\u306A\u305E\u3080\u304B\u3057\u306E\u304B\u306B\u306B\u307B\u3072\u3051\u308B",
      shimoLines: ["\u306F\u306A\u305E\u3080\u304B", "\u3057\u306E\u304B\u306B\u306B", "\u307B\u3072\u3051\u308B"],
      kimariji: "\u3072\u3068\u306F",
      goro: "\u4EBA\u306F\u82B1\u305E",
      goroReading: "\u3072\u3068\u306F\u3000\u306F\u306A\u305E",
      artIndex: 34
    },
    {
      id: 36,
      poet: "\u6E05\u539F\u6DF1\u990A\u7236",
      kami: "\u590F\u306E\u591C\u306F \u307E\u3060\u5BB5\u306A\u304C\u3089 \u660E\u3051\u306C\u308B\u3092",
      kamiReading: "\u306A\u3064\u306E\u3088\u306F\u307E\u3060\u3088\u3072\u306A\u304C\u3089\u3042\u3051\u306C\u308B\u3092",
      shimo: "\u96F2\u306E\u3044\u3065\u3053\u306B \u6708\u5BBF\u308B\u3089\u3080",
      shimoReading: "\u304F\u3082\u306E\u3044\u3065\u3053\u306B\u3064\u304D\u3084\u3069\u308B\u3089\u3080",
      shimoLines: ["\u304F\u3082\u306E\u3044\u3065", "\u3053\u306B\u3064\u304D\u3084", "\u3069\u308B\u3089\u3080"],
      kimariji: "\u306A\u3064",
      goro: "\u61D0\u304F\u3082\u306E",
      goroReading: "\u306A\u3064\u3000\u304F\u3082\u306E",
      artIndex: 35
    },
    {
      id: 37,
      poet: "\u6587\u5C4B\u671D\u5EB7",
      kami: "\u767D\u9732\u306B \u98A8\u306E\u5439\u304D\u3057\u304F \u79CB\u306E\u91CE\u306F",
      kamiReading: "\u3057\u3089\u3064\u3086\u306B\u304B\u305C\u306E\u3075\u304D\u3057\u304F\u3042\u304D\u306E\u306E\u306F",
      shimo: "\u3064\u3089\u306C\u304D\u3068\u3081\u306C \u7389\u305E\u6563\u308A\u3051\u308B",
      shimoReading: "\u3064\u3089\u306C\u304D\u3068\u3081\u306C\u305F\u307E\u305E\u3061\u308A\u3051\u308B",
      shimoLines: ["\u3064\u3089\u306C\u304D\u3068", "\u3081\u306C\u305F\u307E\u305E", "\u3061\u308A\u3051\u308B"],
      kimariji: "\u3057\u3089",
      goro: "\u3057\u3089\u3064\u3089",
      goroReading: "\u3057\u3089\u3000\u3064\u3089",
      artIndex: 36
    },
    {
      id: 38,
      poet: "\u53F3\u8FD1",
      kami: "\u5FD8\u3089\u308B\u308B \u8EAB\u3092\u3070\u601D\u306F\u305A \u8A93\u3072\u3066\u3057",
      kamiReading: "\u308F\u3059\u3089\u308B\u308B\u307F\u3092\u3070\u304A\u3082\u306F\u305A\u3061\u304B\u3072\u3066\u3057",
      shimo: "\u4EBA\u306E\u547D\u306E \u60DC\u3057\u304F\u3082\u3042\u308B\u304B\u306A",
      shimoReading: "\u3072\u3068\u306E\u3044\u306E\u3061\u306E\u3092\u3057\u304F\u3082\u3042\u308B\u304B\u306A",
      shimoLines: ["\u3072\u3068\u306E\u3044\u306E", "\u3061\u306E\u3092\u3057\u304F", "\u3082\u3042\u308B\u304B\u306A"],
      kimariji: "\u308F\u3059\u3089",
      goro: "\u5FD8\u3089\u308B\u308B\u4EBA\u306E\u547D",
      goroReading: "\u308F\u3059\u3089\u308B\u308B\u3000\u3072\u3068\u306E\u3044\u306E\u3061",
      artIndex: 37
    },
    {
      id: 39,
      poet: "\u53C2\u8B70\u7B49",
      kami: "\u6D45\u8305\u751F\u306E \u5C0F\u91CE\u306E\u7BE0\u539F \u3057\u306E\u3076\u308C\u3069",
      kamiReading: "\u3042\u3055\u3062\u3075\u306E\u3092\u306E\u306E\u3057\u306E\u306F\u3089\u3057\u306E\u3076\u308C\u3069",
      shimo: "\u3042\u307E\u308A\u3066\u306A\u3069\u304B \u4EBA\u306E\u604B\u3057\u304D",
      shimoReading: "\u3042\u307E\u308A\u3066\u306A\u3069\u304B\u3072\u3068\u306E\u3053\u3072\u3057\u304D",
      shimoLines: ["\u3042\u307E\u308A\u3066\u306A", "\u3069\u304B\u3072\u3068\u306E", "\u3053\u3072\u3057\u304D"],
      kimariji: "\u3042\u3055\u3062",
      goro: "\u671D\u3001\u5341\u3042\u307E\u308A",
      goroReading: "\u3042\u3055\u3000\u3058\u3085\u3046\u3042\u307E\u308A",
      artIndex: 38
    },
    {
      id: 40,
      poet: "\u5E73\u517C\u76DB",
      kami: "\u3057\u306E\u3076\u308C\u3069 \u8272\u306B\u51FA\u3067\u306B\u3051\u308A \u308F\u304C\u604B\u306F",
      kamiReading: "\u3057\u306E\u3076\u308C\u3069\u3044\u308D\u306B\u3044\u3067\u306B\u3051\u308A\u308F\u304C\u3053\u3072\u306F",
      shimo: "\u3082\u306E\u3084\u601D\u3075\u3068 \u4EBA\u306E\u554F\u3075\u307E\u3067",
      shimoReading: "\u3082\u306E\u3084\u304A\u3082\u3075\u3068\u3072\u3068\u306E\u3068\u3075\u307E\u3067",
      shimoLines: ["\u3082\u306E\u3084\u304A\u3082", "\u3075\u3068\u3072\u3068\u306E", "\u3068\u3075\u307E\u3067"],
      kimariji: "\u3057\u306E",
      goro: "\u3057\u306E\u3082\u306E",
      goroReading: "\u3057\u306E\u3000\u3082\u306E",
      artIndex: 39
    },
    {
      id: 41,
      poet: "\u58EC\u751F\u5FE0\u898B",
      kami: "\u604B\u3059\u3066\u3075 \u308F\u304C\u540D\u306F\u307E\u3060\u304D \u7ACB\u3061\u306B\u3051\u308A",
      kamiReading: "\u3053\u3072\u3059\u3066\u3075\u308F\u304C\u306A\u306F\u307E\u3060\u304D\u305F\u3061\u306B\u3051\u308A",
      shimo: "\u4EBA\u77E5\u308C\u305A\u3053\u305D \u601D\u3072\u305D\u3081\u3057\u304B",
      shimoReading: "\u3072\u3068\u3057\u308C\u305A\u3053\u305D\u304A\u3082\u3072\u305D\u3081\u3057\u304B",
      shimoLines: ["\u3072\u3068\u3057\u308C\u305A", "\u3053\u305D\u304A\u3082\u3072", "\u305D\u3081\u3057\u304B"],
      kimariji: "\u3053\u3072",
      goro: "\u6765\u3044\u3001\u4EBA\u77E5\u308C\u305A",
      goroReading: "\u3053\u3044\u3000\u3072\u3068\u3057\u308C\u305A",
      artIndex: 40
    },
    {
      id: 42,
      poet: "\u6E05\u539F\u5143\u8F14",
      kami: "\u5951\u308A\u304D\u306A \u304B\u305F\u307F\u306B\u8896\u3092 \u3057\u307C\u308A\u3064\u3064",
      kamiReading: "\u3061\u304E\u308A\u304D\u306A\u304B\u305F\u307F\u306B\u305D\u3067\u3092\u3057\u307C\u308A\u3064\u3064",
      shimo: "\u672B\u306E\u677E\u5C71 \u6CE2\u8D8A\u3055\u3058\u3068\u306F",
      shimoReading: "\u3059\u3091\u306E\u307E\u3064\u3084\u307E\u306A\u307F\u3053\u3055\u3058\u3068\u306F",
      shimoLines: ["\u3059\u3091\u306E\u307E\u3064", "\u3084\u307E\u306A\u307F\u3053", "\u3055\u3058\u3068\u306F"],
      kimariji: "\u3061\u304E\u308A\u304D",
      goro: "\u3061\u304E\u308A\u304D\u306A\u672B\u306E\u677E\u5C71",
      goroReading: "\u3061\u304E\u308A\u304D\u306A\u3000\u3059\u3048\u306E\u307E\u3064\u3084\u307E",
      artIndex: 41
    },
    {
      id: 43,
      poet: "\u6A29\u4E2D\u7D0D\u8A00\u6566\u5FE0",
      kami: "\u9022\u3072\u307F\u3066\u306E \u306E\u3061\u306E\u5FC3\u306B \u304F\u3089\u3076\u308C\u3070",
      kamiReading: "\u3042\u3072\u307F\u3066\u306E\u306E\u3061\u306E\u3053\u3053\u308D\u306B\u304F\u3089\u3076\u308C\u3070",
      shimo: "\u6614\u306F\u3082\u306E\u3092 \u601D\u306F\u3056\u308A\u3051\u308A",
      shimoReading: "\u3080\u304B\u3057\u306F\u3082\u306E\u3092\u304A\u3082\u306F\u3056\u308A\u3051\u308A",
      shimoLines: ["\u3080\u304B\u3057\u306F\u3082", "\u306E\u3092\u304A\u3082\u306F", "\u3056\u308A\u3051\u308A"],
      kimariji: "\u3042\u3072",
      goro: "\u611B\u3001\u6614",
      goroReading: "\u3042\u3044\u3000\u3080\u304B\u3057",
      artIndex: 42
    },
    {
      id: 44,
      poet: "\u4E2D\u7D0D\u8A00\u671D\u5FE0",
      kami: "\u9022\u3075\u3053\u3068\u306E \u7D76\u3048\u3066\u3057\u306A\u304F\u306F \u306A\u304B\u306A\u304B\u306B",
      kamiReading: "\u304A\u304A\u3053\u3068\u306E\u305F\u3048\u3066\u3057\u306A\u304F\u306F\u306A\u304B\u306A\u304B\u306B",
      shimo: "\u4EBA\u3092\u3082\u8EAB\u3092\u3082 \u6068\u307F\u3056\u3089\u307E\u3057",
      shimoReading: "\u3072\u3068\u3092\u3082\u307F\u3092\u3082\u3046\u3089\u307F\u3056\u3089\u307E\u3057",
      shimoLines: ["\u3072\u3068\u3092\u3082\u307F", "\u3092\u3082\u3046\u3089\u307F", "\u3056\u3089\u307E\u3057"],
      kimariji: "\u304A\u304A\u3053",
      goro: "\u4F1A\u3046\u3053\u3068\u3001\u4EBA\u3092",
      goroReading: "\u3042\u3046\u3053\u3068\u3000\u3072\u3068\u3092",
      artIndex: 43
    },
    {
      id: 45,
      poet: "\u8B19\u5FB3\u516C",
      kami: "\u3042\u306F\u308C\u3068\u3082 \u3044\u3075\u3079\u304D\u4EBA\u306F \u601D\u307B\u3048\u3067",
      kamiReading: "\u3042\u306F\u308C\u3068\u3082\u3044\u3075\u3079\u304D\u3072\u3068\u306F\u304A\u3082\u307B\u3048\u3067",
      shimo: "\u8EAB\u306E\u3044\u305F\u3065\u3089\u306B \u306A\u308A\u306C\u3079\u304D\u304B\u306A",
      shimoReading: "\u307F\u306E\u3044\u305F\u3065\u3089\u306B\u306A\u308A\u306C\u3079\u304D\u304B\u306A",
      shimoLines: ["\u307F\u306E\u3044\u305F\u3065", "\u3089\u306B\u306A\u308A\u306C", "\u3079\u304D\u304B\u306A"],
      kimariji: "\u3042\u306F\u308C",
      goro: "\u54C0\u308C\u307F\u306E",
      goroReading: "\u3042\u308F\u308C\u3000\u307F\u306E",
      artIndex: 44
    },
    {
      id: 46,
      poet: "\u66FE\u79B0\u597D\u5FE0",
      kami: "\u7531\u826F\u306E\u9580\u3092 \u6E21\u308B\u821F\u4EBA \u304B\u3062\u3092\u7D76\u3048",
      kamiReading: "\u3086\u3089\u306E\u3068\u3092\u308F\u305F\u308B\u3075\u306A\u3073\u3068\u304B\u3062\u3092\u305F\u3048",
      shimo: "\u3086\u304F\u3078\u3082\u77E5\u3089\u306C \u604B\u306E\u9053\u304B\u306A",
      shimoReading: "\u3086\u304F\u3078\u3082\u3057\u3089\u306C\u3053\u3072\u306E\u307F\u3061\u304B\u306A",
      shimoLines: ["\u3086\u304F\u3078\u3082\u3057", "\u3089\u306C\u3053\u3072\u306E", "\u307F\u3061\u304B\u306A"],
      kimariji: "\u3086\u3089",
      goro: "\u3086\u3089\u3086\u304F",
      goroReading: "\u3086\u3089\u3000\u3086\u304F",
      artIndex: 45
    },
    {
      id: 47,
      poet: "\u6075\u6176\u6CD5\u5E2B",
      kami: "\u516B\u91CD\u844E \u3057\u3052\u308C\u308B\u5BBF\u306E \u3055\u3073\u3057\u304D\u306B",
      kamiReading: "\u3084\u3078\u3080\u3050\u3089\u3057\u3052\u308C\u308B\u3084\u3069\u306E\u3055\u3073\u3057\u304D\u306B",
      shimo: "\u4EBA\u3053\u305D\u898B\u3048\u306D \u79CB\u306F\u6765\u306B\u3051\u308A",
      shimoReading: "\u3072\u3068\u3053\u305D\u307F\u3048\u306D\u3042\u304D\u306F\u304D\u306B\u3051\u308A",
      shimoLines: ["\u3072\u3068\u3053\u305D\u307F", "\u3048\u306D\u3042\u304D\u306F", "\u304D\u306B\u3051\u308A"],
      kimariji: "\u3084\u3078",
      goro: "\u516B\u91CD\u3067\u4EBA\u3053\u305D\u898B\u3048\u306D\u3047",
      goroReading: "\u3084\u3048\u3067\u3000\u3072\u3068\u3053\u305D\u307F\u3048\u306D\u3047",
      artIndex: 46
    },
    {
      id: 48,
      poet: "\u6E90\u91CD\u4E4B",
      kami: "\u98A8\u3092\u3044\u305F\u307F \u5CA9\u3046\u3064\u6CE2\u306E \u304A\u306E\u308C\u306E\u307F",
      kamiReading: "\u304B\u305C\u3092\u3044\u305F\u307F\u3044\u306F\u3046\u3064\u306A\u307F\u306E\u304A\u306E\u308C\u306E\u307F",
      shimo: "\u304F\u3060\u3051\u3066\u3082\u306E\u3092 \u601D\u3075\u3053\u308D\u304B\u306A",
      shimoReading: "\u304F\u3060\u3051\u3066\u3082\u306E\u3092\u304A\u3082\u3075\u3053\u308D\u304B\u306A",
      shimoLines: ["\u304F\u3060\u3051\u3066\u3082", "\u306E\u3092\u304A\u3082\u3075", "\u3053\u308D\u304B\u306A"],
      kimariji: "\u304B\u305C\u3092",
      goro: "\u98A8\u3092\u304F\u3060\u3051",
      goroReading: "\u304B\u305C\u3092\u3000\u304F\u3060\u3051",
      artIndex: 47
    },
    {
      id: 49,
      poet: "\u5927\u4E2D\u81E3\u80FD\u5BA3\u671D\u81E3",
      kami: "\u307F\u304B\u304D\u3082\u308A \u885B\u58EB\u306E\u305F\u304F\u706B\u306E \u591C\u306F\u71C3\u3048",
      kamiReading: "\u307F\u304B\u304D\u3082\u308A\u3091\u3058\u306E\u305F\u304F\u3072\u306E\u3088\u308B\u306F\u3082\u3048",
      shimo: "\u663C\u306F\u6D88\u3048\u3064\u3064 \u3082\u306E\u3092\u3053\u305D\u601D\u3078",
      shimoReading: "\u3072\u308B\u306F\u304D\u3048\u3064\u3064\u3082\u306E\u3092\u3053\u305D\u304A\u3082\u3078",
      shimoLines: ["\u3072\u308B\u306F\u304D\u3048", "\u3064\u3064\u3082\u306E\u3092", "\u3053\u305D\u304A\u3082\u3078"],
      kimariji: "\u307F\u304B\u304D",
      goro: "\u78E8\u304D\u3082\u663C",
      goroReading: "\u307F\u304C\u304D\u3082\u3000\u3072\u308B",
      artIndex: 48
    },
    {
      id: 50,
      poet: "\u85E4\u539F\u7FA9\u5B5D",
      kami: "\u541B\u304C\u305F\u3081 \u60DC\u3057\u304B\u3089\u3056\u308A\u3057 \u547D\u3055\u3078",
      kamiReading: "\u304D\u307F\u304C\u305F\u3081\u3092\u3057\u304B\u3089\u3056\u308A\u3057\u3044\u306E\u3061\u3055\u3078",
      shimo: "\u9577\u304F\u3082\u304C\u306A\u3068 \u601D\u3072\u3051\u308B\u304B\u306A",
      shimoReading: "\u306A\u304C\u304F\u3082\u304C\u306A\u3068\u304A\u3082\u3072\u3051\u308B\u304B\u306A",
      shimoLines: ["\u306A\u304C\u304F\u3082\u304C", "\u306A\u3068\u304A\u3082\u3072", "\u3051\u308B\u304B\u306A"],
      kimariji: "\u304D\u307F\u304C\u305F\u3081\u3092",
      goro: "\u541B\u304C\u305F\u3081\u3001\u5C3E\u9577\u304F",
      goroReading: "\u304D\u307F\u304C\u305F\u3081\u3001\u304A\u3000\u306A\u304C\u304F",
      artIndex: 49
    },
    {
      id: 51,
      poet: "\u85E4\u539F\u5B9F\u65B9\u671D\u81E3",
      kami: "\u304B\u304F\u3068\u3060\u306B \u3048\u3084\u306F\u3044\u3076\u304D\u306E \u3055\u3057\u3082\u8349",
      kamiReading: "\u304B\u304F\u3068\u3060\u306B\u3048\u3084\u306F\u3044\u3076\u304D\u306E\u3055\u3057\u3082\u3050\u3055",
      shimo: "\u3055\u3057\u3082\u77E5\u3089\u3058\u306A \u71C3\u3086\u308B\u601D\u3072\u3092",
      shimoReading: "\u3055\u3057\u3082\u3057\u3089\u3058\u306A\u3082\u3086\u308B\u304A\u3082\u3072\u3092",
      shimoLines: ["\u3055\u3057\u3082\u3057\u3089", "\u3058\u306A\u3082\u3086\u308B", "\u304A\u3082\u3072\u3092"],
      kimariji: "\u304B\u304F",
      goro: "\u66F8\u304F\u3055",
      goroReading: "\u304B\u304F\u3000\u3055",
      artIndex: 50
    },
    {
      id: 52,
      poet: "\u85E4\u539F\u9053\u4FE1\u671D\u81E3",
      kami: "\u660E\u3051\u306C\u308C\u3070 \u66AE\u308B\u308B\u3082\u306E\u3068\u306F \u77E5\u308A\u306A\u304C\u3089",
      kamiReading: "\u3042\u3051\u306C\u308C\u3070\u304F\u308B\u308B\u3082\u306E\u3068\u306F\u3057\u308A\u306A\u304C\u3089",
      shimo: "\u306A\u307B\u6068\u3081\u3057\u304D \u671D\u307C\u3089\u3051\u304B\u306A",
      shimoReading: "\u306A\u307B\u3046\u3089\u3081\u3057\u304D\u3042\u3055\u307C\u3089\u3051\u304B\u306A",
      shimoLines: ["\u306A\u307B\u3046\u3089\u3081", "\u3057\u304D\u3042\u3055\u307C", "\u3089\u3051\u304B\u306A"],
      kimariji: "\u3042\u3051",
      goro: "\u958B\u3051\u306A\u3001\u307B\u3049\u3089",
      goroReading: "\u3042\u3051\u306A\u3000\u307B\u3049\u3089",
      artIndex: 51
    },
    {
      id: 53,
      poet: "\u53F3\u5927\u5C06\u9053\u7DB1\u6BCD",
      kami: "\u5606\u304D\u3064\u3064 \u3072\u3068\u308A\u5BDD\u308B\u591C\u306E \u660E\u304F\u308B\u9593\u306F",
      kamiReading: "\u306A\u3052\u304D\u3064\u3064\u3072\u3068\u308A\u306C\u308B\u3088\u306E\u3042\u304F\u308B\u307E\u306F",
      shimo: "\u3044\u304B\u306B\u4E45\u3057\u304D \u3082\u306E\u3068\u304B\u306F\u77E5\u308B",
      shimoReading: "\u3044\u304B\u306B\u3072\u3055\u3057\u304D\u3082\u306E\u3068\u304B\u306F\u3057\u308B",
      shimoLines: ["\u3044\u304B\u306B\u3072\u3055", "\u3057\u304D\u3082\u306E\u3068", "\u304B\u306F\u3057\u308B"],
      kimariji: "\u306A\u3052\u304D",
      goro: "\u5606\u304D\u30A4\u30AB",
      goroReading: "\u306A\u3052\u304D\u3000\u30A4\u30AB",
      artIndex: 52
    },
    {
      id: 54,
      poet: "\u5100\u540C\u4E09\u53F8\u6BCD",
      kami: "\u5FD8\u308C\u3058\u306E \u884C\u304F\u672B\u307E\u3067\u306F \u304B\u305F\u3051\u308C\u3070",
      kamiReading: "\u308F\u3059\u308C\u3058\u306E\u3086\u304F\u3059\u3091\u307E\u3067\u306F\u304B\u305F\u3051\u308C\u3070",
      shimo: "\u3051\u3075\u3092\u9650\u308A\u306E \u547D\u3068\u3082\u304C\u306A",
      shimoReading: "\u3051\u3075\u3092\u304B\u304E\u308A\u306E\u3044\u306E\u3061\u3068\u3082\u304C\u306A",
      shimoLines: ["\u3051\u3075\u3092\u304B\u304E", "\u308A\u306E\u3044\u306E\u3061", "\u3068\u3082\u304C\u306A"],
      kimariji: "\u308F\u3059\u308C",
      goro: "\u5FD8\u308C\u3058\u4ECA\u65E5\u3092",
      goroReading: "\u308F\u3059\u308C\u3058\u3000\u304D\u3087\u3046\u3092",
      artIndex: 53
    },
    {
      id: 55,
      poet: "\u5927\u7D0D\u8A00\u516C\u4EFB",
      kami: "\u6EDD\u306E\u97F3\u306F \u7D76\u3048\u3066\u4E45\u3057\u304F \u306A\u308A\u306C\u308C\u3069",
      kamiReading: "\u305F\u304D\u306E\u304A\u3068\u306F\u305F\u3048\u3066\u3072\u3055\u3057\u304F\u306A\u308A\u306C\u308C\u3069",
      shimo: "\u540D\u3053\u305D\u6D41\u308C\u3066 \u306A\u307B\u805E\u3053\u3048\u3051\u308C",
      shimoReading: "\u306A\u3053\u305D\u306A\u304C\u308C\u3066\u306A\u307B\u304D\u3053\u3048\u3051\u308C",
      shimoLines: ["\u306A\u3053\u305D\u306A\u304C", "\u308C\u3066\u306A\u307B\u304D", "\u3053\u3048\u3051\u308C"],
      kimariji: "\u305F\u304D",
      goro: "\u6EDD\u306E\u540D\u3053\u305D",
      goroReading: "\u305F\u304D\u306E\u3000\u306A\u3053\u305D",
      artIndex: 54
    },
    {
      id: 56,
      poet: "\u548C\u6CC9\u5F0F\u90E8",
      kami: "\u3042\u3089\u3056\u3089\u3080 \u3053\u306E\u4E16\u306E\u307B\u304B\u306E \u601D\u3072\u51FA\u306B",
      kamiReading: "\u3042\u3089\u3056\u3089\u3080\u3053\u306E\u3088\u306E\u307B\u304B\u306E\u304A\u3082\u3072\u3067\u306B",
      shimo: "\u3044\u307E\u3072\u3068\u305F\u3073\u306E \u9022\u3075\u3053\u3068\u3082\u304C\u306A",
      shimoReading: "\u3044\u307E\u3072\u3068\u305F\u3073\u306E\u3042\u3075\u3053\u3068\u3082\u304C\u306A",
      shimoLines: ["\u3044\u307E\u3072\u3068\u305F", "\u3073\u306E\u3042\u3075\u3053", "\u3068\u3082\u304C\u306A"],
      kimariji: "\u3042\u3089\u3056",
      goro: "\u3042\u3089\u3056\u3089\u3093\u4ECA\u4E00\u5EA6\u306E\u4F1A\u3046",
      goroReading: "\u3042\u3089\u3056\u3089\u3093\u3000\u3044\u307E\u3072\u3068\u305F\u3073\u306E\u3042\u3046",
      artIndex: 55
    },
    {
      id: 57,
      poet: "\u7D2B\u5F0F\u90E8",
      kami: "\u3081\u3050\u308A\u9022\u3072\u3066 \u898B\u3057\u3084\u305D\u308C\u3068\u3082 \u308F\u304B\u306C\u9593\u306B",
      kamiReading: "\u3081\u3050\u308A\u3042\u3072\u3066\u307F\u3057\u3084\u305D\u308C\u3068\u3082\u308F\u304B\u306C\u307E\u306B",
      shimo: "\u96F2\u304C\u304F\u308C\u306B\u3057 \u591C\u534A\u306E\u6708\u304B\u306A",
      shimoReading: "\u304F\u3082\u304C\u304F\u308C\u306B\u3057\u3088\u306F\u306E\u3064\u304D\u304B\u306A",
      shimoLines: ["\u304F\u3082\u304C\u304F\u308C", "\u306B\u3057\u3088\u306F\u306E", "\u3064\u304D\u304B\u306A"],
      kimariji: "\u3081",
      goro: "\u30E1\u30B0\u3001\u96F2\u96A0\u308C",
      goroReading: "\u30E1\u30B0\u3000\u304F\u3082\u304C\u304F\u308C",
      artIndex: 56
    },
    {
      id: 58,
      poet: "\u5927\u5F10\u4E09\u4F4D",
      kami: "\u6709\u99AC\u5C71 \u732A\u540D\u306E\u7B39\u539F \u98A8\u5439\u3051\u3070",
      kamiReading: "\u3042\u308A\u307E\u3084\u307E\u3090\u306A\u306E\u3055\u3055\u306F\u3089\u304B\u305C\u3075\u3051\u3070",
      shimo: "\u3044\u3067\u305D\u3088\u4EBA\u3092 \u5FD8\u308C\u3084\u306F\u3059\u308B",
      shimoReading: "\u3044\u3067\u305D\u3088\u3072\u3068\u3092\u308F\u3059\u308C\u3084\u306F\u3059\u308B",
      shimoLines: ["\u3044\u3067\u305D\u3088\u3072", "\u3068\u3092\u308F\u3059\u308C", "\u3084\u306F\u3059\u308B"],
      kimariji: "\u3042\u308A\u307E",
      goro: "\u6709\u99AC\u3001\u3044\u30FC\u3067",
      goroReading: "\u3042\u308A\u307E\u3000\u3044\u30FC\u3067",
      artIndex: 57
    },
    {
      id: 59,
      poet: "\u8D64\u67D3\u885B\u9580",
      kami: "\u3084\u3059\u3089\u306F\u3067 \u5BDD\u306A\u307E\u3057\u3082\u306E\u3092 \u3055\u591C\u3075\u3051\u3066",
      kamiReading: "\u3084\u3059\u3089\u306F\u3067\u306D\u306A\u307E\u3057\u3082\u306E\u3092\u3055\u3088\u3075\u3051\u3066",
      shimo: "\u304B\u305F\u3076\u304F\u307E\u3067\u306E \u6708\u3092\u898B\u3057\u304B\u306A",
      shimoReading: "\u304B\u305F\u3076\u304F\u307E\u3067\u306E\u3064\u304D\u3092\u307F\u3057\u304B\u306A",
      shimoLines: ["\u304B\u305F\u3076\u304F\u307E", "\u3067\u306E\u3064\u304D\u3092", "\u307F\u3057\u304B\u306A"],
      kimariji: "\u3084\u3059",
      goro: "\u5B89\u304B\u3063\u305F",
      goroReading: "\u3084\u3059\u3000\u304B\u3063\u305F",
      artIndex: 58
    },
    {
      id: 60,
      poet: "\u5C0F\u5F0F\u90E8\u5185\u4F8D",
      kami: "\u5927\u6C5F\u5C71 \u3044\u304F\u91CE\u306E\u9053\u306E \u9060\u3051\u308C\u3070",
      kamiReading: "\u304A\u304A\u3048\u3084\u307E\u3044\u304F\u306E\u306E\u307F\u3061\u306E\u3068\u307B\u3051\u308C\u3070",
      shimo: "\u307E\u3060\u3075\u307F\u3082\u307F\u305A \u5929\u306E\u6A4B\u7ACB",
      shimoReading: "\u307E\u3060\u3075\u307F\u3082\u307F\u305A\u3042\u307E\u306E\u306F\u3057\u3060\u3066",
      shimoLines: ["\u307E\u3060\u3075\u307F\u3082", "\u307F\u305A\u3042\u307E\u306E", "\u306F\u3057\u3060\u3066"],
      kimariji: "\u304A\u304A\u3048",
      goro: "\u5927\u6C5F\u3001\u307E\u3060\uFF1F",
      goroReading: "\u304A\u304A\u3048\u3000\u307E\u3060\uFF1F",
      artIndex: 59
    },
    {
      id: 61,
      poet: "\u4F0A\u52E2\u5927\u8F14",
      kami: "\u3044\u306B\u3057\u3078\u306E \u5948\u826F\u306E\u90FD\u306E \u516B\u91CD\u685C",
      kamiReading: "\u3044\u306B\u3057\u3078\u306E\u306A\u3089\u306E\u307F\u3084\u3053\u306E\u3084\u3078\u3056\u304F\u3089",
      shimo: "\u3051\u3075\u4E5D\u91CD\u306B \u306B\u307B\u3072\u306C\u308B\u304B\u306A",
      shimoReading: "\u3051\u3075\u3053\u3053\u306E\u3078\u306B\u306B\u307B\u3072\u306C\u308B\u304B\u306A",
      shimoLines: ["\u3051\u3075\u3053\u3053\u306E", "\u3078\u306B\u306B\u307B\u3072", "\u306C\u308B\u304B\u306A"],
      kimariji: "\u3044\u306B",
      goro: "\u53E4\u306E\u4EAC\u5B50",
      goroReading: "\u3044\u306B\u3057\u3048\u306E\u3000\u304D\u3087\u3046\u3053",
      artIndex: 60
    },
    {
      id: 62,
      poet: "\u6E05\u5C11\u7D0D\u8A00",
      kami: "\u591C\u3092\u3053\u3081\u3066 \u9CE5\u306E\u305D\u3089\u97F3\u306F \u306F\u304B\u308B\u3068\u3082",
      kamiReading: "\u3088\u3092\u3053\u3081\u3066\u3068\u308A\u306E\u305D\u3089\u306D\u306F\u306F\u304B\u308B\u3068\u3082",
      shimo: "\u3088\u306B\u9022\u5742\u306E \u95A2\u306F\u3086\u308B\u3055\u3058",
      shimoReading: "\u3088\u306B\u3042\u3075\u3055\u304B\u306E\u305B\u304D\u306F\u3086\u308B\u3055\u3058",
      shimoLines: ["\u3088\u306B\u3042\u3075\u3055", "\u304B\u306E\u305B\u304D\u306F", "\u3086\u308B\u3055\u3058"],
      kimariji: "\u3088\u3092",
      goro: "\u3088\u3092\u3088\u306B",
      goroReading: "\u3088\u3092\u3000\u3088\u306B",
      artIndex: 61
    },
    {
      id: 63,
      poet: "\u5DE6\u4EAC\u5927\u592B\u9053\u96C5",
      kami: "\u4ECA\u306F\u305F\u3060 \u601D\u3072\u7D76\u3048\u306A\u3080 \u3068\u3070\u304B\u308A\u3092",
      kamiReading: "\u3044\u307E\u306F\u305F\u3060\u304A\u3082\u3072\u305F\u3048\u306A\u3080\u3068\u3070\u304B\u308A\u3092",
      shimo: "\u4EBA\u3065\u3066\u306A\u3089\u3067 \u3044\u3075\u3088\u3057\u3082\u304C\u306A",
      shimoReading: "\u3072\u3068\u3065\u3066\u306A\u3089\u3067\u3044\u3075\u3088\u3057\u3082\u304C\u306A",
      shimoLines: ["\u3072\u3068\u3065\u3066\u306A", "\u3089\u3067\u3044\u3075\u3088", "\u3057\u3082\u304C\u306A"],
      kimariji: "\u3044\u307E\u306F",
      goro: "\u4ECA\u306F\u4E00\u3064",
      goroReading: "\u3044\u307E\u306F\u3000\u3072\u3068\u3064",
      artIndex: 62
    },
    {
      id: 64,
      poet: "\u6A29\u4E2D\u7D0D\u8A00\u5B9A\u983C",
      kami: "\u671D\u307C\u3089\u3051 \u5B87\u6CBB\u306E\u5DDD\u9727 \u305F\u3048\u3060\u3048\u306B",
      kamiReading: "\u3042\u3055\u307C\u3089\u3051\u3046\u3062\u306E\u304B\u306F\u304E\u308A\u305F\u3048\u3060\u3048\u306B",
      shimo: "\u3042\u3089\u306F\u308C\u308F\u305F\u308B \u702C\u3005\u306E\u7DB2\u4EE3\u6728",
      shimoReading: "\u3042\u3089\u306F\u308C\u308F\u305F\u308B\u305B\u305C\u306E\u3042\u3058\u308D\u304E",
      shimoLines: ["\u3042\u3089\u306F\u308C\u308F", "\u305F\u308B\u305B\u305C\u306E", "\u3042\u3058\u308D\u304E"],
      kimariji: "\u3042\u3055\u307C\u3089\u3051\u3046",
      goro: "\u671D\u307C\u3089\u3051\u5B87\u6CBB\u3001\u73FE\u308C\u308B",
      goroReading: "\u3042\u3055\u307C\u3089\u3051\u3046\u3058\u3000\u3042\u3089\u308F\u308C\u308B",
      artIndex: 63
    },
    {
      id: 65,
      poet: "\u76F8\u6A21",
      kami: "\u6068\u307F\u308F\u3073 \u307B\u3055\u306C\u8896\u3060\u306B \u3042\u308B\u3082\u306E\u3092",
      kamiReading: "\u3046\u3089\u307F\u308F\u3073\u307B\u3055\u306C\u305D\u3067\u3060\u306B\u3042\u308B\u3082\u306E\u3092",
      shimo: "\u604B\u306B\u673D\u3061\u306A\u3080 \u540D\u3053\u305D\u60DC\u3057\u3051\u308C",
      shimoReading: "\u3053\u3072\u306B\u304F\u3061\u306A\u3080\u306A\u3053\u305D\u3092\u3057\u3051\u308C",
      shimoLines: ["\u3053\u3072\u306B\u304F\u3061", "\u306A\u3080\u306A\u3053\u305D", "\u3092\u3057\u3051\u308C"],
      kimariji: "\u3046\u3089",
      goro: "\u88CF\u306E\u9BC9\u306B",
      goroReading: "\u3046\u3089\u306E\u3000\u3053\u3044\u306B",
      artIndex: 64
    },
    {
      id: 66,
      poet: "\u524D\u5927\u50E7\u6B63\u884C\u5C0A",
      kami: "\u3082\u308D\u3068\u3082\u306B \u3042\u306F\u308C\u3068\u601D\u3078 \u5C71\u685C",
      kamiReading: "\u3082\u308D\u3068\u3082\u306B\u3042\u306F\u308C\u3068\u304A\u3082\u3078\u3084\u307E\u3056\u304F\u3089",
      shimo: "\u82B1\u3088\u308A\u307B\u304B\u306B \u77E5\u308B\u4EBA\u3082\u306A\u3057",
      shimoReading: "\u306F\u306A\u3088\u308A\u307B\u304B\u306B\u3057\u308B\u3072\u3068\u3082\u306A\u3057",
      shimoLines: ["\u306F\u306A\u3088\u308A\u307B", "\u304B\u306B\u3057\u308B\u3072", "\u3068\u3082\u306A\u3057"],
      kimariji: "\u3082\u308D",
      goro: "\u3082\u308D\u3068\u3082\u306B\u82B1\u3088",
      goroReading: "\u3082\u308D\u3068\u3082\u306B\u3000\u306F\u306A\u3088",
      artIndex: 65
    },
    {
      id: 67,
      poet: "\u5468\u9632\u5185\u4F8D",
      kami: "\u6625\u306E\u591C\u306E \u5922\u3070\u304B\u308A\u306A\u308B \u624B\u6795\u306B",
      kamiReading: "\u306F\u308B\u306E\u3088\u306E\u3086\u3081\u3070\u304B\u308A\u306A\u308B\u305F\u307E\u304F\u3089\u306B",
      shimo: "\u304B\u3072\u306A\u304F\u7ACB\u305F\u3080 \u540D\u3053\u305D\u60DC\u3057\u3051\u308C",
      shimoReading: "\u304B\u3072\u306A\u304F\u305F\u305F\u3080\u306A\u3053\u305D\u3092\u3057\u3051\u308C",
      shimoLines: ["\u304B\u3072\u306A\u304F\u305F", "\u305F\u3080\u306A\u3053\u305D", "\u3092\u3057\u3051\u308C"],
      kimariji: "\u306F\u308B\u306E",
      goro: "\u6625\u306E\u8C9D",
      goroReading: "\u306F\u308B\u306E\u3000\u304B\u3044",
      artIndex: 66
    },
    {
      id: 68,
      poet: "\u4E09\u6761\u9662",
      kami: "\u5FC3\u306B\u3082 \u3042\u3089\u3067\u3046\u304D\u4E16\u306B \u306A\u304C\u3089\u3078\u3070",
      kamiReading: "\u3053\u3053\u308D\u306B\u3082\u3042\u3089\u3067\u3046\u304D\u3088\u306B\u306A\u304C\u3089\u3078\u3070",
      shimo: "\u604B\u3057\u304B\u308B\u3079\u304D \u591C\u534A\u306E\u6708\u304B\u306A",
      shimoReading: "\u3053\u3072\u3057\u304B\u308B\u3079\u304D\u3088\u306F\u306E\u3064\u304D\u304B\u306A",
      shimoLines: ["\u3053\u3072\u3057\u304B\u308B", "\u3079\u304D\u3088\u306F\u306E", "\u3064\u304D\u304B\u306A"],
      kimariji: "\u3053\u3053\u308D\u306B",
      goro: "\u5FC3\u306B\u5C0F\u77F3",
      goroReading: "\u3053\u3053\u308D\u306B\u3000\u3053\u3044\u3057",
      artIndex: 67
    },
    {
      id: 69,
      poet: "\u80FD\u56E0\u6CD5\u5E2B",
      kami: "\u5D50\u5439\u304F \u4E09\u5BA4\u306E\u5C71\u306E \u3082\u307F\u3062\u8449\u306F",
      kamiReading: "\u3042\u3089\u3057\u3075\u304F\u307F\u3080\u308D\u306E\u3084\u307E\u306E\u3082\u307F\u3062\u3070\u306F",
      shimo: "\u7ADC\u7530\u306E\u5DDD\u306E \u9326\u306A\u308A\u3051\u308A",
      shimoReading: "\u305F\u3064\u305F\u306E\u304B\u306F\u306E\u306B\u3057\u304D\u306A\u308A\u3051\u308A",
      shimoLines: ["\u305F\u3064\u305F\u306E\u304B", "\u306F\u306E\u306B\u3057\u304D", "\u306A\u308A\u3051\u308A"],
      kimariji: "\u3042\u3089\u3057",
      goro: "\u5D50\u305F\u3064",
      goroReading: "\u3042\u3089\u3057\u3000\u305F\u3064",
      artIndex: 68
    },
    {
      id: 70,
      poet: "\u826F\u66B9\u6CD5\u5E2B",
      kami: "\u3055\u3073\u3057\u3055\u306B \u5BBF\u3092\u7ACB\u3061\u51FA\u3067\u3066 \u306A\u304C\u3080\u308C\u3070",
      kamiReading: "\u3055\u3073\u3057\u3055\u306B\u3084\u3069\u3092\u305F\u3061\u3044\u3067\u3066\u306A\u304C\u3080\u308C\u3070",
      shimo: "\u3044\u3065\u3053\u3082\u540C\u3058 \u79CB\u306E\u5915\u3050\u308C",
      shimoReading: "\u3044\u3065\u3053\u3082\u304A\u306A\u3058\u3042\u304D\u306E\u3086\u3075\u3050\u308C",
      shimoLines: ["\u3044\u3065\u3053\u3082\u304A", "\u306A\u3058\u3042\u304D\u306E", "\u3086\u3075\u3050\u308C"],
      kimariji: "\u3055",
      goro: "\u3055\u3041\u3001\u3044\u3065\u3053\uFF1F",
      goroReading: "\u3055\u3041\u3000\u3044\u3065\u3053\uFF1F",
      artIndex: 69
    },
    {
      id: 71,
      poet: "\u5927\u7D0D\u8A00\u7D4C\u4FE1",
      kami: "\u5915\u3055\u308C\u3070 \u9580\u7530\u306E\u7A32\u8449 \u304A\u3068\u3065\u308C\u3066",
      kamiReading: "\u3086\u3075\u3055\u308C\u3070\u304B\u3069\u305F\u306E\u3044\u306A\u3070\u304A\u3068\u3065\u308C\u3066",
      shimo: "\u8606\u306E\u307E\u308D\u3084\u306B \u79CB\u98A8\u305E\u5439\u304F",
      shimoReading: "\u3042\u3057\u306E\u307E\u308D\u3084\u306B\u3042\u304D\u304B\u305C\u305E\u3075\u304F",
      shimoLines: ["\u3042\u3057\u306E\u307E\u308D", "\u3084\u306B\u3042\u304D\u304B", "\u305C\u305E\u3075\u304F"],
      kimariji: "\u3086\u3075",
      goro: "\u8A00\u3046\u8DB3",
      goroReading: "\u3044\u3046\u3000\u3042\u3057",
      artIndex: 70
    },
    {
      id: 72,
      poet: "\u7950\u5B50\u5185\u89AA\u738B\u5BB6\u7D00\u4F0A",
      kami: "\u97F3\u306B\u805E\u304F \u9AD8\u5E2B\u306E\u6D5C\u306E \u3042\u3060\u6CE2\u306F",
      kamiReading: "\u304A\u3068\u306B\u304D\u304F\u305F\u304B\u3057\u306E\u306F\u307E\u306E\u3042\u3060\u306A\u307F\u306F",
      shimo: "\u304B\u3051\u3058\u3084\u8896\u306E \u306C\u308C\u3082\u3053\u305D\u3059\u308C",
      shimoReading: "\u304B\u3051\u3058\u3084\u305D\u3067\u306E\u306C\u308C\u3082\u3053\u305D\u3059\u308C",
      shimoLines: ["\u304B\u3051\u3058\u3084\u305D", "\u3067\u306E\u306C\u308C\u3082", "\u3053\u305D\u3059\u308C"],
      kimariji: "\u304A\u3068",
      goro: "\u97F3\u3092\u304B\u3051\u308B",
      goroReading: "\u304A\u3068\u3092\u3000\u304B\u3051\u308B",
      artIndex: 71
    },
    {
      id: 73,
      poet: "\u524D\u6A29\u4E2D\u7D0D\u8A00\u5321\u623F",
      kami: "\u9AD8\u7802\u306E \u5C3E\u306E\u4E0A\u306E\u685C \u54B2\u304D\u306B\u3051\u308A",
      kamiReading: "\u305F\u304B\u3055\u3054\u306E\u3092\u306E\u3078\u306E\u3055\u304F\u3089\u3055\u304D\u306B\u3051\u308A",
      shimo: "\u5916\u5C71\u306E\u971E \u7ACB\u305F\u305A\u3082\u3042\u3089\u306A\u3080",
      shimoReading: "\u3068\u3084\u307E\u306E\u304B\u3059\u307F\u305F\u305F\u305A\u3082\u3042\u3089\u306A\u3080",
      shimoLines: ["\u3068\u3084\u307E\u306E\u304B", "\u3059\u307F\u305F\u305F\u305A", "\u3082\u3042\u3089\u306A\u3080"],
      kimariji: "\u305F\u304B",
      goro: "\u9DF9\u3068\u5C71",
      goroReading: "\u305F\u304B\u3000\u3068\u3084\u307E",
      artIndex: 72
    },
    {
      id: 74,
      poet: "\u6E90\u4FCA\u983C\u671D\u81E3",
      kami: "\u6182\u304B\u308A\u3051\u308B \u4EBA\u3092\u521D\u702C\u306E \u5C71\u304A\u308D\u3057\u3088",
      kamiReading: "\u3046\u304B\u308A\u3051\u308B\u3072\u3068\u3092\u306F\u3064\u305B\u306E\u3084\u307E\u304A\u308D\u3057\u3088",
      shimo: "\u306F\u3052\u3057\u304B\u308C\u3068\u306F \u7948\u3089\u306C\u3082\u306E\u3092",
      shimoReading: "\u306F\u3052\u3057\u304B\u308C\u3068\u306F\u3044\u306E\u3089\u306C\u3082\u306E\u3092",
      shimoLines: ["\u306F\u3052\u3057\u304B\u308C", "\u3068\u306F\u3044\u306E\u3089", "\u306C\u3082\u306E\u3092"],
      kimariji: "\u3046\u304B",
      goro: "\u3046\u3063\u304B\u308A\u30CF\u30B2",
      goroReading: "\u3046\u3063\u304B\u308A\u3000\u30CF\u30B2",
      artIndex: 73
    },
    {
      id: 75,
      poet: "\u85E4\u539F\u57FA\u4FCA",
      kami: "\u5951\u308A\u304A\u304D\u3057 \u3055\u305B\u3082\u304C\u9732\u3092 \u547D\u306B\u3066",
      kamiReading: "\u3061\u304E\u308A\u304A\u304D\u3057\u3055\u305B\u3082\u304C\u3064\u3086\u3092\u3044\u306E\u3061\u306B\u3066",
      shimo: "\u3042\u306F\u308C\u4ECA\u5E74\u306E \u79CB\u3082\u3044\u306C\u3081\u308A",
      shimoReading: "\u3042\u306F\u308C\u3053\u3068\u3057\u306E\u3042\u304D\u3082\u3044\u306C\u3081\u308A",
      shimoLines: ["\u3042\u306F\u308C\u3053\u3068", "\u3057\u306E\u3042\u304D\u3082", "\u3044\u306C\u3081\u308A"],
      kimariji: "\u3061\u304E\u308A\u304A",
      goro: "\u5343\u5207\u308A\u5C3E\u3001\u54C0\u308C",
      goroReading: "\u3061\u304E\u308A\u304A\u3000\u3042\u308F\u308C",
      artIndex: 74
    },
    {
      id: 76,
      poet: "\u6CD5\u6027\u5BFA\u5165\u9053\u524D\u95A2\u767D\u592A\u653F\u5927\u81E3",
      kami: "\u308F\u305F\u306E\u539F \u6F15\u304E\u51FA\u3067\u3066\u307F\u308C\u3070 \u4E45\u65B9\u306E",
      kamiReading: "\u308F\u305F\u306E\u306F\u3089\u3053\u304E\u3044\u3067\u3066\u307F\u308C\u3070\u3072\u3055\u304B\u305F\u306E",
      shimo: "\u96F2\u3090\u306B\u307E\u304C\u3075 \u6C96\u3064\u767D\u6CE2",
      shimoReading: "\u304F\u3082\u3090\u306B\u307E\u304C\u3075\u304A\u304D\u3064\u3057\u3089\u306A\u307F",
      shimoLines: ["\u304F\u3082\u3090\u306B\u307E", "\u304C\u3075\u304A\u304D\u3064", "\u3057\u3089\u306A\u307F"],
      kimariji: "\u308F\u305F\u306E\u306F\u3089\u3053",
      goro: "\u308F\u305F\u306E\u539F\u3000\u5B50\u8718\u86DB\u3044\u308B",
      goroReading: "\u308F\u305F\u306E\u306F\u3089\u3000\u3053\u3050\u3082\u3044\u308B",
      artIndex: 75
    },
    {
      id: 77,
      poet: "\u5D07\u5FB3\u9662",
      kami: "\u702C\u3092\u306F\u3084\u307F \u5CA9\u306B\u305B\u304B\u308B\u308B \u6EDD\u5DDD\u306E",
      kamiReading: "\u305B\u3092\u306F\u3084\u307F\u3044\u308F\u306B\u305B\u304B\u308B\u308B\u305F\u304D\u304C\u306F\u306E",
      shimo: "\u308F\u308C\u3066\u3082\u672B\u306B \u9022\u306F\u3080\u3068\u305E\u601D\u3075",
      shimoReading: "\u308F\u308C\u3066\u3082\u3059\u3091\u306B\u3042\u306F\u3080\u3068\u305E\u304A\u3082\u3075",
      shimoLines: ["\u308F\u308C\u3066\u3082\u3059", "\u3091\u306B\u3042\u306F\u3080", "\u3068\u305E\u304A\u3082\u3075"],
      kimariji: "\u305B",
      goro: "\u80CC\u5272\u308C",
      goroReading: "\u305B\u3000\u308F\u308C",
      artIndex: 76
    },
    {
      id: 78,
      poet: "\u6E90\u517C\u660C",
      kami: "\u6DE1\u8DEF\u5CF6 \u901A\u3075\u5343\u9CE5\u306E \u9CF4\u304F\u58F0\u306B",
      kamiReading: "\u3042\u306F\u3062\u3057\u307E\u304B\u3088\u3075\u3061\u3069\u308A\u306E\u306A\u304F\u3053\u3091\u306B",
      shimo: "\u3044\u304F\u591C\u5BDD\u899A\u3081\u306C \u9808\u78E8\u306E\u95A2\u5B88",
      shimoReading: "\u3044\u304F\u3088\u306D\u3056\u3081\u306C\u3059\u307E\u306E\u305B\u304D\u3082\u308A",
      shimoLines: ["\u3044\u304F\u3088\u306D\u3056", "\u3081\u306C\u3059\u307E\u306E", "\u305B\u304D\u3082\u308A"],
      kimariji: "\u3042\u306F\u3062",
      goro: "\u6DE1\u8DEF\u5CF6\u884C\u304F\u3088",
      goroReading: "\u3042\u308F\u3058\u3057\u307E\u3000\u3044\u304F\u3088",
      artIndex: 77
    },
    {
      id: 79,
      poet: "\u5DE6\u4EAC\u5927\u592B\u9855\u8F14",
      kami: "\u79CB\u98A8\u306B \u305F\u306A\u3073\u304F\u96F2\u306E \u7D76\u3048\u9593\u3088\u308A",
      kamiReading: "\u3042\u304D\u304B\u305C\u306B\u305F\u306A\u3073\u304F\u304F\u3082\u306E\u305F\u3048\u307E\u3088\u308A",
      shimo: "\u3082\u308C\u51FA\u3065\u308B\u6708\u306E \u5F71\u306E\u3055\u3084\u3051\u3055",
      shimoReading: "\u3082\u308C\u3044\u3065\u308B\u3064\u304D\u306E\u304B\u3052\u306E\u3055\u3084\u3051\u3055",
      shimoLines: ["\u3082\u308C\u3044\u3065\u308B", "\u3064\u304D\u306E\u304B\u3052", "\u306E\u3055\u3084\u3051\u3055"],
      kimariji: "\u3042\u304D\u304B",
      goro: "\u79CB\u98A8\u3001\u3082\u308C\u51FA\u3065\u308B",
      goroReading: "\u3042\u304D\u304B\u305C\u3000\u3082\u308C\u3044\u3065\u308B",
      artIndex: 78
    },
    {
      id: 80,
      poet: "\u5F85\u8CE2\u9580\u9662\u5800\u6CB3",
      kami: "\u9577\u304B\u3089\u3080 \u5FC3\u3082\u77E5\u3089\u305A \u9ED2\u9AEA\u306E",
      kamiReading: "\u306A\u304C\u304B\u3089\u3080\u3053\u3053\u308D\u3082\u3057\u3089\u305A\u304F\u308D\u304B\u307F\u306E",
      shimo: "\u4E71\u308C\u3066\u3051\u3055\u306F \u3082\u306E\u3092\u3053\u305D\u601D\u3078",
      shimoReading: "\u307F\u3060\u308C\u3066\u3051\u3055\u306F\u3082\u306E\u3092\u3053\u305D\u304A\u3082\u3078",
      shimoLines: ["\u307F\u3060\u308C\u3066\u3051", "\u3055\u306F\u3082\u306E\u3092", "\u3053\u305D\u304A\u3082\u3078"],
      kimariji: "\u306A\u304C\u304B",
      goro: "\u9577\u304B\u3089\u3001\u4E71\u308C\u3066",
      goroReading: "\u306A\u304C\u304B\u3089\u3000\u307F\u3060\u308C\u3066",
      artIndex: 79
    },
    {
      id: 81,
      poet: "\u5F8C\u5FB3\u5927\u5BFA\u5DE6\u5927\u81E3",
      kami: "\u307B\u3068\u3068\u304E\u3059 \u9CF4\u304D\u3064\u308B\u65B9\u3092 \u306A\u304C\u3080\u308C\u3070",
      kamiReading: "\u307B\u3068\u3068\u304E\u3059\u306A\u304D\u3064\u308B\u304B\u305F\u3092\u306A\u304C\u3080\u308C\u3070",
      shimo: "\u305F\u3060\u6709\u660E\u306E \u6708\u305E\u6B8B\u308C\u308B",
      shimoReading: "\u305F\u3060\u3042\u308A\u3042\u3051\u306E\u3064\u304D\u305E\u306E\u3053\u308C\u308B",
      shimoLines: ["\u305F\u3060\u3042\u308A\u3042", "\u3051\u306E\u3064\u304D\u305E", "\u306E\u3053\u308C\u308B"],
      kimariji: "\u307B",
      goro: "\u307B\u3068\u3068\u304E\u3059\u306F\u30BF\u30C0",
      goroReading: "\u307B\u3068\u3068\u304E\u3059\u306F\u3000\u305F\u3060",
      artIndex: 80
    },
    {
      id: 82,
      poet: "\u9053\u56E0\u6CD5\u5E2B",
      kami: "\u601D\u3072\u308F\u3073 \u3055\u3066\u3082\u547D\u306F \u3042\u308B\u3082\u306E\u3092",
      kamiReading: "\u304A\u3082\u3072\u308F\u3073\u3055\u3066\u3082\u3044\u306E\u3061\u306F\u3042\u308B\u3082\u306E\u3092",
      shimo: "\u6182\u304D\u306B\u305F\u3078\u306C\u306F \u6D99\u306A\u308A\u3051\u308A",
      shimoReading: "\u3046\u304D\u306B\u305F\u3078\u306C\u306F\u306A\u307F\u3060\u306A\u308A\u3051\u308A",
      shimoLines: ["\u3046\u304D\u306B\u305F\u3078", "\u306C\u306F\u306A\u307F\u3060", "\u306A\u308A\u3051\u308A"],
      kimariji: "\u304A\u3082",
      goro: "\u91CD\u3044\u6D6E\u304D\u8F2A",
      goroReading: "\u304A\u3082\u3044\u3000\u3046\u304D\u308F",
      artIndex: 81
    },
    {
      id: 83,
      poet: "\u7687\u592A\u540E\u5BAE\u5927\u592B\u4FCA\u6210",
      kami: "\u4E16\u306E\u4E2D\u3088 \u9053\u3053\u305D\u306A\u3051\u308C \u601D\u3072\u5165\u308B",
      kamiReading: "\u3088\u306E\u306A\u304B\u3088\u307F\u3061\u3053\u305D\u306A\u3051\u308C\u304A\u3082\u3072\u3044\u308B",
      shimo: "\u5C71\u306E\u5965\u306B\u3082 \u9E7F\u305E\u9CF4\u304F\u306A\u308B",
      shimoReading: "\u3084\u307E\u306E\u304A\u304F\u306B\u3082\u3057\u304B\u305E\u306A\u304F\u306A\u308B",
      shimoLines: ["\u3084\u307E\u306E\u304A\u304F", "\u306B\u3082\u3057\u304B\u305E", "\u306A\u304F\u306A\u308B"],
      kimariji: "\u3088\u306E\u306A\u304B\u3088",
      goro: "\u4E16\u306E\u4E2D\u3088\u3001\u5C71\u306E\u5965",
      goroReading: "\u3088\u306E\u306A\u304B\u3088\u3000\u3084\u307E\u306E\u304A\u304F",
      artIndex: 82
    },
    {
      id: 84,
      poet: "\u85E4\u539F\u6E05\u8F14\u671D\u81E3",
      kami: "\u306A\u304C\u3089\u3078\u3070 \u307E\u305F\u3053\u306E\u3054\u308D\u3084 \u3057\u306E\u3070\u308C\u3080",
      kamiReading: "\u306A\u304C\u3089\u3078\u3070\u307E\u305F\u3053\u306E\u3054\u308D\u3084\u3057\u306E\u3070\u308C\u3080",
      shimo: "\u6182\u3057\u3068\u898B\u3057\u4E16\u305E \u4ECA\u306F\u604B\u3057\u304D",
      shimoReading: "\u3046\u3057\u3068\u307F\u3057\u3088\u305E\u3044\u307E\u306F\u3053\u3072\u3057\u304D",
      shimoLines: ["\u3046\u3057\u3068\u307F\u3057", "\u3088\u305E\u3044\u307E\u306F", "\u3053\u3072\u3057\u304D"],
      kimariji: "\u306A\u304C\u3089",
      goro: "\u306A\u304C\u3089\u725B",
      goroReading: "\u306A\u304C\u3089\u3000\u3046\u3057",
      artIndex: 83
    },
    {
      id: 85,
      poet: "\u4FCA\u6075\u6CD5\u5E2B",
      kami: "\u591C\u3082\u3059\u304C\u3089 \u3082\u306E\u601D\u3075\u3053\u308D\u306F \u660E\u3051\u3084\u3089\u3067",
      kamiReading: "\u3088\u3082\u3059\u304C\u3089\u3082\u306E\u304A\u3082\u3075\u3053\u308D\u306F\u3042\u3051\u3084\u3089\u3067",
      shimo: "\u95A8\u306E\u3072\u307E\u3055\u3078 \u3064\u308C\u306A\u304B\u308A\u3051\u308A",
      shimoReading: "\u306D\u3084\u306E\u3072\u307E\u3055\u3078\u3064\u308C\u306A\u304B\u308A\u3051\u308A",
      shimoLines: ["\u306D\u3084\u306E\u3072\u307E", "\u3055\u3078\u3064\u308C\u306A", "\u304B\u308A\u3051\u308A"],
      kimariji: "\u3088\u3082",
      goro: "\u7528\u3082\u306D\u3047\u3084",
      goroReading: "\u3088\u3046\u3082\u3000\u306D\u3047\u3084",
      artIndex: 84
    },
    {
      id: 86,
      poet: "\u897F\u884C\u6CD5\u5E2B",
      kami: "\u5606\u3051\u3068\u3066 \u6708\u3084\u306F\u3082\u306E\u3092 \u601D\u306F\u3059\u308B",
      kamiReading: "\u306A\u3052\u3051\u3068\u3066\u3064\u304D\u3084\u306F\u3082\u306E\u3092\u304A\u3082\u306F\u3059\u308B",
      shimo: "\u304B\u3053\u3061\u9854\u306A\u308B \u308F\u304C\u6D99\u304B\u306A",
      shimoReading: "\u304B\u3053\u3061\u304C\u307B\u306A\u308B\u308F\u304C\u306A\u307F\u3060\u304B\u306A",
      shimoLines: ["\u304B\u3053\u3061\u304C\u307B", "\u306A\u308B\u308F\u304C\u306A", "\u307F\u3060\u304B\u306A"],
      kimariji: "\u306A\u3052\u3051",
      goro: "\u5606\u3051\u904E\u53BB",
      goroReading: "\u306A\u3052\u3051\u3000\u304B\u3053",
      artIndex: 85
    },
    {
      id: 87,
      poet: "\u5BC2\u84EE\u6CD5\u5E2B",
      kami: "\u6751\u96E8\u306E \u9732\u3082\u307E\u3060\u3072\u306C \u307E\u304D\u306E\u8449\u306B",
      kamiReading: "\u3080\u3089\u3055\u3081\u306E\u3064\u3086\u3082\u307E\u3060\u3072\u306C\u307E\u304D\u306E\u306F\u306B",
      shimo: "\u9727\u7ACB\u3061\u306E\u307C\u308B \u79CB\u306E\u5915\u3050\u308C",
      shimoReading: "\u304D\u308A\u305F\u3061\u306E\u307C\u308B\u3042\u304D\u306E\u3086\u3075\u3050\u308C",
      shimoLines: ["\u304D\u308A\u305F\u3061\u306E", "\u307C\u308B\u3042\u304D\u306E", "\u3086\u3075\u3050\u308C"],
      kimariji: "\u3080",
      goro: "\u30E0\u30AD\uFF5E",
      goroReading: "\u3080\u3000\u304D\uFF5E",
      artIndex: 86
    },
    {
      id: 88,
      poet: "\u7687\u5609\u9580\u9662\u5225\u5F53",
      kami: "\u96E3\u6CE2\u6C5F\u306E \u8606\u306E\u304B\u308A\u306D\u306E \u3072\u3068\u3088\u3086\u3091",
      kamiReading: "\u306A\u306B\u306F\u3048\u306E\u3042\u3057\u306E\u304B\u308A\u306D\u306E\u3072\u3068\u3088\u3086\u3091",
      shimo: "\u307F\u3092\u3064\u304F\u3057\u3066\u3084 \u604B\u3072\u308F\u305F\u308B\u3079\u304D",
      shimoReading: "\u307F\u3092\u3064\u304F\u3057\u3066\u3084\u3053\u3072\u308F\u305F\u308B\u3079\u304D",
      shimoLines: ["\u307F\u3092\u3064\u304F\u3057", "\u3066\u3084\u3053\u3072\u308F", "\u305F\u308B\u3079\u304D"],
      kimariji: "\u306A\u306B\u306F\u3048",
      goro: "\u96E3\u6CE2\u6C5F\u306E\u6FAA\u6A19\u3084\u3041",
      goroReading: "\u306A\u306B\u308F\u3048\u306E\u3000\u307F\u304A\u3064\u304F\u3057\u3084\u3041",
      artIndex: 87
    },
    {
      id: 89,
      poet: "\u5F0F\u5B50\u5185\u89AA\u738B",
      kami: "\u7389\u306E\u7DD2\u3088 \u7D76\u3048\u306A\u3070\u7D76\u3048\u306D \u306A\u304C\u3089\u3078\u3070",
      kamiReading: "\u305F\u307E\u306E\u3092\u3088\u305F\u3048\u306A\u3070\u305F\u3048\u306D\u306A\u304C\u3089\u3078\u3070",
      shimo: "\u5FCD\u3076\u308B\u3053\u3068\u306E \u5F31\u308A\u3082\u305E\u3059\u308B",
      shimoReading: "\u3057\u306E\u3076\u308B\u3053\u3068\u306E\u3088\u308F\u308A\u3082\u305E\u3059\u308B",
      shimoLines: ["\u3057\u306E\u3076\u308B\u3053", "\u3068\u306E\u3088\u308F\u308A", "\u3082\u305E\u3059\u308B"],
      kimariji: "\u305F\u307E",
      goro: "\u7389\u5FCD\u3076",
      goroReading: "\u305F\u307E\u3000\u3057\u306E\u3076",
      artIndex: 88
    },
    {
      id: 90,
      poet: "\u6BB7\u5BCC\u9580\u9662\u5927\u8F14",
      kami: "\u898B\u305B\u3070\u3084\u306A \u96C4\u5CF6\u306E\u3042\u307E\u306E \u8896\u3060\u306B\u3082",
      kamiReading: "\u307F\u305B\u3070\u3084\u306A\u3092\u3058\u307E\u306E\u3042\u307E\u306E\u305D\u3067\u3060\u306B\u3082",
      shimo: "\u6FE1\u308C\u306B\u305E\u6FE1\u308C\u3057 \u8272\u306F\u5909\u306F\u3089\u305A",
      shimoReading: "\u306C\u308C\u306B\u305E\u306C\u308C\u3057\u3044\u308D\u306F\u304B\u306F\u3089\u305A",
      shimoLines: ["\u306C\u308C\u306B\u305E\u306C", "\u308C\u3057\u3044\u308D\u306F", "\u304B\u306F\u3089\u305A"],
      kimariji: "\u307F\u305B",
      goro: "\u898B\u305B\u306C",
      goroReading: "\u307F\u305B\u3000\u306C",
      artIndex: 89
    },
    {
      id: 91,
      poet: "\u5F8C\u4EAC\u6975\u6442\u653F\u524D\u592A\u653F\u5927\u81E3",
      kami: "\u304D\u308A\u304E\u308A\u3059 \u9CF4\u304F\u3084\u971C\u591C\u306E \u3055\u3080\u3057\u308D\u306B",
      kamiReading: "\u304D\u308A\u304E\u308A\u3059\u306A\u304F\u3084\u3057\u3082\u3088\u306E\u3055\u3080\u3057\u308D\u306B",
      shimo: "\u8863\u304B\u305F\u3057\u304D \u3072\u3068\u308A\u304B\u3082\u5BDD\u3080",
      shimoReading: "\u3053\u308D\u3082\u304B\u305F\u3057\u304D\u3072\u3068\u308A\u304B\u3082\u306D\u3080",
      shimoLines: ["\u3053\u308D\u3082\u304B\u305F", "\u3057\u304D\u3072\u3068\u308A", "\u304B\u3082\u306D\u3080"],
      kimariji: "\u304D\u308A",
      goro: "\u304D\u308A\u304E\u308A\u3059\u306E\u8863\u306F\u56FA\u3044",
      goroReading: "\u304D\u308A\u304E\u308A\u3059\u306E\u3000\u3053\u308D\u3082\u306F\u304B\u305F\u3044",
      artIndex: 90
    },
    {
      id: 92,
      poet: "\u4E8C\u6761\u9662\u8B83\u5C90",
      kami: "\u308F\u304C\u8896\u306F \u6F6E\u5E72\u306B\u898B\u3048\u306C \u6C96\u306E\u77F3\u306E",
      kamiReading: "\u308F\u304C\u305D\u3067\u306F\u3057\u307B\u3072\u306B\u307F\u3048\u306C\u304A\u304D\u306E\u3044\u3057\u306E",
      shimo: "\u4EBA\u3053\u305D\u77E5\u3089\u306D \u4E7E\u304F\u9593\u3082\u306A\u3057",
      shimoReading: "\u3072\u3068\u3053\u305D\u3057\u3089\u306D\u304B\u308F\u304F\u307E\u3082\u306A\u3057",
      shimoLines: ["\u3072\u3068\u3053\u305D\u3057", "\u3089\u306D\u304B\u308F\u304F", "\u307E\u3082\u306A\u3057"],
      kimariji: "\u308F\u304C\u305D",
      goro: "\u6211\u304C\u8896\u306F\u4EBA\u3053\u305D\u77E5\u3089\u306D",
      goroReading: "\u308F\u304C\u305D\u3067\u306F\u3000\u3072\u3068\u3053\u305D\u3057\u3089\u306D",
      artIndex: 91
    },
    {
      id: 93,
      poet: "\u938C\u5009\u53F3\u5927\u81E3",
      kami: "\u4E16\u306E\u4E2D\u306F \u5E38\u306B\u3082\u304C\u3082\u306A \u6E1A\u3053\u3050",
      kamiReading: "\u3088\u306E\u306A\u304B\u306F\u3064\u306D\u306B\u3082\u304C\u3082\u306A\u306A\u304E\u3055\u3053\u3050",
      shimo: "\u3042\u307E\u306E\u5C0F\u821F\u306E \u7DB1\u624B\u304B\u306A\u3057\u3082",
      shimoReading: "\u3042\u307E\u306E\u3092\u3076\u306D\u306E\u3064\u306A\u3067\u304B\u306A\u3057\u3082",
      shimoLines: ["\u3042\u307E\u306E\u3092\u3076", "\u306D\u306E\u3064\u306A\u3067", "\u304B\u306A\u3057\u3082"],
      kimariji: "\u3088\u306E\u306A\u304B\u306F",
      goro: "\u4E16\u306E\u4E2D\u306F\u6D77\u5973\u306E\u5C3E",
      goroReading: "\u3088\u306E\u306A\u304B\u306F\u3000\u3042\u307E\u306E\u304A",
      artIndex: 92
    },
    {
      id: 94,
      poet: "\u53C2\u8B70\u96C5\u7D4C",
      kami: "\u307F\u5409\u91CE\u306E \u5C71\u306E\u79CB\u98A8 \u3055\u591C\u3075\u3051\u3066",
      kamiReading: "\u307F\u3088\u3057\u306E\u306E\u3084\u307E\u306E\u3042\u304D\u304B\u305C\u3055\u3088\u3075\u3051\u3066",
      shimo: "\u3075\u308B\u3055\u3068\u5BD2\u304F \u8863\u3046\u3064\u306A\u308A",
      shimoReading: "\u3075\u308B\u3055\u3068\u3055\u3080\u304F\u3053\u308D\u3082\u3046\u3064\u306A\u308A",
      shimoLines: ["\u3075\u308B\u3055\u3068\u3055", "\u3080\u304F\u3053\u308D\u3082", "\u3046\u3064\u306A\u308A"],
      kimariji: "\u307F\u3088",
      goro: "\u898B\u3088\u3001\u3075\u308B\u3055\u3068",
      goroReading: "\u307F\u3088\u3000\u3075\u308B\u3055\u3068",
      artIndex: 93
    },
    {
      id: 95,
      poet: "\u524D\u5927\u50E7\u6B63\u6148\u5186",
      kami: "\u304A\u307B\u3051\u306A\u304F \u3046\u304D\u4E16\u306E\u6C11\u306B \u304A\u307B\u3075\u304B\u306A",
      kamiReading: "\u304A\u304A\u3051\u306A\u304F\u3046\u304D\u3088\u306E\u305F\u307F\u306B\u304A\u307B\u3075\u304B\u306A",
      shimo: "\u308F\u304C\u7ACB\u3064\u6763\u306B \u58A8\u67D3\u306E\u8896",
      shimoReading: "\u308F\u304C\u305F\u3064\u305D\u307E\u306B\u3059\u307F\u305E\u3081\u306E\u305D\u3067",
      shimoLines: ["\u308F\u304C\u305F\u3064\u305D", "\u307E\u306B\u3059\u307F\u305E", "\u3081\u306E\u305D\u3067"],
      kimariji: "\u304A\u304A\u3051",
      goro: "OK\u308F\u304B\u3063\u305F",
      goroReading: "\u30AA\u30FC\u30B1\u30FC\u3000\u308F\u304B\u3063\u305F",
      artIndex: 94
    },
    {
      id: 96,
      poet: "\u5165\u9053\u524D\u592A\u653F\u5927\u81E3",
      kami: "\u82B1\u3055\u305D\u3075 \u5D50\u306E\u5EAD\u306E \u96EA\u306A\u3089\u3067",
      kamiReading: "\u306F\u306A\u3055\u305D\u3075\u3042\u3089\u3057\u306E\u306B\u306F\u306E\u3086\u304D\u306A\u3089\u3067",
      shimo: "\u3075\u308A\u3086\u304F\u3082\u306E\u306F \u308F\u304C\u8EAB\u306A\u308A\u3051\u308A",
      shimoReading: "\u3075\u308A\u3086\u304F\u3082\u306E\u306F\u308F\u304C\u307F\u306A\u308A\u3051\u308A",
      shimoLines: ["\u3075\u308A\u3086\u304F\u3082", "\u306E\u306F\u308F\u304C\u307F", "\u306A\u308A\u3051\u308A"],
      kimariji: "\u306F\u306A\u3055",
      goro: "\u82B1\u8A98\u3046\u3075\u308A",
      goroReading: "\u306F\u306A\u3000\u3055\u305D\u3046\u3075\u308A",
      artIndex: 95
    },
    {
      id: 97,
      poet: "\u6A29\u4E2D\u7D0D\u8A00\u5B9A\u5BB6",
      kami: "\u6765\u306C\u4EBA\u3092 \u307E\u3064\u307B\u306E\u6D66\u306E \u5915\u306A\u304E\u306B",
      kamiReading: "\u3053\u306C\u3072\u3068\u3092\u307E\u3064\u307B\u306E\u3046\u3089\u306E\u3086\u3075\u306A\u304E\u306B",
      shimo: "\u713C\u304F\u3084\u85FB\u5869\u306E \u8EAB\u3082\u3053\u304C\u308C\u3064\u3064",
      shimoReading: "\u3084\u304F\u3084\u3082\u3057\u307B\u306E\u307F\u3082\u3053\u304C\u308C\u3064\u3064",
      shimoLines: ["\u3084\u304F\u3084\u3082\u3057", "\u307B\u306E\u307F\u3082\u3053", "\u304C\u308C\u3064\u3064"],
      kimariji: "\u3053\u306C",
      goro: "\u6765\u306C\u4EBA\u3092\u713C\u304F",
      goroReading: "\u3053\u306C\u3072\u3068\u3092\u3000\u3084\u304F",
      artIndex: 96
    },
    {
      id: 98,
      poet: "\u5F93\u4E8C\u4F4D\u5BB6\u9686",
      kami: "\u98A8\u305D\u3088\u3050 \u306A\u3089\u306E\u5C0F\u5DDD\u306E \u5915\u3050\u308C\u306F",
      kamiReading: "\u304B\u305C\u305D\u3088\u3050\u306A\u3089\u306E\u3092\u304C\u306F\u306E\u3086\u3075\u3050\u308C\u306F",
      shimo: "\u307F\u305D\u304E\u305E\u590F\u306E \u3057\u308B\u3057\u306A\u308A\u3051\u308B",
      shimoReading: "\u307F\u305D\u304E\u305E\u306A\u3064\u306E\u3057\u308B\u3057\u306A\u308A\u3051\u308B",
      shimoLines: ["\u307F\u305D\u304E\u305E\u306A", "\u3064\u306E\u3057\u308B\u3057", "\u306A\u308A\u3051\u308B"],
      kimariji: "\u304B\u305C\u305D",
      goro: "\u98A8\u305D\u3088\u3050\u5473\u564C",
      goroReading: "\u304B\u305C\u305D\u3088\u3050\u3000\u307F\u305D",
      artIndex: 97
    },
    {
      id: 99,
      poet: "\u5F8C\u9CE5\u7FBD\u9662",
      kami: "\u4EBA\u3082\u3092\u3057 \u4EBA\u3082\u6068\u3081\u3057 \u3042\u3062\u304D\u306A\u304F",
      kamiReading: "\u3072\u3068\u3082\u3092\u3057\u3072\u3068\u3082\u3046\u3089\u3081\u3057\u3042\u3062\u304D\u306A\u304F",
      shimo: "\u4E16\u3092\u601D\u3075\u3086\u3091\u306B \u3082\u306E\u601D\u3075\u8EAB\u306F",
      shimoReading: "\u3088\u3092\u304A\u3082\u3075\u3086\u3091\u306B\u3082\u306E\u304A\u3082\u3075\u307F\u306F",
      shimoLines: ["\u3088\u3092\u304A\u3082\u3075", "\u3086\u3091\u306B\u3082\u306E", "\u304A\u3082\u3075\u307F\u306F"],
      kimariji: "\u3072\u3068\u3082",
      goro: "\u4EBA\u3082\u3088\u304A\u3049\uFF5E",
      goroReading: "\u3072\u3068\u3082\u3000\u3088\u304A\u3049\uFF5E",
      artIndex: 98
    },
    {
      id: 100,
      poet: "\u9806\u5FB3\u9662",
      kami: "\u3082\u3082\u3057\u304D\u3084 \u53E4\u304D\u8ED2\u7AEF\u306E \u3057\u306E\u3076\u306B\u3082",
      kamiReading: "\u3082\u3082\u3057\u304D\u3084\u3075\u308B\u304D\u306E\u304D\u3070\u306E\u3057\u306E\u3076\u306B\u3082",
      shimo: "\u306A\u307B\u3042\u307E\u308A\u3042\u308B \u6614\u306A\u308A\u3051\u308A",
      shimoReading: "\u306A\u307B\u3042\u307E\u308A\u3042\u308B\u3080\u304B\u3057\u306A\u308A\u3051\u308A",
      shimoLines: ["\u306A\u307B\u3042\u307E\u308A", "\u3042\u308B\u3080\u304B\u3057", "\u306A\u308A\u3051\u308A"],
      kimariji: "\u3082\u3082",
      goro: "\u6843\u3001\u306A\u304A\u4F59\u308A",
      goroReading: "\u3082\u3082\u3000\u306A\u304A\u3042\u307E\u308A",
      artIndex: 99
    }
  ];
  function computeDynamicKimarijiLen(target, activePoems) {
    const targetStr = target.kamiReading;
    let len = 1;
    while (len < targetStr.length) {
      const prefix = targetStr.slice(0, len);
      let collision = false;
      for (const p of activePoems) {
        if (p.id === target.id) continue;
        if (p.kamiReading.startsWith(prefix)) {
          collision = true;
          break;
        }
      }
      if (!collision) return len;
      len++;
    }
    return targetStr.length;
  }

  // src/karutaScene.ts
  var CARDS_PER_MATCH = 24;
  var CHARS_PER_SEC = 5.4;
  var CARD_ATLAS_KEY = "karuta_cards_atlas";
  var ATLAS_SIZE = 1024;
  var ATLAS_COLS = 6;
  var CARD_W = 164;
  var CARD_H = 240;
  var SHADOW_OX = 4;
  var SHADOW_OY = 5;
  var CELL_W = CARD_W + SHADOW_OX + 2;
  var CELL_H = CARD_H + SHADOW_OY + 3;
  var STRIDE_X = 170;
  var STRIDE_Y = 250;
  var UI_ATLAS_KEY = "karuta_ui_atlas";
  var TITLE_DECOR_INDICES = [0, 1, 8, 16, 56, 76, 99];
  var BURST_POOL_SIZE = 24;
  var AMBIENT_PETAL_COUNT = 5;
  var KarutaScene = class extends import_phaser.default.Scene {
    audio;
    speech;
    uiHooks;
    screenMode = "title";
    difficulty = "normal";
    roundPhase = "idle";
    paused = false;
    idlePetalAcc = 0;
    bgImage;
    petals = [];
    burstPool = [];
    handPool = {};
    calloutPool = [];
    calloutCursor = 0;
    decorCards = [];
    participants;
    cpuWidgets = {};
    playerBadgeContainer;
    playerBadgeBg;
    playerScoreText;
    playerStatusText;
    lastPlayerStatusStr = "";
    playerAnchor = { x: 0, y: 0 };
    cards = [];
    readingQueue = [];
    roundIndex = 0;
    currentPoem = null;
    phaseTimer = 0;
    readingElapsed = 0;
    lastRevealedChars = -1;
    cpuPlans = [];
    resizeHandler;
    constructor() {
      super("KarutaScene");
    }
    configure(audio, speech, uiHooks) {
      this.audio = audio;
      this.speech = speech;
      this.uiHooks = uiHooks;
    }
    preload() {
      this.load.image("tatami_arena", "assets/backgrounds/tatami_arena.png");
      this.load.image("torifuda_base", "assets/sprites/torifuda_base.png");
      this.load.image("hand_reach", "assets/sprites/hand_reach.png");
      this.load.image("ume_blossom", "assets/sprites/ume_blossom.png");
      this.load.spritesheet("cpu_kitsune", "assets/sprites/cpu_kitsune_4x1.png", {
        frameWidth: 256,
        frameHeight: 256
      });
      this.load.spritesheet("cpu_tengu", "assets/sprites/cpu_tengu_4x1.png", {
        frameWidth: 256,
        frameHeight: 256
      });
      this.load.spritesheet("cpu_neko", "assets/sprites/cpu_neko_4x1.png", {
        frameWidth: 256,
        frameHeight: 256
      });
    }
    create() {
      this.screenMode = "title";
      this.roundPhase = "idle";
      this.paused = false;
      this.idlePetalAcc = 0;
      this.cards = [];
      this.decorCards = [];
      this.petals = [];
      this.burstPool = [];
      this.handPool = {};
      this.calloutPool = [];
      this.calloutCursor = 0;
      this.cpuWidgets = {};
      this.lastPlayerStatusStr = "";
      this.initParticipants();
      this.bgImage = this.add.image(0, 0, "tatami_arena").setOrigin(0.5, 0.5).setDepth(0);
      for (let i = 0; i < AMBIENT_PETAL_COUNT; i++) {
        const sp = this.add.image(
          import_phaser.default.Math.Between(0, Math.max(100, this.scale.width)),
          import_phaser.default.Math.Between(0, Math.max(100, this.scale.height)),
          "ume_blossom"
        ).setDepth(2).setAlpha(import_phaser.default.Math.FloatBetween(0.28, 0.48)).setScale(import_phaser.default.Math.FloatBetween(0.08, 0.14));
        this.petals.push({
          sprite: sp,
          vx: import_phaser.default.Math.FloatBetween(-12, 12),
          vy: import_phaser.default.Math.FloatBetween(12, 24),
          vRot: import_phaser.default.Math.FloatBetween(-0.55, 0.55),
          swayPhase: import_phaser.default.Math.FloatBetween(0, Math.PI * 2),
          swayAmp: import_phaser.default.Math.FloatBetween(10, 20)
        });
      }
      for (let i = 0; i < BURST_POOL_SIZE; i++) {
        const sp = this.add.image(-100, -100, "ume_blossom").setDepth(30).setVisible(false);
        this.burstPool.push({
          sprite: sp,
          active: false,
          vx: 0,
          vy: 0,
          vRot: 0,
          life: 0,
          maxLife: 0.55,
          startScale: 0.12
        });
      }
      const handTints = {
        player: 16777215,
        kitsune: 16769734,
        tengu: 14214399,
        neko: 14284772
      };
      for (const id of ["player", "kitsune", "tengu", "neko"]) {
        this.handPool[id] = this.add.image(-200, -200, "hand_reach").setOrigin(0.5, 0.22).setTint(handTints[id]).setDepth(28).setVisible(false);
      }
      for (let i = 0; i < 2; i++) {
        const txt = this.add.text(-200, -200, "", {
          fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
          fontSize: "22px",
          fontStyle: "bold",
          color: "#fffaf0",
          stroke: "#8e1e15",
          strokeThickness: 5
        }).setOrigin(0.5, 0.5).setDepth(36).setVisible(false);
        this.calloutPool.push(txt);
      }
      this.bakeUiAtlas();
      this.bakeCardAtlas(TITLE_DECOR_INDICES.map((idx) => HYAKUNIN_ISSHU[idx]));
      this.createTitleDecorCards();
      this.createCpuWidgets();
      this.createPlayerBadge();
      this.setArenaActorsVisible(false);
      this.layout(this.scale.width, this.scale.height);
      this.resizeHandler = (gameSize) => {
        this.layout(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", this.resizeHandler);
      this.events.once("shutdown", () => {
        if (this.resizeHandler) {
          this.scale.off("resize", this.resizeHandler);
        }
        this.speech?.cancel();
      });
      this.uiHooks?.onScreenChange("title");
    }
    initParticipants() {
      this.participants = {
        player: {
          id: "player",
          name: "\u3042\u306A\u305F",
          shortName: "\u3042\u306A\u305F",
          score: 0,
          fouls: 0,
          cooldownSec: 0,
          expression: 0,
          expressionTimer: 0,
          accentColor: 14235689,
          accentHex: "#d93829",
          winLines: ["\u304A\u898B\u4E8B\uFF01", "\u3084\u3063\u305F\u3041\uFF01", "\u5B8C\u74A7\uFF01"],
          shockLines: [],
          foulLines: ["\u304A\u624B\u3064\u304D\uFF01", "\u3042\u3063\uFF01"]
        },
        kitsune: {
          id: "kitsune",
          name: "\u304A\u7A32\u8377\u30AD\u30C4\u30CD",
          shortName: "\u30AD\u30C4\u30CD",
          score: 0,
          fouls: 0,
          cooldownSec: 0,
          expression: 0,
          expressionTimer: 0,
          accentColor: 15100462,
          accentHex: "#e66a2e",
          winLines: ["\u30B3\u30F3\u266A \u3044\u305F\u3060\u304D\uFF01", "\u3075\u3075\u3063\u3001\u65E9\u3044\u3088\uFF01", "\u3084\u3063\u305F\u30B3\u30F3\uFF01"],
          shockLines: ["\u30B3\u30F3\u3063\uFF01\uFF1F\u306F\u3084\u3063\uFF01", "\u3042\u3063\u3001\u53D6\u3089\u308C\u305F\uFF01", "\u3046\u305D\u3067\u3057\u3087\uFF01\uFF1F"],
          foulLines: ["\u3042\u308F\u308F\u3001\u304A\u624B\u3064\u304D\uFF01", "\u30B3\u30F3\u30C3\u2026\u9593\u9055\u3048\u305F\uFF01"]
        },
        tengu: {
          id: "tengu",
          name: "\u5929\u72D7\u306E\u9054\u4EBA",
          shortName: "\u5929\u72D7",
          score: 0,
          fouls: 0,
          cooldownSec: 0,
          expression: 0,
          expressionTimer: 0,
          accentColor: 2902666,
          accentHex: "#2c4a8a",
          winLines: ["\u308F\u3063\u306F\u3063\u306F\uFF01\u898B\u4E8B\uFF01", "\u307E\u3060\u307E\u3060\u7518\u3044\u306A\uFF01", "\u96FB\u5149\u77F3\u706B\u3058\u3083\uFF01"],
          shockLines: ["\u306C\u308F\u3063\uFF01\uFF1F\u5148\u3092\u8D8A\u3055\u308C\u305F\uFF01", "\u306A\u3001\u4F55\u30A3\uFF01\uFF1F", "\u304A\u306E\u308C\u3001\u901F\u3044\uFF01"],
          foulLines: ["\u3080\u3063\u3001\u304A\u624B\u3064\u304D\u3058\u3083\uFF01", "\u304F\u3063\u2026\u7126\u3063\u305F\u308F\u3044\uFF01"]
        },
        neko: {
          id: "neko",
          name: "\u62DB\u304D\u732B\u306E\u82E5\u65E6\u90A3",
          shortName: "\u62DB\u304D\u732B",
          score: 0,
          fouls: 0,
          cooldownSec: 0,
          expression: 0,
          expressionTimer: 0,
          accentColor: 2059848,
          accentHex: "#1f6e48",
          winLines: ["\u3044\u305F\u3060\u304D\u30CB\u30E3\uFF01", "\u798F\u304C\u6765\u305F\u30CB\u30E3\u266A", "\u304A\u5148\u306B\u5931\u793C\u30CB\u30E3\uFF01"],
          shockLines: ["\u30CB\u30E3\u30C3\uFF01\uFF1F\u53D6\u3089\u308C\u305F\uFF01", "\u3072\u3083\u3042\u3001\u901F\u3044\u30CB\u30E3\uFF01", "\u3057\u307E\u3063\u305F\u30CB\u30E3\uFF01"],
          foulLines: ["\u30CB\u30E3\u30A2\uFF01\u304A\u624B\u3064\u304D\uFF01", "\u3084\u3063\u3061\u3083\u3063\u305F\u30CB\u30E3\u2026"]
        }
      };
    }
    getSlotFrameName(slotIndex) {
      return `slot_${slotIndex}`;
    }
    /**
     * Bakes static UI shapes (CPU portrait rings, nameplates, speech bubble, player badge)
     * into a single 512x256 Power-of-Two texture atlas once at startup.
     * Eliminates all Phaser.GameObjects.Graphics and Rectangle objects so WebGL never flushes sprite batches!
     */
    bakeUiAtlas() {
      if (this.textures.exists(UI_ATLAS_KEY)) return;
      const tex = this.textures.createCanvas(UI_ATLAS_KEY, 512, 256);
      if (!tex) return;
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, 512, 256);
      const drawRoundedRect = (x, y, w, h, r, fill, stroke, lineW) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = lineW;
        ctx.strokeStyle = stroke;
        ctx.stroke();
      };
      const ringDefs = [
        { name: "ring_kitsune", color: "#e66a2e", x: 0 },
        { name: "ring_tengu", color: "#2c4a8a", x: 128 },
        { name: "ring_neko", color: "#1f6e48", x: 256 }
      ];
      for (const rd of ringDefs) {
        const cx = rd.x + 64;
        const cy = 64;
        ctx.beginPath();
        ctx.arc(cx, cy, 58, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(250, 243, 224, 0.94)";
        ctx.fill();
        ctx.lineWidth = 6;
        ctx.strokeStyle = rd.color;
        ctx.stroke();
        tex.add(rd.name, 0, rd.x, 0, 128, 128);
      }
      drawRoundedRect(390, 10, 116, 28, 4, "rgba(35, 25, 20, 0.9)", "#d9a441", 2.5);
      tex.add("nameplate", 0, 388, 8, 120, 32);
      drawRoundedRect(6, 138, 236, 44, 10, "rgba(255, 250, 240, 0.96)", "#231914", 2.5);
      tex.add("bubble_bg", 0, 4, 136, 240, 48);
      drawRoundedRect(6, 194, 316, 52, 12, "rgba(35, 25, 20, 0.88)", "#d9a441", 2.5);
      tex.add("player_badge", 0, 4, 192, 320, 56);
      tex.refresh();
    }
    /**
     * Bakes up to 24 dealt torifuda cards (base art + baked drop shadow + vertical calligraphy)
     * into a single 1024x1024 Power-of-Two WebGL CanvasTexture atlas.
     * Result: 4MB VRAM (4x smaller), 1 GPU upload per match, hardware mipmaps enabled, and 1 draw call for all 24 cards.
     */
    bakeCardAtlas(poems) {
      let canvasTex;
      if (!this.textures.exists(CARD_ATLAS_KEY)) {
        canvasTex = this.textures.createCanvas(CARD_ATLAS_KEY, ATLAS_SIZE, ATLAS_SIZE);
        if (!canvasTex) return;
        for (let slot = 0; slot < CARDS_PER_MATCH; slot++) {
          const colIdx = slot % ATLAS_COLS;
          const rowIdx = Math.floor(slot / ATLAS_COLS);
          const ox = colIdx * STRIDE_X + 1;
          const oy = rowIdx * STRIDE_Y + 1;
          canvasTex.add(this.getSlotFrameName(slot), 0, ox, oy, CELL_W, CELL_H);
        }
      } else {
        canvasTex = this.textures.get(CARD_ATLAS_KEY);
      }
      if (!canvasTex) return;
      const ctx = canvasTex.getContext();
      ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
      const baseSrc = this.textures.get("torifuda_base").getSourceImage();
      const colXs = [118, 82, 46];
      const topY = 38;
      const bottomY = CARD_H - 26;
      const availH = bottomY - topY;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const countToBake = Math.min(CARDS_PER_MATCH, poems.length);
      for (let idx = 0; idx < countToBake; idx++) {
        const poem = poems[idx];
        const colIdx = idx % ATLAS_COLS;
        const rowIdx = Math.floor(idx / ATLAS_COLS);
        const ox = colIdx * STRIDE_X + 1;
        const oy = rowIdx * STRIDE_Y + 1;
        ctx.fillStyle = "rgba(26, 18, 12, 0.32)";
        ctx.fillRect(ox + SHADOW_OX, oy + SHADOW_OY, CARD_W, CARD_H);
        ctx.drawImage(baseSrc, 12, 86, 232, 339, ox, oy, CARD_W, CARD_H);
        ctx.fillStyle = "rgba(255, 250, 236, 0.16)";
        ctx.fillRect(ox + 13, oy + 13, CARD_W - 26, CARD_H - 26);
        const cols = poem.shimoLines;
        for (let c = 0; c < 3; c++) {
          const chars = Array.from(cols[c] ?? "");
          const count = chars.length;
          if (count === 0) continue;
          const fontSize = count >= 6 ? 22 : 25;
          ctx.font = `900 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "IPAPGothic", "IPAGothic", serif`;
          const step = Math.min(35, availH / Math.max(1, count));
          const startY = topY + step * 0.45;
          for (let i = 0; i < count; i++) {
            const ch = chars[i];
            const cx = ox + colXs[c];
            const cy = oy + startY + i * step;
            ctx.fillStyle = "rgba(30, 20, 12, 0.14)";
            ctx.fillText(ch, cx + 1, cy + 1);
            ctx.fillStyle = "#1b1410";
            ctx.fillText(ch, cx, cy);
          }
        }
      }
      canvasTex.refresh();
    }
    createTitleDecorCards() {
      for (let i = 0; i < TITLE_DECOR_INDICES.length; i++) {
        const img = this.add.image(0, 0, CARD_ATLAS_KEY, this.getSlotFrameName(i)).setDepth(3).setAlpha(0.88);
        this.decorCards.push(img);
      }
    }
    createCpuWidgets() {
      const defs = [
        { id: "kitsune", tex: "cpu_kitsune", ringFrame: "ring_kitsune" },
        { id: "tengu", tex: "cpu_tengu", ringFrame: "ring_tengu" },
        { id: "neko", tex: "cpu_neko", ringFrame: "ring_neko" }
      ];
      for (const def of defs) {
        const p = this.participants[def.id];
        const container = this.add.container(0, 0).setDepth(18);
        const ring = this.add.image(0, 0, UI_ATLAS_KEY, def.ringFrame).setOrigin(0.5, 0.5);
        const portrait = this.add.sprite(0, 0, def.tex, 0).setOrigin(0.5, 0.5);
        const namePlate = this.add.image(0, 44, UI_ATLAS_KEY, "nameplate").setOrigin(0.5, 0.5);
        const nameText = this.add.text(0, 44, p.shortName, {
          fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
          fontSize: "13px",
          fontStyle: "bold",
          color: "#faf3e0"
        }).setOrigin(0.5, 0.5);
        const scoreText = this.add.text(36, -34, "0\u679A", {
          fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
          fontSize: "15px",
          fontStyle: "bold",
          color: "#fffaf0",
          backgroundColor: p.accentHex,
          padding: { x: 7, y: 3 }
        }).setOrigin(0.5, 0.5);
        const bubbleContainer = this.add.container(0, -64).setDepth(26).setAlpha(0).setVisible(false);
        const bubbleBg = this.add.image(0, 0, UI_ATLAS_KEY, "bubble_bg").setOrigin(0.5, 0.5);
        const bubbleText = this.add.text(0, 0, "", {
          fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
          fontSize: "13px",
          fontStyle: "bold",
          color: "#231914"
        }).setOrigin(0.5, 0.5);
        bubbleContainer.add([bubbleBg, bubbleText]);
        container.add([ring, portrait, namePlate, nameText, scoreText, bubbleContainer]);
        this.cpuWidgets[def.id] = {
          id: def.id,
          container,
          ring,
          portrait,
          namePlate,
          nameText,
          scoreText,
          bubbleContainer,
          bubbleBg,
          bubbleText,
          baseX: 0,
          baseY: 0
        };
      }
    }
    createPlayerBadge() {
      this.playerBadgeContainer = this.add.container(0, 0).setDepth(18);
      this.playerBadgeBg = this.add.image(0, 0, UI_ATLAS_KEY, "player_badge").setOrigin(0.5, 0.5);
      this.playerScoreText = this.add.text(0, -4, "\u3042\u306A\u305F\uFF1A0\u679A", {
        fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
        fontSize: "18px",
        fontStyle: "bold",
        color: "#faf3e0"
      }).setOrigin(0.5, 0.5);
      this.playerStatusText = this.add.text(0, 15, "\u4E0B\u306E\u53E5\u306E\u672D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u53D6\u308D\u3046\uFF01", {
        fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
        fontSize: "12px",
        fontStyle: "bold",
        color: "#f6e2a1"
      }).setOrigin(0.5, 0.5);
      this.lastPlayerStatusStr = "\u4E0B\u306E\u53E5\u306E\u672D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u53D6\u308D\u3046\uFF01";
      this.playerBadgeContainer.add([this.playerBadgeBg, this.playerScoreText, this.playerStatusText]);
    }
    setArenaActorsVisible(visible) {
      for (const id of ["kitsune", "tengu", "neko"]) {
        this.cpuWidgets[id]?.container.setVisible(visible);
      }
      this.playerBadgeContainer?.setVisible(visible);
      for (const dc of this.decorCards) {
        dc.setVisible(!visible && this.screenMode === "title");
      }
    }
    resetPooledVfx() {
      for (const bp of this.burstPool) {
        bp.active = false;
        bp.sprite.setVisible(false);
      }
      for (const id of ["player", "kitsune", "tengu", "neko"]) {
        const h = this.handPool[id];
        if (h) {
          this.tweens.killTweensOf(h);
          h.setVisible(false);
        }
      }
      for (const c of this.calloutPool) {
        this.tweens.killTweensOf(c);
        c.setVisible(false);
      }
    }
    startMatch(difficulty) {
      this.difficulty = difficulty;
      this.screenMode = "playing";
      this.roundPhase = "intro";
      this.paused = false;
      this.roundIndex = 0;
      this.currentPoem = null;
      this.phaseTimer = 0.65;
      this.readingElapsed = 0;
      this.lastRevealedChars = -1;
      this.cpuPlans = [];
      this.speech.cancel();
      this.audio.startBgm();
      this.audio.playClick();
      this.resetPooledVfx();
      this.initParticipants();
      this.updateScoreLabels();
      for (const id of ["kitsune", "tengu", "neko"]) {
        this.setCpuExpression(id, 0, 0);
        const w = this.cpuWidgets[id];
        if (w) {
          this.tweens.killTweensOf(w.bubbleContainer);
          w.bubbleContainer.setAlpha(0).setVisible(false);
        }
      }
      for (const c of this.cards) {
        this.tweens.killTweensOf(c.sprite);
        c.sprite.destroy();
      }
      this.cards = [];
      const shuffledPoems = import_phaser.default.Utils.Array.Shuffle([...HYAKUNIN_ISSHU]).slice(0, CARDS_PER_MATCH);
      this.bakeCardAtlas(shuffledPoems);
      this.readingQueue = import_phaser.default.Utils.Array.Shuffle([...shuffledPoems]);
      for (let i = 0; i < shuffledPoems.length; i++) {
        const poem = shuffledPoems[i];
        const sprite = this.add.image(0, 0, CARD_ATLAS_KEY, this.getSlotFrameName(i)).setOrigin(0.5, 0.5).setDepth(10);
        sprite.setInteractive({ useHandCursor: true });
        const cardEntity = {
          poem,
          slotIndex: i,
          sprite,
          taken: false,
          hovered: false,
          hoverAmount: 0,
          baseX: 0,
          baseY: 0,
          baseScale: 0.35,
          baseAngle: import_phaser.default.Math.FloatBetween(-2.2, 2.2)
        };
        sprite.on("pointerdown", () => {
          this.onPlayerTapCard(cardEntity);
        });
        sprite.on("pointerover", () => {
          if (!cardEntity.taken && this.screenMode === "playing" && this.roundPhase === "reading") {
            cardEntity.hovered = true;
            sprite.setDepth(14);
          }
        });
        sprite.on("pointerout", () => {
          if (!cardEntity.taken) {
            cardEntity.hovered = false;
            sprite.setDepth(10);
          }
        });
        this.cards.push(cardEntity);
      }
      this.setArenaActorsVisible(true);
      this.layout(this.scale.width, this.scale.height);
      for (let i = 0; i < this.cards.length; i++) {
        const card = this.cards[i];
        card.sprite.setAlpha(0);
        card.sprite.setScale(card.baseScale * 0.72);
        this.tweens.add({
          targets: card.sprite,
          alpha: 1,
          scaleX: card.baseScale,
          scaleY: card.baseScale,
          duration: 220,
          delay: i * 14,
          ease: "Back.easeOut"
        });
      }
      this.uiHooks.onScreenChange("playing");
      this.uiHooks.onHudUpdate(CARDS_PER_MATCH, CARDS_PER_MATCH, this.difficulty);
      this.uiHooks.onYomifudaUpdate("\u8A66\u5408\u958B\u59CB", "", "\u307E\u3082\u306A\u304F\u8AAD\u307F\u4E0A\u3052\u307E\u3059\u2026", "\u8033\u3092\u6F84\u307E\u305B\u3066\u304A\u5F85\u3061\u304F\u3060\u3055\u3044", false);
      this.audio.playRoundStart();
    }
    returnToTitle() {
      this.speech.cancel();
      this.screenMode = "title";
      this.roundPhase = "idle";
      this.currentPoem = null;
      this.resetPooledVfx();
      for (const c of this.cards) {
        this.tweens.killTweensOf(c.sprite);
        c.sprite.destroy();
      }
      this.cards = [];
      this.setArenaActorsVisible(false);
      this.layout(this.scale.width, this.scale.height);
      this.uiHooks.onScreenChange("title");
    }
    setPaused(p) {
      this.paused = p;
    }
    getState() {
      let remaining = 0;
      for (let i = 0; i < this.cards.length; i++) {
        if (!this.cards[i].taken) remaining++;
      }
      return {
        screen: this.screenMode,
        difficulty: this.difficulty,
        score: this.participants?.player?.score ?? 0,
        lives: 3,
        remainingCards: remaining,
        roundIndex: this.roundIndex,
        totalCards: CARDS_PER_MATCH,
        currentPoemId: this.currentPoem?.id ?? null,
        roundPhase: this.roundPhase,
        scores: {
          player: this.participants?.player?.score ?? 0,
          kitsune: this.participants?.kitsune?.score ?? 0,
          tengu: this.participants?.tengu?.score ?? 0,
          neko: this.participants?.neko?.score ?? 0
        },
        player: {
          score: this.participants?.player?.score ?? 0,
          fouls: this.participants?.player?.fouls ?? 0,
          cooldownSec: Number((this.participants?.player?.cooldownSec ?? 0).toFixed(2))
        }
      };
    }
    stepSimulation(dt) {
      if (this.paused) return;
      const isPlaying = this.screenMode === "playing";
      const w = this.scale.width;
      const h = this.scale.height;
      let petalDt = dt;
      let updatePetals = true;
      if (!isPlaying) {
        this.idlePetalAcc += dt;
        if (this.idlePetalAcc < 1 / 30) {
          updatePetals = false;
        } else {
          petalDt = this.idlePetalAcc;
          this.idlePetalAcc = 0;
        }
      }
      if (updatePetals) {
        for (let i = 0; i < this.petals.length; i++) {
          const p = this.petals[i];
          p.swayPhase += petalDt * 1.4;
          p.sprite.x += (p.vx + Math.sin(p.swayPhase) * p.swayAmp) * petalDt;
          p.sprite.y += p.vy * petalDt;
          p.sprite.rotation += p.vRot * petalDt;
          if (p.sprite.y > h + 30) {
            p.sprite.y = -30;
            p.sprite.x = import_phaser.default.Math.Between(0, Math.max(100, w));
          }
          if (p.sprite.x < -30) p.sprite.x = w + 30;
          if (p.sprite.x > w + 30) p.sprite.x = -30;
        }
      }
      const drag = Math.exp(-3.2 * dt);
      for (let i = 0; i < this.burstPool.length; i++) {
        const bp = this.burstPool[i];
        if (!bp.active) continue;
        bp.life += dt;
        if (bp.life >= bp.maxLife) {
          bp.active = false;
          bp.sprite.setVisible(false);
          continue;
        }
        const t = bp.life / bp.maxLife;
        bp.vx *= drag;
        bp.vy *= drag;
        bp.sprite.x += bp.vx * dt;
        bp.sprite.y += bp.vy * dt;
        bp.sprite.rotation += bp.vRot * dt;
        bp.sprite.setAlpha(1 - t);
        bp.sprite.setScale(bp.startScale * (1 - 0.72 * t));
      }
      if (!isPlaying) return;
      const hoverStep = Math.min(1, dt * 18);
      for (let i = 0; i < this.cards.length; i++) {
        const card = this.cards[i];
        if (card.taken) continue;
        const target = card.hovered && this.roundPhase === "reading" ? 1 : 0;
        if (card.hoverAmount !== target) {
          card.hoverAmount += (target - card.hoverAmount) * hoverStep;
          if (Math.abs(target - card.hoverAmount) < 0.01) {
            card.hoverAmount = target;
          }
          const s = card.baseScale * (1 + 0.07 * card.hoverAmount);
          card.sprite.setScale(s);
        }
      }
      const ids = ["player", "kitsune", "tengu", "neko"];
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const part = this.participants[id];
        if (part.cooldownSec > 0) {
          part.cooldownSec = Math.max(0, part.cooldownSec - dt);
          if (id === "player") {
            this.updatePlayerStatusLabel();
          }
        }
        if (part.expressionTimer > 0) {
          part.expressionTimer -= dt;
          if (part.expressionTimer <= 0 && id !== "player") {
            this.setCpuExpression(id, 0, 0);
          }
        }
      }
      if (this.roundPhase === "intro") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.beginNextPoem();
        }
      } else if (this.roundPhase === "reading") {
        this.readingElapsed += dt;
        this.updateYomifudaReveal();
        this.updateCpuDecisions();
      } else if (this.roundPhase === "captured") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.roundIndex >= this.readingQueue.length) {
            this.finishMatch();
          } else {
            this.roundPhase = "intro";
            this.phaseTimer = 0.55;
            this.audio.playRoundStart();
            this.uiHooks.onYomifudaUpdate(
              `\u7B2C ${this.roundIndex + 1} \u9996`,
              "",
              "\u6B21\u306E\u672D\u3092\u8AAD\u307F\u4E0A\u3052\u307E\u3059\u2026",
              "",
              false
            );
          }
        }
      }
    }
    update(_time, delta) {
      const dt = Math.min(0.1, delta / 1e3);
      this.stepSimulation(dt);
    }
    beginNextPoem() {
      if (this.roundIndex >= this.readingQueue.length) {
        this.finishMatch();
        return;
      }
      this.currentPoem = this.readingQueue[this.roundIndex];
      this.roundIndex += 1;
      this.roundPhase = "reading";
      this.readingElapsed = 0;
      this.lastRevealedChars = -1;
      this.scheduleCpuPlans(this.currentPoem);
      this.speech.readPoem(this.currentPoem.kamiReading, this.currentPoem.shimoReading);
      this.updateYomifudaReveal();
    }
    scheduleCpuPlans(poem) {
      const remainingPoems = this.cards.filter((c) => !c.taken).map((c) => c.poem);
      const dynamicKimarijiLen = computeDynamicKimarijiLen(poem, remainingPoems);
      const kimarijiTimeSec = dynamicKimarijiLen / CHARS_PER_SEC;
      const kamiEndTimeSec = poem.kamiReading.length / CHARS_PER_SEC;
      const cpuIds = ["kitsune", "tengu", "neko"];
      this.cpuPlans = cpuIds.map((id) => {
        const speedBias = id === "tengu" ? 0.9 : id === "kitsune" ? 0.98 : 1.05;
        let triggerElapsed;
        let foulChance;
        if (this.difficulty === "easy") {
          triggerElapsed = kamiEndTimeSec + import_phaser.default.Math.FloatBetween(0.9, 2.9) * speedBias;
          foulChance = 0.12;
        } else if (this.difficulty === "normal") {
          triggerElapsed = Math.max(1.5, kimarijiTimeSec + import_phaser.default.Math.FloatBetween(1.45, 3) * speedBias);
          foulChance = 0.06;
        } else {
          const earlyGamble = id === "tengu" && Math.random() < 0.2 ? -0.18 : 0;
          triggerElapsed = Math.max(
            0.55,
            kimarijiTimeSec + earlyGamble + import_phaser.default.Math.FloatBetween(0.38, 1.08) * speedBias
          );
          foulChance = 0.03;
        }
        const willFoul = remainingPoems.length > 2 && Math.random() < foulChance;
        const foulElapsed = willFoul ? Math.max(0.8, triggerElapsed - import_phaser.default.Math.FloatBetween(0.35, 0.85)) : 999;
        return {
          id,
          triggerElapsed,
          willFoul,
          foulElapsed,
          fouledThisRound: false
        };
      });
    }
    updateYomifudaReveal() {
      if (!this.currentPoem) return;
      const fullStr = `${this.currentPoem.kamiReading}\u3000${this.currentPoem.shimoReading}`;
      const revealedCount = Math.min(fullStr.length, Math.max(1, Math.floor(this.readingElapsed * CHARS_PER_SEC) + 1));
      if (revealedCount === this.lastRevealedChars) return;
      this.lastRevealedChars = revealedCount;
      const visible = fullStr.slice(0, revealedCount);
      const kLen = this.currentPoem.kimariji.length;
      let kimarijiText = "";
      let restText = visible;
      if (this.difficulty === "easy") {
        kimarijiText = visible.slice(0, Math.min(kLen, visible.length));
        restText = visible.slice(kimarijiText.length);
      }
      const sub = this.difficulty === "easy" ? `\u6C7A\u307E\u308A\u5B57\uFF1A\u300C${this.currentPoem.kimariji}\u300D \uFF0F ${this.currentPoem.poet}` : `\u8A60\u307F\u4EBA\uFF1A${this.currentPoem.poet}`;
      this.uiHooks.onYomifudaUpdate(
        `\u7B2C ${this.roundIndex} \u9996\u30FB\u8AAD\u307F\u4E0A\u3052\u4E2D`,
        kimarijiText,
        restText,
        sub,
        false,
        this.currentPoem.artIndex,
        { text: this.currentPoem.goro, reading: this.currentPoem.goroReading, kimariji: this.currentPoem.kimariji }
      );
    }
    updateCpuDecisions() {
      if (!this.currentPoem) return;
      for (let i = 0; i < this.cpuPlans.length; i++) {
        const plan = this.cpuPlans[i];
        const part = this.participants[plan.id];
        if (part.cooldownSec > 0) continue;
        if (plan.willFoul && !plan.fouledThisRound && this.readingElapsed >= plan.foulElapsed) {
          plan.fouledThisRound = true;
          const wrongCards = this.cards.filter((c) => !c.taken && c.poem.id !== this.currentPoem.id);
          if (wrongCards.length > 0) {
            const wrong = import_phaser.default.Utils.Array.GetRandom(wrongCards);
            this.triggerFoul(plan.id, wrong);
            continue;
          }
        }
        if (this.readingElapsed >= plan.triggerElapsed) {
          const targetCard = this.cards.find((c) => !c.taken && c.poem.id === this.currentPoem.id);
          if (targetCard) {
            this.captureCard(plan.id, targetCard);
            return;
          }
        }
      }
    }
    onPlayerTapCard(card) {
      if (this.screenMode !== "playing" || this.roundPhase !== "reading" || card.taken || !this.currentPoem) {
        return;
      }
      if (this.participants.player.cooldownSec > 0) {
        this.shakeObject(this.playerBadgeContainer, this.playerAnchor.x, 6);
        return;
      }
      if (card.poem.id === this.currentPoem.id) {
        this.captureCard("player", card);
      } else {
        this.triggerFoul("player", card);
      }
    }
    showFloatingCallout(x, y, label, isFoul) {
      if (this.calloutPool.length === 0) return;
      const txt = this.calloutPool[this.calloutCursor % this.calloutPool.length];
      this.calloutCursor = (this.calloutCursor + 1) % this.calloutPool.length;
      this.tweens.killTweensOf(txt);
      txt.setText(label).setPosition(x, y).setAlpha(1).setScale(1).setAngle(isFoul ? import_phaser.default.Math.FloatBetween(-8, 8) : 0).setBackgroundColor(isFoul ? "#c93326" : "").setPadding(isFoul ? { x: 8, y: 4 } : { x: 0, y: 0 }).setStroke(isFoul ? "#5c0e08" : "#8e1e15", isFoul ? 2 : 5).setFontSize(isFoul ? "18px" : "22px").setVisible(true);
      this.tweens.add({
        targets: txt,
        y: y - (isFoul ? 28 : 54),
        alpha: 0,
        scale: 1.16,
        duration: isFoul ? 900 : 1e3,
        ease: "Cubic.easeOut",
        onComplete: () => {
          txt.setVisible(false);
        }
      });
    }
    triggerFoul(who, wrongCard) {
      const part = this.participants[who];
      part.fouls += 1;
      part.cooldownSec = 1.6;
      this.audio.playSlide();
      this.audio.playFoul();
      navigator.vibrate?.(40);
      this.animateHandReach(who, wrongCard.baseX, wrongCard.baseY, true);
      this.shakeObject(wrongCard.sprite, wrongCard.baseX, 8);
      this.showFloatingCallout(wrongCard.baseX, wrongCard.baseY, "\u2715 \u304A\u624B\u3064\u304D\uFF01", true);
      if (who === "player") {
        this.updatePlayerStatusLabel();
        this.shakeObject(this.playerBadgeContainer, this.playerAnchor.x, 8);
        const smirker = import_phaser.default.Utils.Array.GetRandom(["kitsune", "tengu", "neko"]);
        this.setCpuExpression(smirker, 1, 0.9);
      } else {
        this.setCpuExpression(who, 3, 1.5);
        this.showCpuBubble(who, import_phaser.default.Utils.Array.GetRandom(part.foulLines));
      }
    }
    captureCard(winner, card) {
      if (card.taken || !this.currentPoem) return;
      card.taken = true;
      card.hovered = false;
      card.sprite.disableInteractive();
      this.roundPhase = "captured";
      this.phaseTimer = 2.05;
      const part = this.participants[winner];
      part.score += 1;
      this.updateScoreLabels();
      let remaining = 0;
      for (let i = 0; i < this.cards.length; i++) {
        if (!this.cards[i].taken) remaining++;
      }
      this.uiHooks.onHudUpdate(remaining, CARDS_PER_MATCH, this.difficulty);
      this.audio.playSlide();
      this.time.delayedCall(90, () => {
        this.audio.playSlap();
        if (winner === "player") {
          this.audio.playCapture();
          navigator.vibrate?.(20);
        } else {
          this.audio.playCpuTake();
        }
      });
      this.speech.speakCaptureCallout(this.currentPoem.shimoReading, part.shortName, winner === "player");
      const winnerBannerText = winner === "player" ? "\u2605 \u3042\u306A\u305F\u304C\u7372\u5F97\uFF01 \u2605" : `${part.name}\u304C\u7372\u5F97\uFF01`;
      this.uiHooks.onYomifudaUpdate(
        winnerBannerText,
        "",
        `\u300C${this.currentPoem.shimo}\u300D`,
        `\u4E0A\u306E\u53E5\uFF1A${this.currentPoem.kami}\uFF08${this.currentPoem.poet}\uFF09`,
        true,
        this.currentPoem.artIndex,
        { text: this.currentPoem.goro, reading: this.currentPoem.goroReading, kimariji: this.currentPoem.kimariji }
      );
      this.animateHandReach(winner, card.baseX, card.baseY, false);
      this.spawnCaptureBurst(card.baseX, card.baseY, winner === "player");
      const dest = this.getParticipantAnchor(winner);
      card.sprite.setDepth(24);
      this.tweens.killTweensOf(card.sprite);
      this.tweens.add({
        targets: card.sprite,
        x: dest.x,
        y: dest.y,
        scaleX: card.baseScale * 0.48,
        scaleY: card.baseScale * 0.48,
        angle: card.baseAngle + import_phaser.default.Math.Between(-35, 35),
        alpha: 0,
        delay: 140,
        duration: 460,
        ease: "Cubic.easeIn",
        onComplete: () => {
          card.sprite.setVisible(false);
        }
      });
      this.showFloatingCallout(
        card.baseX,
        card.baseY - 12,
        winner === "player" ? "\u304A\u898B\u4E8B\uFF01" : `${part.shortName}\u7372\u5F97\uFF01`,
        false
      );
      for (const id of ["kitsune", "tengu", "neko"]) {
        if (id === winner) {
          this.setCpuExpression(id, 1, 1.85);
          this.showCpuBubble(id, import_phaser.default.Utils.Array.GetRandom(this.participants[id].winLines));
        } else {
          this.setCpuExpression(id, 2, 1.5);
          if (winner === "player" || Math.random() < 0.55) {
            this.showCpuBubble(id, import_phaser.default.Utils.Array.GetRandom(this.participants[id].shockLines));
          }
        }
      }
    }
    animateHandReach(who, targetX, targetY, isFoul) {
      const hand = this.handPool[who];
      if (!hand) return;
      const start = this.getParticipantAnchor(who);
      const angleRad = Math.atan2(targetY - start.y, targetX - start.x);
      const rotation = angleRad + Math.PI / 2;
      this.tweens.killTweensOf(hand);
      hand.setPosition(start.x, start.y).setRotation(rotation).setScale(Math.min(0.62, Math.max(0.36, this.scale.height / 1350))).setAlpha(1).setVisible(true);
      this.tweens.add({
        targets: hand,
        x: targetX,
        y: targetY,
        duration: isFoul ? 115 : 130,
        ease: "Cubic.easeOut",
        onComplete: () => {
          this.tweens.add({
            targets: hand,
            x: start.x,
            y: start.y,
            alpha: 0.2,
            delay: isFoul ? 90 : 170,
            duration: 210,
            ease: "Cubic.easeIn",
            onComplete: () => {
              hand.setVisible(false);
            }
          });
        }
      });
    }
    spawnCaptureBurst(x, y, isPlayer) {
      const count = isPlayer ? 9 : 5;
      let spawned = 0;
      for (let i = 0; i < this.burstPool.length && spawned < count; i++) {
        const bp = this.burstPool[i];
        if (bp.active) continue;
        const ang = Math.PI * 2 * spawned / count + import_phaser.default.Math.FloatBetween(-0.22, 0.22);
        const speed = import_phaser.default.Math.FloatBetween(120, 260);
        bp.active = true;
        bp.vx = Math.cos(ang) * speed;
        bp.vy = Math.sin(ang) * speed;
        bp.vRot = import_phaser.default.Math.FloatBetween(-4.5, 4.5);
        bp.life = 0;
        bp.maxLife = import_phaser.default.Math.FloatBetween(0.45, 0.62);
        bp.startScale = import_phaser.default.Math.FloatBetween(0.08, 0.14);
        bp.sprite.setPosition(x, y).setRotation(import_phaser.default.Math.FloatBetween(0, Math.PI * 2)).setAlpha(1).setScale(bp.startScale).setVisible(true);
        spawned++;
      }
    }
    setCpuExpression(id, frame, durationSec) {
      const part = this.participants[id];
      const widget = this.cpuWidgets[id];
      if (!part || !widget) return;
      part.expression = frame;
      part.expressionTimer = durationSec;
      widget.portrait.setFrame(frame);
      if (frame === 1) {
        this.tweens.killTweensOf(widget.portrait);
        widget.portrait.y = 0;
        this.tweens.add({
          targets: widget.portrait,
          y: -8,
          duration: 120,
          yoyo: true,
          repeat: 1,
          ease: "Quad.easeOut"
        });
      } else if (frame === 2 || frame === 3) {
        this.shakeObject(widget.container, widget.baseX, 6);
      }
    }
    showCpuBubble(id, text) {
      const widget = this.cpuWidgets[id];
      if (!widget) return;
      widget.bubbleText.setText(text);
      const padX = 12;
      const padY = 6;
      const bw = Math.max(70, widget.bubbleText.width + padX * 2);
      const bh = widget.bubbleText.height + padY * 2;
      widget.bubbleBg.setDisplaySize(bw, bh);
      this.tweens.killTweensOf(widget.bubbleContainer);
      widget.bubbleContainer.setVisible(true).setAlpha(1).setScale(0.85);
      this.tweens.add({
        targets: widget.bubbleContainer,
        scale: 1,
        duration: 120,
        ease: "Back.easeOut",
        onComplete: () => {
          this.tweens.add({
            targets: widget.bubbleContainer,
            alpha: 0,
            delay: 1200,
            duration: 260,
            onComplete: () => {
              widget.bubbleContainer.setVisible(false);
            }
          });
        }
      });
    }
    shakeObject(target, baseX, intensity) {
      this.tweens.killTweensOf(target);
      target.x = baseX;
      this.tweens.add({
        targets: target,
        x: baseX + intensity,
        duration: 45,
        yoyo: true,
        repeat: 3,
        onComplete: () => {
          target.x = baseX;
        }
      });
    }
    updateScoreLabels() {
      this.playerScoreText?.setText(`\u3042\u306A\u305F\uFF1A${this.participants.player.score}\u679A`);
      this.updatePlayerStatusLabel();
      for (const id of ["kitsune", "tengu", "neko"]) {
        const w = this.cpuWidgets[id];
        if (w) {
          w.scoreText.setText(`${this.participants[id].score}\u679A`);
        }
      }
    }
    updatePlayerStatusLabel() {
      if (!this.playerStatusText) return;
      const cd = this.participants.player.cooldownSec;
      const nextText = cd > 0 ? `\u304A\u624B\u3064\u304D\u4E2D\u2026 (${cd.toFixed(1)}\u79D2)` : "\u4E0B\u306E\u53E5\u306E\u672D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u53D6\u308D\u3046\uFF01";
      if (nextText === this.lastPlayerStatusStr) return;
      this.lastPlayerStatusStr = nextText;
      this.playerStatusText.setText(nextText);
      this.playerStatusText.setColor(cd > 0 ? "#ff8a80" : "#f6e2a1");
    }
    finishMatch() {
      this.roundPhase = "finished";
      this.screenMode = "gameover";
      this.currentPoem = null;
      this.speech.cancel();
      this.audio.playFanfare();
      for (let i = 0; i < 6; i++) {
        this.time.delayedCall(i * 110, () => {
          if (this.screenMode !== "gameover") return;
          this.spawnCaptureBurst(
            import_phaser.default.Math.Between(60, Math.max(120, this.scale.width - 60)),
            import_phaser.default.Math.Between(80, Math.max(140, this.scale.height - 80)),
            false
          );
        });
      }
      const rankings = Object.values(this.participants).sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.fouls - b.fouls;
      });
      this.uiHooks.onScreenChange("gameover");
      this.uiHooks.onMatchEnd(rankings, this.difficulty);
    }
    getParticipantAnchor(who) {
      if (who === "player") {
        return { x: this.playerAnchor.x, y: this.playerAnchor.y };
      }
      const w = this.cpuWidgets[who];
      return w ? { x: w.baseX, y: w.baseY } : { x: this.scale.width / 2, y: 0 };
    }
    layout(width, height) {
      if (!this.bgImage || width <= 0 || height <= 0) return;
      const bgScale = Math.max(width / 2048, height / 1024);
      this.bgImage.setPosition(width / 2, height / 2).setScale(bgScale);
      const decorCount = this.decorCards.length;
      const decorScale = Math.min(width, height) / 930;
      for (let i = 0; i < decorCount; i++) {
        const t = i / Math.max(1, decorCount - 1) - 0.5;
        const cx = width / 2 + t * Math.min(width * 0.72, 680);
        const cy = height * 0.84 + Math.abs(t) * 44;
        this.decorCards[i].setPosition(cx, cy).setScale(Math.max(0.42, decorScale)).setAngle(t * 28);
      }
      const isPortrait = height > width;
      const isShortLandscape = !isPortrait && height < 480;
      const portraitRadius = isPortrait ? 30 : isShortLandscape ? 27 : 38;
      const portraitScale = portraitRadius * 2 / 256;
      const kitsuneW = this.cpuWidgets.kitsune;
      const tenguW = this.cpuWidgets.tengu;
      const nekoW = this.cpuWidgets.neko;
      const styleWidget = (w, x, y, bubbleOffsetY) => {
        if (!w) return;
        w.baseX = x;
        w.baseY = y;
        w.container.setPosition(x, y);
        w.portrait.setScale(portraitScale);
        const ringDiameter = (portraitRadius + 4) * 2;
        w.ring.setDisplaySize(ringDiameter, ringDiameter);
        const plateW = isPortrait ? 86 : 108;
        const plateY = portraitRadius + 13;
        w.namePlate.setPosition(0, plateY).setDisplaySize(plateW, 22);
        w.nameText.setPosition(0, plateY).setFontSize(isPortrait ? "11px" : "12px");
        w.scoreText.setPosition(portraitRadius * 0.85, -portraitRadius * 0.78).setFontSize(isPortrait ? "12px" : "14px");
        w.bubbleContainer.setPosition(0, bubbleOffsetY);
      };
      let gridLeft;
      let gridRight;
      let gridTop;
      let gridBottom;
      let cols;
      let rows;
      if (isPortrait) {
        const cpuY = 172;
        styleWidget(kitsuneW, width * 0.2, cpuY, 54);
        styleWidget(tenguW, width * 0.5, cpuY, 54);
        styleWidget(nekoW, width * 0.8, cpuY, 54);
        this.playerAnchor = { x: width / 2, y: height - 38 };
        cols = 4;
        rows = 6;
        gridLeft = 14;
        gridRight = width - 14;
        gridTop = 236;
        gridBottom = height - 74;
      } else if (isShortLandscape) {
        styleWidget(tenguW, 64, 114, -46);
        styleWidget(kitsuneW, 64, 248, -46);
        styleWidget(nekoW, width - 64, 168, -46);
        this.playerAnchor = { x: width / 2, y: height - 24 };
        cols = 6;
        rows = 4;
        gridLeft = 128;
        gridRight = width - 128;
        gridTop = 64;
        gridBottom = height - 52;
      } else {
        const sideX = Math.max(76, Math.min(118, width * 0.085));
        styleWidget(kitsuneW, sideX, height * 0.52, -62);
        styleWidget(nekoW, width - sideX, height * 0.52, -62);
        styleWidget(tenguW, sideX, Math.min(176, height * 0.22), 62);
        this.playerAnchor = { x: width / 2, y: height - 36 };
        cols = 6;
        rows = 4;
        gridLeft = sideX + 76;
        gridRight = width - sideX - 76;
        gridTop = 104;
        gridBottom = height - 74;
      }
      const badgeW = isShortLandscape ? 230 : Math.min(310, width - 32);
      const badgeH = isShortLandscape ? 38 : 48;
      this.playerBadgeContainer.setPosition(this.playerAnchor.x, this.playerAnchor.y);
      this.playerBadgeBg.setDisplaySize(badgeW, badgeH);
      if (isShortLandscape) {
        this.playerScoreText.setPosition(0, 0).setFontSize("15px");
        this.playerStatusText.setVisible(false);
      } else {
        this.playerScoreText.setPosition(0, -8).setFontSize("17px");
        this.playerStatusText.setPosition(0, 12).setVisible(true);
      }
      if (this.cards.length > 0) {
        const availW = Math.max(120, gridRight - gridLeft);
        const availH = Math.max(120, gridBottom - gridTop);
        const gapX = isPortrait ? 8 : isShortLandscape ? 8 : 14;
        const gapY = isPortrait ? 8 : isShortLandscape ? 6 : 12;
        const cellW = (availW - gapX * (cols - 1)) / cols;
        const cellH = (availH - gapY * (rows - 1)) / rows;
        const scale = Math.min(cellW / CELL_W, cellH / CELL_H);
        const totalGridW = cols * (CELL_W * scale) + (cols - 1) * gapX;
        const totalGridH = rows * (CELL_H * scale) + (rows - 1) * gapY;
        const startX = gridLeft + (availW - totalGridW) / 2 + CELL_W * scale / 2;
        const startY = gridTop + (availH - totalGridH) / 2 + CELL_H * scale / 2;
        for (let i = 0; i < this.cards.length; i++) {
          const card = this.cards[i];
          const col = card.slotIndex % cols;
          const row = Math.floor(card.slotIndex / cols);
          const cx = startX + col * (CELL_W * scale + gapX);
          const cy = startY + row * (CELL_H * scale + gapY);
          card.baseX = cx;
          card.baseY = cy;
          card.baseScale = scale;
          if (!card.taken) {
            card.sprite.setPosition(cx, cy).setScale(scale).setAngle(card.baseAngle);
          }
        }
      }
    }
  };

  // src/main.ts
  var DIFF_INFO = {
    easy: {
      label: "\u3084\u3055\u3057\u3044",
      desc: "\u6C7A\u307E\u308A\u5B57\u304C\u8D64\u304F\u8868\u793A\u3055\u308C\u3001CPU\u306E\u53CD\u5FDC\u3082\u3086\u3063\u305F\u308A\u3002\u521D\u3081\u3066\u306E\u65B9\u306B\u304A\u3059\u3059\u3081\uFF01"
    },
    normal: {
      label: "\u3075\u3064\u3046",
      desc: "\u6A19\u6E96\u7684\u306A\u30B9\u30D4\u30FC\u30C9\u30673\u4EBA\u306E\u9054\u4EBA\u3068\u7AF6\u3044\u5408\u3044\u307E\u3059\u3002\u7D20\u65E9\u304F\u4E0B\u306E\u53E5\u3092\u898B\u3064\u3051\u3088\u3046\uFF01"
    },
    hard: {
      label: "\u3080\u305A\u304B\u3057\u3044",
      desc: "CPU\u304C\u300C\u6C7A\u307E\u308A\u5B57\u300D\u3092\u5148\u8AAD\u307F\u3057\u3066\u96FB\u5149\u77F3\u706B\u3067\u672D\u3092\u53D6\u308A\u306B\u6765\u307E\u3059\u3002\u672C\u6C17\u306E\u52DD\u8CA0\uFF01"
    }
  };
  function getPoetArtBgPos(artIndex) {
    const cols = 10;
    const rows = 10;
    const total = cols * rows;
    const safe = (artIndex % total + total) % total;
    const col = safe % cols;
    const row = Math.floor(safe / cols);
    const posX = col / (cols - 1) * 100;
    const posY = row / (rows - 1) * 100;
    return `${posX}% ${posY}%`;
  }
  function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function formatKamiReadingWithKimariji(poem) {
    const kLen = poem.kimariji.length;
    const head = escapeHtml(poem.kamiReading.slice(0, kLen));
    const tail = escapeHtml(poem.kamiReading.slice(kLen));
    return `<span class="kimariji">${head}</span>${tail}`;
  }
  function formatGoroWithKimariji(goro, kimariji) {
    if (!kimariji) return escapeHtml(goro);
    const idx = goro.indexOf(kimariji);
    if (idx >= 0) {
      const pre = escapeHtml(goro.slice(0, idx));
      const mid = escapeHtml(goro.slice(idx, idx + kimariji.length));
      const post = escapeHtml(goro.slice(idx + kimariji.length));
      return `${pre}<span class="kimariji">${mid}</span>${post}`;
    }
    return escapeHtml(goro);
  }
  function boot() {
    const audio = new KarutaAudio();
    const speech = new KarutaSpeech();
    const scene = new KarutaScene();
    let selectedDifficulty = "normal";
    const titleOverlay = document.getElementById("title-overlay");
    const hudOverlay = document.getElementById("hud-overlay");
    const yomifudaWrap = document.getElementById("yomifuda-wrap");
    const yomifudaGoro = document.getElementById("yomifuda-goro");
    const yomifudaGoroText = document.getElementById("yomifuda-goro-text");
    const yomifudaGoroKana = document.getElementById("yomifuda-goro-kana");
    const yomifudaBanner = document.getElementById("yomifuda-banner");
    const yomifudaArt = document.getElementById("yomifuda-art");
    const yomifudaTag = document.getElementById("yomifuda-tag");
    const yomifudaTextKimariji = document.getElementById("yomifuda-text-kimariji");
    const yomifudaTextRest = document.getElementById("yomifuda-text-rest");
    const yomifudaSub = document.getElementById("yomifuda-sub");
    const resultOverlay = document.getElementById("result-overlay");
    const hudRemaining = document.getElementById("hud-remaining");
    const hudDiffBadge = document.getElementById("hud-diff-badge");
    const diffDesc = document.getElementById("diff-desc");
    const diffButtons = Array.from(document.querySelectorAll(".diff-btn"));
    const startBtn = document.getElementById("start-btn");
    const btnOpenStudy = document.getElementById("btn-open-study");
    const controlHint = document.getElementById("control-hint");
    const btnVoice = document.getElementById("btn-voice");
    const btnMute = document.getElementById("btn-mute");
    const btnBackTitle = document.getElementById("btn-back-title");
    const resultHeading = document.getElementById("result-heading");
    const resultMsg = document.getElementById("result-msg");
    const rankingList = document.getElementById("ranking-list");
    const btnResultTitle = document.getElementById("btn-result-title");
    const btnResultRematch = document.getElementById("btn-result-rematch");
    const btnResultStudy = document.getElementById("btn-result-study");
    const studyOverlay = document.getElementById("study-overlay");
    const studyList = document.getElementById("study-list");
    const studySearch = document.getElementById("study-search");
    const studyCountBadge = document.getElementById("study-count-badge");
    const btnCloseStudy = document.getElementById("btn-close-study");
    const studyFilterBtns = Array.from(document.querySelectorAll(".study-filter-btn"));
    let activeStudyFilter = "all";
    let playingStudyPoemId = null;
    let studyRenderedKey = "";
    let studySearchTimer = null;
    let phaserGameRef = null;
    if (window.matchMedia?.("(pointer: coarse)").matches) {
      controlHint.textContent = "\u672D\u3092\u30BF\u30C3\u30D7\u3057\u3066\u7D20\u65E9\u304F\u7372\u5F97 \uFF0F \u304A\u624B\u3064\u304D\u306B\u6CE8\u610F\uFF01";
    }
    const syncAudioButtons = () => {
      const muted = audio.isMuted();
      btnMute.innerHTML = muted ? '\u{1F507}<span class="btn-text"> \u6D88\u97F3</span>' : '\u{1F50A}<span class="btn-text"> \u97F3ON</span>';
      const voiceOn = speech.isEnabled();
      btnVoice.innerHTML = voiceOn ? '\u{1F5E3}\uFE0F<span class="btn-text"> \u97F3\u58F0ON</span>' : '\u{1F92B}<span class="btn-text"> \u97F3\u58F0OFF</span>';
    };
    syncAudioButtons();
    const syncStudyPlayingVisuals = () => {
      const cards = studyList.querySelectorAll(".yomifuda-card");
      for (const card of cards) {
        const id = Number(card.dataset.poemId);
        const isPlaying = playingStudyPoemId === id;
        card.classList.toggle("is-playing", isPlaying);
        const btn = card.querySelector(".yc-play-btn");
        if (btn) {
          btn.classList.toggle("playing", isPlaying);
          btn.textContent = isPlaying ? "\u23F9 \u8AAD\u307F\u4E0A\u3052\u505C\u6B62" : "\u{1F50A} \u8AAD\u307F\u4E0A\u3052\u3092\u805E\u304F";
        }
      }
    };
    const renderStudyList = (force = false) => {
      const q = studySearch.value.trim().toLowerCase();
      const renderKey = `${activeStudyFilter}|${q}`;
      if (!force && renderKey === studyRenderedKey) return;
      studyRenderedKey = renderKey;
      const filtered = HYAKUNIN_ISSHU.filter((poem) => {
        if (activeStudyFilter === "1" && poem.kimariji.length !== 1) return false;
        if (activeStudyFilter === "2" && poem.kimariji.length !== 2) return false;
        if (activeStudyFilter === "3" && poem.kimariji.length !== 3) return false;
        if (activeStudyFilter === "4plus" && poem.kimariji.length < 4) return false;
        if (!q) return true;
        const haystack = `${poem.id} ${poem.poet} ${poem.kami} ${poem.kamiReading} ${poem.shimo} ${poem.shimoReading} ${poem.kimariji} ${poem.goro} ${poem.goroReading}`.toLowerCase();
        return haystack.includes(q);
      });
      studyCountBadge.textContent = filtered.length === HYAKUNIN_ISSHU.length ? `\u5168${HYAKUNIN_ISSHU.length}\u9996` : `${filtered.length} / ${HYAKUNIN_ISSHU.length}\u9996`;
      if (filtered.length === 0) {
        studyList.innerHTML = '<div class="study-empty">\u8A72\u5F53\u3059\u308B\u6B4C\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3067\u3057\u305F</div>';
        return;
      }
      const frag = document.createDocumentFragment();
      for (const poem of filtered) {
        const card = document.createElement("article");
        card.className = `yomifuda-card${playingStudyPoemId === poem.id ? " is-playing" : ""}`;
        card.dataset.poemId = String(poem.id);
        const isPlaying = playingStudyPoemId === poem.id;
        const bgPos = getPoetArtBgPos(poem.artIndex);
        card.innerHTML = `
        <div class="yc-top">
          <div class="yc-meta">
            <span class="yc-num">\u7B2C${poem.id}\u756A</span>
            <span>${escapeHtml(poem.poet)}</span>
          </div>
          <span class="yc-kimariji-pill">\u6C7A\u307E\u308A\u5B57\uFF1A${escapeHtml(poem.kimariji)}\uFF08${poem.kimariji.length}\u5B57\uFF09</span>
        </div>
        <div class="yc-body">
          <div class="yc-art" style="background-position: ${bgPos}" aria-hidden="true"></div>
          <div class="yc-poems">
            <div>
              <span class="yc-block-label">\u4E0A\u306E\u53E5</span>
              <div class="yc-kami">${escapeHtml(poem.kami)}</div>
              <div class="yc-kami-kana">${formatKamiReadingWithKimariji(poem)}</div>
            </div>
            <div class="yc-shimo-row">
              <div>
                <span class="yc-block-label">\u4E0B\u306E\u53E5\uFF08\u53D6\u308A\u672D\uFF09</span>
                <div class="yc-shimo-text">${escapeHtml(poem.shimo)}</div>
                <div class="yc-shimo-kana">${escapeHtml(poem.shimoLines.join(" \uFF0F "))}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="yc-footer">
          <div class="yc-goro">
            <span class="yc-goro-label">\u8A9E\u5442</span>
            <div class="yc-goro-body">
              <div class="yc-goro-text">${formatGoroWithKimariji(poem.goro, poem.kimariji)}</div>
              <div class="yc-goro-kana">${escapeHtml(poem.goroReading)}</div>
            </div>
          </div>
          <button type="button" class="yc-play-btn${isPlaying ? " playing" : ""}" data-play-id="${poem.id}">
            ${isPlaying ? "\u23F9 \u8AAD\u307F\u4E0A\u3052\u505C\u6B62" : "\u{1F50A} \u8AAD\u307F\u4E0A\u3052\u3092\u805E\u304F"}
          </button>
        </div>
      `;
        frag.appendChild(card);
      }
      studyList.innerHTML = "";
      studyList.appendChild(frag);
    };
    studyList.addEventListener("click", (ev) => {
      const btn = ev.target?.closest(".yc-play-btn");
      if (!btn) return;
      const poemId = Number(btn.dataset.playId);
      const poem = HYAKUNIN_ISSHU.find((p) => p.id === poemId);
      if (!poem) return;
      void audio.unlockAndLoad();
      speech.unlock();
      audio.playClick();
      if (playingStudyPoemId === poem.id) {
        playingStudyPoemId = null;
        speech.cancel();
        syncStudyPlayingVisuals();
        return;
      }
      if (!speech.isEnabled()) {
        speech.setEnabled(true);
        syncAudioButtons();
      }
      playingStudyPoemId = poem.id;
      syncStudyPlayingVisuals();
      speech.readPoem(poem.kamiReading, poem.shimoReading, {
        tag: `study_${poem.id}`,
        onFinish: () => {
          if (playingStudyPoemId === poem.id) {
            playingStudyPoemId = null;
            syncStudyPlayingVisuals();
          }
        }
      });
    });
    const openStudy = () => {
      void audio.unlockAndLoad();
      speech.unlock();
      audio.playClick();
      studyOverlay.classList.remove("hidden");
      phaserGameRef?.loop.sleep();
      renderStudyList();
    };
    const closeStudy = () => {
      if (studyOverlay.classList.contains("hidden")) return;
      audio.playClick();
      if (playingStudyPoemId !== null) {
        playingStudyPoemId = null;
        speech.cancel();
      }
      studyOverlay.classList.add("hidden");
      if (!document.hidden) {
        phaserGameRef?.loop.wake();
      }
    };
    btnOpenStudy.addEventListener("click", openStudy);
    btnResultStudy.addEventListener("click", openStudy);
    btnCloseStudy.addEventListener("click", closeStudy);
    studyOverlay.addEventListener("click", (ev) => {
      if (ev.target === studyOverlay) {
        closeStudy();
      }
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !studyOverlay.classList.contains("hidden")) {
        closeStudy();
      }
    });
    studySearch.addEventListener("input", () => {
      if (studySearchTimer !== null) {
        window.clearTimeout(studySearchTimer);
      }
      studySearchTimer = window.setTimeout(() => {
        studySearchTimer = null;
        renderStudyList();
      }, 80);
    });
    for (const fBtn of studyFilterBtns) {
      fBtn.addEventListener("click", () => {
        audio.playClick();
        const f = fBtn.dataset.filter || "all";
        activeStudyFilter = f;
        for (const b of studyFilterBtns) {
          b.classList.toggle("active", b === fBtn);
        }
        renderStudyList();
      });
    }
    for (const btn of diffButtons) {
      btn.addEventListener("click", () => {
        void audio.unlockAndLoad();
        speech.unlock();
        audio.playClick();
        const diff = btn.dataset.diff;
        if (diff && DIFF_INFO[diff]) {
          selectedDifficulty = diff;
          for (const b of diffButtons) {
            b.classList.toggle("active", b === btn);
          }
          diffDesc.textContent = DIFF_INFO[diff].desc;
        }
      });
    }
    let sceneReady = false;
    startBtn.disabled = true;
    const startCurrentMatch = () => {
      if (!sceneReady) return;
      closeStudy();
      void audio.unlockAndLoad();
      speech.unlock();
      scene.startMatch(selectedDifficulty);
    };
    startBtn.addEventListener("click", startCurrentMatch);
    btnResultRematch.addEventListener("click", startCurrentMatch);
    btnBackTitle.addEventListener("click", () => {
      audio.playClick();
      scene.returnToTitle();
    });
    btnResultTitle.addEventListener("click", () => {
      audio.playClick();
      scene.returnToTitle();
    });
    btnMute.addEventListener("click", () => {
      void audio.unlockAndLoad();
      audio.toggleMute();
      syncAudioButtons();
    });
    btnVoice.addEventListener("click", () => {
      speech.toggle();
      audio.playClick();
      syncAudioButtons();
    });
    let lastYomiTag = "";
    let lastYomiKimariji = "";
    let lastYomiRest = "";
    let lastYomiSub = "";
    let lastYomiCaptured = false;
    let lastYomiArtIndex = void 0;
    let lastYomiGoroKey = "";
    let lastHudRemaining = -1;
    let lastHudDiff = "";
    let poetSheetPrefetched = false;
    scene.configure(audio, speech, {
      onScreenChange(screen) {
        sceneReady = true;
        startBtn.disabled = false;
        if (!poetSheetPrefetched) {
          poetSheetPrefetched = true;
          const warm = new Image();
          warm.decoding = "async";
          warm.src = "assets/sprites/yomifuda_poets_10x10.png";
        }
        titleOverlay.classList.toggle("hidden", screen !== "title");
        hudOverlay.classList.toggle("hidden", screen !== "playing");
        yomifudaWrap.classList.toggle("hidden", screen !== "playing");
        resultOverlay.classList.toggle("hidden", screen !== "gameover");
      },
      onHudUpdate(remaining, _total, diff) {
        if (remaining !== lastHudRemaining) {
          lastHudRemaining = remaining;
          hudRemaining.textContent = String(remaining);
        }
        const diffLabel = DIFF_INFO[diff].label;
        if (diffLabel !== lastHudDiff) {
          lastHudDiff = diffLabel;
          hudDiffBadge.textContent = diffLabel;
        }
      },
      onYomifudaUpdate(tag, kimarijiText, restText, sub, captured, artIndex, goro) {
        if (tag !== lastYomiTag) {
          lastYomiTag = tag;
          yomifudaTag.textContent = tag;
        }
        if (kimarijiText !== lastYomiKimariji) {
          lastYomiKimariji = kimarijiText;
          yomifudaTextKimariji.textContent = kimarijiText;
        }
        if (restText !== lastYomiRest) {
          lastYomiRest = restText;
          yomifudaTextRest.textContent = restText;
        }
        if (sub !== lastYomiSub) {
          lastYomiSub = sub;
          yomifudaSub.textContent = sub;
        }
        if (captured !== lastYomiCaptured) {
          lastYomiCaptured = captured;
          yomifudaBanner.classList.toggle("captured", captured);
        }
        const normalizedArt = typeof artIndex === "number" ? artIndex : null;
        if (normalizedArt !== lastYomiArtIndex) {
          lastYomiArtIndex = normalizedArt;
          if (normalizedArt !== null) {
            yomifudaArt.style.backgroundPosition = getPoetArtBgPos(normalizedArt);
            yomifudaArt.classList.remove("hidden");
          } else {
            yomifudaArt.classList.add("hidden");
          }
        }
        const goroKey = goro && goro.text ? `${goro.kimariji}|${goro.text}|${goro.reading ?? ""}` : "";
        if (goroKey !== lastYomiGoroKey) {
          lastYomiGoroKey = goroKey;
          if (goro && goro.text) {
            yomifudaGoroText.innerHTML = formatGoroWithKimariji(goro.text, goro.kimariji);
            yomifudaGoroKana.textContent = goro.reading ?? "";
            yomifudaGoroKana.classList.toggle("hidden", !goro.reading);
            yomifudaGoro.classList.remove("hidden");
          } else {
            yomifudaGoroText.textContent = "";
            yomifudaGoroKana.textContent = "";
            yomifudaGoroKana.classList.add("hidden");
            yomifudaGoro.classList.add("hidden");
          }
        }
      },
      onMatchEnd(rankings, diff) {
        const playerRank = rankings.findIndex((r) => r.id === "player") + 1;
        if (playerRank === 1) {
          resultHeading.textContent = "\u795D\u30FB\u512A\u52DD\uFF01";
          resultMsg.textContent = `\u304A\u3081\u3067\u3068\u3046\u3054\u3056\u3044\u307E\u3059\uFF01\u65B0\u6625\u304B\u308B\u305F\u5408\u6226\uFF08${DIFF_INFO[diff].label}\uFF09\u3092\u5236\u3057\u307E\u3057\u305F\uFF01`;
        } else if (playerRank === 2) {
          resultHeading.textContent = "\u60DC\u3057\u304F\u3082\u7B2C2\u4F4D\uFF01";
          resultMsg.textContent = `\u3042\u3068\u4E00\u6B69\u306E\u597D\u52DD\u8CA0\uFF01\uFF08\u96E3\u6613\u5EA6\uFF1A${DIFF_INFO[diff].label}\uFF09`;
        } else {
          resultHeading.textContent = `\u8A66\u5408\u7D42\u4E86\uFF08\u7B2C${playerRank}\u4F4D\uFF09`;
          resultMsg.textContent = `\u9054\u4EBA\u305F\u3061\u306F\u624B\u5F37\u3044\uFF01\u3082\u3046\u4E00\u5EA6\u6311\u6226\u3057\u3066\u307F\u3088\u3046\uFF08${DIFF_INFO[diff].label}\uFF09`;
        }
        rankingList.innerHTML = "";
        rankings.forEach((entry, idx) => {
          const row = document.createElement("div");
          row.className = `rank-row${entry.id === "player" ? " is-player" : ""}`;
          row.innerHTML = `
          <div class="rank-left">
            <span class="rank-medal">${idx + 1}</span>
            <span>${entry.name}</span>
          </div>
          <div>
            <span class="rank-score">${entry.score}\u679A</span>
            <span class="rank-fouls">\u304A\u624B\u3064\u304D ${entry.fouls}</span>
          </div>
        `;
          rankingList.appendChild(row);
        });
      }
    });
    const phaserGame = new import_phaser2.default.Game({
      type: import_phaser2.default.AUTO,
      parent: "game-container",
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundColor: "#2b241c",
      scale: {
        mode: import_phaser2.default.Scale.RESIZE,
        autoCenter: import_phaser2.default.Scale.NO_CENTER
      },
      fps: {
        target: 60,
        limit: 60
      },
      render: {
        antialias: false,
        antialiasGL: false,
        roundPixels: true,
        transparent: false,
        clearBeforeRender: false,
        powerPreference: "high-performance",
        mipmapFilter: "LINEAR_MIPMAP_LINEAR",
        batchSize: 4096
      },
      scene: [scene]
    });
    phaserGameRef = phaserGame;
    phaserGame.canvas?.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        speech.cancel();
        scene.setPaused(true);
        phaserGame.loop.sleep();
      } else {
        if (studyOverlay.classList.contains("hidden")) {
          phaserGame.loop.wake();
        }
        scene.setPaused(false);
      }
    });
    window.game = {
      get state() {
        return scene.getState();
      },
      sim(seconds) {
        const steps = Math.max(1, Math.ceil(seconds / 0.05));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          scene.stepSimulation(dt);
        }
      },
      pause() {
        scene.setPaused(true);
      },
      resume() {
        scene.setPaused(false);
      },
      startMatch(diff) {
        if (diff) selectedDifficulty = diff;
        if (sceneReady) {
          closeStudy();
          scene.startMatch(selectedDifficulty);
        }
      },
      returnToTitle() {
        closeStudy();
        scene.returnToTitle();
      },
      openStudy() {
        openStudy();
      },
      closeStudy() {
        closeStudy();
      }
    };
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vdG1wL3BmLWJ1aWxkLXBoYXNlci1zaGltLTR2T3Zxcy9waGFzZXItZ2xvYmFsLXNoaW0uY2pzIiwgIi4uL3NyYy9tYWluLnRzIiwgIi4uLy4uL29wdC9waWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0udHMiLCAiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9hdWRpby50cyIsICIuLi9zcmMvYXVkaW8udHMiLCAiLi4vc3JjL3NwZWVjaC50cyIsICIuLi9zcmMva2FydXRhU2NlbmUudHMiLCAiLi4vc3JjL3BvZW1zLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJtb2R1bGUuZXhwb3J0cyA9IGdsb2JhbFRoaXMuUGhhc2VyO1xuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IEthcnV0YUF1ZGlvIH0gZnJvbSAnLi9hdWRpbyc7XG5pbXBvcnQgeyBLYXJ1dGFTcGVlY2ggfSBmcm9tICcuL3NwZWVjaCc7XG5pbXBvcnQgeyBLYXJ1dGFTY2VuZSB9IGZyb20gJy4va2FydXRhU2NlbmUnO1xuaW1wb3J0IHsgSFlBS1VOSU5fSVNTSFUgfSBmcm9tICcuL3BvZW1zJztcbmltcG9ydCB0eXBlIHsgRGlmZmljdWx0eSwgUGFydGljaXBhbnRTdGF0ZSwgUG9lbSwgU2NyZWVuTW9kZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5jb25zdCBESUZGX0lORk86IFJlY29yZDxEaWZmaWN1bHR5LCB7IGxhYmVsOiBzdHJpbmc7IGRlc2M6IHN0cmluZyB9PiA9IHtcbiAgZWFzeToge1xuICAgIGxhYmVsOiAnXHUzMDg0XHUzMDU1XHUzMDU3XHUzMDQ0JyxcbiAgICBkZXNjOiAnXHU2QzdBXHUzMDdFXHUzMDhBXHU1QjU3XHUzMDRDXHU4RDY0XHUzMDRGXHU4ODY4XHU3OTNBXHUzMDU1XHUzMDhDXHUzMDAxQ1BVXHUzMDZFXHU1M0NEXHU1RkRDXHUzMDgyXHUzMDg2XHUzMDYzXHUzMDVGXHUzMDhBXHUzMDAyXHU1MjFEXHUzMDgxXHUzMDY2XHUzMDZFXHU2NUI5XHUzMDZCXHUzMDRBXHUzMDU5XHUzMDU5XHUzMDgxXHVGRjAxJyxcbiAgfSxcbiAgbm9ybWFsOiB7XG4gICAgbGFiZWw6ICdcdTMwNzVcdTMwNjRcdTMwNDYnLFxuICAgIGRlc2M6ICdcdTZBMTlcdTZFOTZcdTc2ODRcdTMwNkFcdTMwQjlcdTMwRDRcdTMwRkNcdTMwQzlcdTMwNjczXHU0RUJBXHUzMDZFXHU5MDU0XHU0RUJBXHUzMDY4XHU3QUY2XHUzMDQ0XHU1NDA4XHUzMDQ0XHUzMDdFXHUzMDU5XHUzMDAyXHU3RDIwXHU2NUU5XHUzMDRGXHU0RTBCXHUzMDZFXHU1M0U1XHUzMDkyXHU4OThCXHUzMDY0XHUzMDUxXHUzMDg4XHUzMDQ2XHVGRjAxJyxcbiAgfSxcbiAgaGFyZDoge1xuICAgIGxhYmVsOiAnXHUzMDgwXHUzMDVBXHUzMDRCXHUzMDU3XHUzMDQ0JyxcbiAgICBkZXNjOiAnQ1BVXHUzMDRDXHUzMDBDXHU2QzdBXHUzMDdFXHUzMDhBXHU1QjU3XHUzMDBEXHUzMDkyXHU1MTQ4XHU4QUFEXHUzMDdGXHUzMDU3XHUzMDY2XHU5NkZCXHU1MTQ5XHU3N0YzXHU3MDZCXHUzMDY3XHU2NzJEXHUzMDkyXHU1M0Q2XHUzMDhBXHUzMDZCXHU2NzY1XHUzMDdFXHUzMDU5XHUzMDAyXHU2NzJDXHU2QzE3XHUzMDZFXHU1MkREXHU4Q0EwXHVGRjAxJyxcbiAgfSxcbn07XG5cbnR5cGUgU3R1ZHlGaWx0ZXIgPSAnYWxsJyB8ICcxJyB8ICcyJyB8ICczJyB8ICc0cGx1cyc7XG5cbmZ1bmN0aW9uIGdldFBvZXRBcnRCZ1BvcyhhcnRJbmRleDogbnVtYmVyKTogc3RyaW5nIHtcbiAgY29uc3QgY29scyA9IDEwO1xuICBjb25zdCByb3dzID0gMTA7XG4gIGNvbnN0IHRvdGFsID0gY29scyAqIHJvd3M7XG4gIGNvbnN0IHNhZmUgPSAoKGFydEluZGV4ICUgdG90YWwpICsgdG90YWwpICUgdG90YWw7XG4gIGNvbnN0IGNvbCA9IHNhZmUgJSBjb2xzO1xuICBjb25zdCByb3cgPSBNYXRoLmZsb29yKHNhZmUgLyBjb2xzKTtcbiAgY29uc3QgcG9zWCA9IChjb2wgLyAoY29scyAtIDEpKSAqIDEwMDtcbiAgY29uc3QgcG9zWSA9IChyb3cgLyAocm93cyAtIDEpKSAqIDEwMDtcbiAgcmV0dXJuIGAke3Bvc1h9JSAke3Bvc1l9JWA7XG59XG5cbmZ1bmN0aW9uIGVzY2FwZUh0bWwoc3RyOiBzdHJpbmcpOiBzdHJpbmcge1xuICByZXR1cm4gc3RyXG4gICAgLnJlcGxhY2UoLyYvZywgJyZhbXA7JylcbiAgICAucmVwbGFjZSgvPC9nLCAnJmx0OycpXG4gICAgLnJlcGxhY2UoLz4vZywgJyZndDsnKVxuICAgIC5yZXBsYWNlKC9cIi9nLCAnJnF1b3Q7Jyk7XG59XG5cbmZ1bmN0aW9uIGZvcm1hdEthbWlSZWFkaW5nV2l0aEtpbWFyaWppKHBvZW06IFBvZW0pOiBzdHJpbmcge1xuICBjb25zdCBrTGVuID0gcG9lbS5raW1hcmlqaS5sZW5ndGg7XG4gIGNvbnN0IGhlYWQgPSBlc2NhcGVIdG1sKHBvZW0ua2FtaVJlYWRpbmcuc2xpY2UoMCwga0xlbikpO1xuICBjb25zdCB0YWlsID0gZXNjYXBlSHRtbChwb2VtLmthbWlSZWFkaW5nLnNsaWNlKGtMZW4pKTtcbiAgcmV0dXJuIGA8c3BhbiBjbGFzcz1cImtpbWFyaWppXCI+JHtoZWFkfTwvc3Bhbj4ke3RhaWx9YDtcbn1cblxuZnVuY3Rpb24gZm9ybWF0R29yb1dpdGhLaW1hcmlqaShnb3JvOiBzdHJpbmcsIGtpbWFyaWppOiBzdHJpbmcpOiBzdHJpbmcge1xuICBpZiAoIWtpbWFyaWppKSByZXR1cm4gZXNjYXBlSHRtbChnb3JvKTtcbiAgY29uc3QgaWR4ID0gZ29yby5pbmRleE9mKGtpbWFyaWppKTtcbiAgaWYgKGlkeCA+PSAwKSB7XG4gICAgY29uc3QgcHJlID0gZXNjYXBlSHRtbChnb3JvLnNsaWNlKDAsIGlkeCkpO1xuICAgIGNvbnN0IG1pZCA9IGVzY2FwZUh0bWwoZ29yby5zbGljZShpZHgsIGlkeCArIGtpbWFyaWppLmxlbmd0aCkpO1xuICAgIGNvbnN0IHBvc3QgPSBlc2NhcGVIdG1sKGdvcm8uc2xpY2UoaWR4ICsga2ltYXJpamkubGVuZ3RoKSk7XG4gICAgcmV0dXJuIGAke3ByZX08c3BhbiBjbGFzcz1cImtpbWFyaWppXCI+JHttaWR9PC9zcGFuPiR7cG9zdH1gO1xuICB9XG4gIHJldHVybiBlc2NhcGVIdG1sKGdvcm8pO1xufVxuXG5mdW5jdGlvbiBib290KCk6IHZvaWQge1xuICBjb25zdCBhdWRpbyA9IG5ldyBLYXJ1dGFBdWRpbygpO1xuICBjb25zdCBzcGVlY2ggPSBuZXcgS2FydXRhU3BlZWNoKCk7XG4gIGNvbnN0IHNjZW5lID0gbmV3IEthcnV0YVNjZW5lKCk7XG5cbiAgbGV0IHNlbGVjdGVkRGlmZmljdWx0eTogRGlmZmljdWx0eSA9ICdub3JtYWwnO1xuXG4gIC8vIERPTSBlbGVtZW50c1xuICBjb25zdCB0aXRsZU92ZXJsYXkgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndGl0bGUtb3ZlcmxheScpITtcbiAgY29uc3QgaHVkT3ZlcmxheSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdodWQtb3ZlcmxheScpITtcbiAgY29uc3QgeW9taWZ1ZGFXcmFwID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3lvbWlmdWRhLXdyYXAnKSE7XG4gIGNvbnN0IHlvbWlmdWRhR29ybyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd5b21pZnVkYS1nb3JvJykhO1xuICBjb25zdCB5b21pZnVkYUdvcm9UZXh0ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3lvbWlmdWRhLWdvcm8tdGV4dCcpITtcbiAgY29uc3QgeW9taWZ1ZGFHb3JvS2FuYSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd5b21pZnVkYS1nb3JvLWthbmEnKSE7XG4gIGNvbnN0IHlvbWlmdWRhQmFubmVyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3lvbWlmdWRhLWJhbm5lcicpITtcbiAgY29uc3QgeW9taWZ1ZGFBcnQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgneW9taWZ1ZGEtYXJ0JykhO1xuICBjb25zdCB5b21pZnVkYVRhZyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd5b21pZnVkYS10YWcnKSE7XG4gIGNvbnN0IHlvbWlmdWRhVGV4dEtpbWFyaWppID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3lvbWlmdWRhLXRleHQta2ltYXJpamknKSE7XG4gIGNvbnN0IHlvbWlmdWRhVGV4dFJlc3QgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgneW9taWZ1ZGEtdGV4dC1yZXN0JykhO1xuICBjb25zdCB5b21pZnVkYVN1YiA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd5b21pZnVkYS1zdWInKSE7XG4gIGNvbnN0IHJlc3VsdE92ZXJsYXkgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVzdWx0LW92ZXJsYXknKSE7XG5cbiAgY29uc3QgaHVkUmVtYWluaW5nID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2h1ZC1yZW1haW5pbmcnKSE7XG4gIGNvbnN0IGh1ZERpZmZCYWRnZSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdodWQtZGlmZi1iYWRnZScpITtcbiAgY29uc3QgZGlmZkRlc2MgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGlmZi1kZXNjJykhO1xuICBjb25zdCBkaWZmQnV0dG9ucyA9IEFycmF5LmZyb20oZG9jdW1lbnQucXVlcnlTZWxlY3RvckFsbDxIVE1MQnV0dG9uRWxlbWVudD4oJy5kaWZmLWJ0bicpKTtcbiAgY29uc3Qgc3RhcnRCdG4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc3RhcnQtYnRuJykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIGNvbnN0IGJ0bk9wZW5TdHVkeSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdidG4tb3Blbi1zdHVkeScpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICBjb25zdCBjb250cm9sSGludCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdjb250cm9sLWhpbnQnKSE7XG5cbiAgY29uc3QgYnRuVm9pY2UgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXZvaWNlJykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIGNvbnN0IGJ0bk11dGUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLW11dGUnKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcbiAgY29uc3QgYnRuQmFja1RpdGxlID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1iYWNrLXRpdGxlJykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG5cbiAgY29uc3QgcmVzdWx0SGVhZGluZyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdyZXN1bHQtaGVhZGluZycpITtcbiAgY29uc3QgcmVzdWx0TXNnID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3Jlc3VsdC1tc2cnKSE7XG4gIGNvbnN0IHJhbmtpbmdMaXN0ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3JhbmtpbmctbGlzdCcpITtcbiAgY29uc3QgYnRuUmVzdWx0VGl0bGUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLXJlc3VsdC10aXRsZScpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICBjb25zdCBidG5SZXN1bHRSZW1hdGNoID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1yZXN1bHQtcmVtYXRjaCcpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICBjb25zdCBidG5SZXN1bHRTdHVkeSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdidG4tcmVzdWx0LXN0dWR5JykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG5cbiAgLy8gU3R1ZHkgTW9kZSBET00gZWxlbWVudHNcbiAgY29uc3Qgc3R1ZHlPdmVybGF5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3N0dWR5LW92ZXJsYXknKSE7XG4gIGNvbnN0IHN0dWR5TGlzdCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzdHVkeS1saXN0JykhO1xuICBjb25zdCBzdHVkeVNlYXJjaCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzdHVkeS1zZWFyY2gnKSBhcyBIVE1MSW5wdXRFbGVtZW50O1xuICBjb25zdCBzdHVkeUNvdW50QmFkZ2UgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc3R1ZHktY291bnQtYmFkZ2UnKSE7XG4gIGNvbnN0IGJ0bkNsb3NlU3R1ZHkgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnYnRuLWNsb3NlLXN0dWR5JykgYXMgSFRNTEJ1dHRvbkVsZW1lbnQ7XG4gIGNvbnN0IHN0dWR5RmlsdGVyQnRucyA9IEFycmF5LmZyb20oZG9jdW1lbnQucXVlcnlTZWxlY3RvckFsbDxIVE1MQnV0dG9uRWxlbWVudD4oJy5zdHVkeS1maWx0ZXItYnRuJykpO1xuXG4gIGxldCBhY3RpdmVTdHVkeUZpbHRlcjogU3R1ZHlGaWx0ZXIgPSAnYWxsJztcbiAgbGV0IHBsYXlpbmdTdHVkeVBvZW1JZDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG4gIGxldCBzdHVkeVJlbmRlcmVkS2V5ID0gJyc7XG4gIGxldCBzdHVkeVNlYXJjaFRpbWVyOiBudW1iZXIgfCBudWxsID0gbnVsbDtcbiAgbGV0IHBoYXNlckdhbWVSZWY6IFBoYXNlci5HYW1lIHwgbnVsbCA9IG51bGw7XG5cbiAgLy8gRGV2aWNlLWF3YXJlIHRvdWNoL21vdXNlIHByb21wdFxuICBpZiAod2luZG93Lm1hdGNoTWVkaWE/LignKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzKSB7XG4gICAgY29udHJvbEhpbnQudGV4dENvbnRlbnQgPSAnXHU2NzJEXHUzMDkyXHUzMEJGXHUzMEMzXHUzMEQ3XHUzMDU3XHUzMDY2XHU3RDIwXHU2NUU5XHUzMDRGXHU3MzcyXHU1Rjk3IFx1RkYwRiBcdTMwNEFcdTYyNEJcdTMwNjRcdTMwNERcdTMwNkJcdTZDRThcdTYxMEZcdUZGMDEnO1xuICB9XG5cbiAgY29uc3Qgc3luY0F1ZGlvQnV0dG9ucyA9ICgpID0+IHtcbiAgICBjb25zdCBtdXRlZCA9IGF1ZGlvLmlzTXV0ZWQoKTtcbiAgICBidG5NdXRlLmlubmVySFRNTCA9IG11dGVkXG4gICAgICA/ICdcdUQ4M0RcdUREMDc8c3BhbiBjbGFzcz1cImJ0bi10ZXh0XCI+IFx1NkQ4OFx1OTdGMzwvc3Bhbj4nXG4gICAgICA6ICdcdUQ4M0RcdUREMEE8c3BhbiBjbGFzcz1cImJ0bi10ZXh0XCI+IFx1OTdGM09OPC9zcGFuPic7XG4gICAgY29uc3Qgdm9pY2VPbiA9IHNwZWVjaC5pc0VuYWJsZWQoKTtcbiAgICBidG5Wb2ljZS5pbm5lckhUTUwgPSB2b2ljZU9uXG4gICAgICA/ICdcdUQ4M0RcdURERTNcdUZFMEY8c3BhbiBjbGFzcz1cImJ0bi10ZXh0XCI+IFx1OTdGM1x1NThGME9OPC9zcGFuPidcbiAgICAgIDogJ1x1RDgzRVx1REQyQjxzcGFuIGNsYXNzPVwiYnRuLXRleHRcIj4gXHU5N0YzXHU1OEYwT0ZGPC9zcGFuPic7XG4gIH07XG4gIHN5bmNBdWRpb0J1dHRvbnMoKTtcblxuICAvLyA9PT09PT09PT09PT09PT09PSBTVFVEWSBNT0RFIChcdThBQURcdTMwN0ZcdTY3MkRcdTRFMDBcdTg5QTcpID09PT09PT09PT09PT09PT09XG4gIGNvbnN0IHN5bmNTdHVkeVBsYXlpbmdWaXN1YWxzID0gKCkgPT4ge1xuICAgIGNvbnN0IGNhcmRzID0gc3R1ZHlMaXN0LnF1ZXJ5U2VsZWN0b3JBbGw8SFRNTEVsZW1lbnQ+KCcueW9taWZ1ZGEtY2FyZCcpO1xuICAgIGZvciAoY29uc3QgY2FyZCBvZiBjYXJkcykge1xuICAgICAgY29uc3QgaWQgPSBOdW1iZXIoY2FyZC5kYXRhc2V0LnBvZW1JZCk7XG4gICAgICBjb25zdCBpc1BsYXlpbmcgPSBwbGF5aW5nU3R1ZHlQb2VtSWQgPT09IGlkO1xuICAgICAgY2FyZC5jbGFzc0xpc3QudG9nZ2xlKCdpcy1wbGF5aW5nJywgaXNQbGF5aW5nKTtcbiAgICAgIGNvbnN0IGJ0biA9IGNhcmQucXVlcnlTZWxlY3RvcjxIVE1MQnV0dG9uRWxlbWVudD4oJy55Yy1wbGF5LWJ0bicpO1xuICAgICAgaWYgKGJ0bikge1xuICAgICAgICBidG4uY2xhc3NMaXN0LnRvZ2dsZSgncGxheWluZycsIGlzUGxheWluZyk7XG4gICAgICAgIGJ0bi50ZXh0Q29udGVudCA9IGlzUGxheWluZyA/ICdcdTIzRjkgXHU4QUFEXHUzMDdGXHU0RTBBXHUzMDUyXHU1MDVDXHU2QjYyJyA6ICdcdUQ4M0RcdUREMEEgXHU4QUFEXHUzMDdGXHU0RTBBXHUzMDUyXHUzMDkyXHU4MDVFXHUzMDRGJztcbiAgICAgIH1cbiAgICB9XG4gIH07XG5cbiAgY29uc3QgcmVuZGVyU3R1ZHlMaXN0ID0gKGZvcmNlID0gZmFsc2UpID0+IHtcbiAgICBjb25zdCBxID0gc3R1ZHlTZWFyY2gudmFsdWUudHJpbSgpLnRvTG93ZXJDYXNlKCk7XG4gICAgY29uc3QgcmVuZGVyS2V5ID0gYCR7YWN0aXZlU3R1ZHlGaWx0ZXJ9fCR7cX1gO1xuICAgIGlmICghZm9yY2UgJiYgcmVuZGVyS2V5ID09PSBzdHVkeVJlbmRlcmVkS2V5KSByZXR1cm47XG4gICAgc3R1ZHlSZW5kZXJlZEtleSA9IHJlbmRlcktleTtcblxuICAgIGNvbnN0IGZpbHRlcmVkID0gSFlBS1VOSU5fSVNTSFUuZmlsdGVyKChwb2VtKSA9PiB7XG4gICAgICBpZiAoYWN0aXZlU3R1ZHlGaWx0ZXIgPT09ICcxJyAmJiBwb2VtLmtpbWFyaWppLmxlbmd0aCAhPT0gMSkgcmV0dXJuIGZhbHNlO1xuICAgICAgaWYgKGFjdGl2ZVN0dWR5RmlsdGVyID09PSAnMicgJiYgcG9lbS5raW1hcmlqaS5sZW5ndGggIT09IDIpIHJldHVybiBmYWxzZTtcbiAgICAgIGlmIChhY3RpdmVTdHVkeUZpbHRlciA9PT0gJzMnICYmIHBvZW0ua2ltYXJpamkubGVuZ3RoICE9PSAzKSByZXR1cm4gZmFsc2U7XG4gICAgICBpZiAoYWN0aXZlU3R1ZHlGaWx0ZXIgPT09ICc0cGx1cycgJiYgcG9lbS5raW1hcmlqaS5sZW5ndGggPCA0KSByZXR1cm4gZmFsc2U7XG5cbiAgICAgIGlmICghcSkgcmV0dXJuIHRydWU7XG4gICAgICBjb25zdCBoYXlzdGFjayA9XG4gICAgICAgIGAke3BvZW0uaWR9ICR7cG9lbS5wb2V0fSAke3BvZW0ua2FtaX0gJHtwb2VtLmthbWlSZWFkaW5nfSAke3BvZW0uc2hpbW99ICR7cG9lbS5zaGltb1JlYWRpbmd9ICR7cG9lbS5raW1hcmlqaX0gJHtwb2VtLmdvcm99ICR7cG9lbS5nb3JvUmVhZGluZ31gLnRvTG93ZXJDYXNlKCk7XG4gICAgICByZXR1cm4gaGF5c3RhY2suaW5jbHVkZXMocSk7XG4gICAgfSk7XG5cbiAgICBzdHVkeUNvdW50QmFkZ2UudGV4dENvbnRlbnQgPVxuICAgICAgZmlsdGVyZWQubGVuZ3RoID09PSBIWUFLVU5JTl9JU1NIVS5sZW5ndGhcbiAgICAgICAgPyBgXHU1MTY4JHtIWUFLVU5JTl9JU1NIVS5sZW5ndGh9XHU5OTk2YFxuICAgICAgICA6IGAke2ZpbHRlcmVkLmxlbmd0aH0gLyAke0hZQUtVTklOX0lTU0hVLmxlbmd0aH1cdTk5OTZgO1xuXG4gICAgaWYgKGZpbHRlcmVkLmxlbmd0aCA9PT0gMCkge1xuICAgICAgc3R1ZHlMaXN0LmlubmVySFRNTCA9ICc8ZGl2IGNsYXNzPVwic3R1ZHktZW1wdHlcIj5cdThBNzJcdTVGNTNcdTMwNTlcdTMwOEJcdTZCNENcdTMwNENcdTg5OEJcdTMwNjRcdTMwNEJcdTMwOEFcdTMwN0VcdTMwNUJcdTMwOTNcdTMwNjdcdTMwNTdcdTMwNUY8L2Rpdj4nO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGZyYWcgPSBkb2N1bWVudC5jcmVhdGVEb2N1bWVudEZyYWdtZW50KCk7XG4gICAgZm9yIChjb25zdCBwb2VtIG9mIGZpbHRlcmVkKSB7XG4gICAgICBjb25zdCBjYXJkID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnYXJ0aWNsZScpO1xuICAgICAgY2FyZC5jbGFzc05hbWUgPSBgeW9taWZ1ZGEtY2FyZCR7cGxheWluZ1N0dWR5UG9lbUlkID09PSBwb2VtLmlkID8gJyBpcy1wbGF5aW5nJyA6ICcnfWA7XG4gICAgICBjYXJkLmRhdGFzZXQucG9lbUlkID0gU3RyaW5nKHBvZW0uaWQpO1xuXG4gICAgICBjb25zdCBpc1BsYXlpbmcgPSBwbGF5aW5nU3R1ZHlQb2VtSWQgPT09IHBvZW0uaWQ7XG4gICAgICBjb25zdCBiZ1BvcyA9IGdldFBvZXRBcnRCZ1Bvcyhwb2VtLmFydEluZGV4KTtcblxuICAgICAgY2FyZC5pbm5lckhUTUwgPSBgXG4gICAgICAgIDxkaXYgY2xhc3M9XCJ5Yy10b3BcIj5cbiAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtbWV0YVwiPlxuICAgICAgICAgICAgPHNwYW4gY2xhc3M9XCJ5Yy1udW1cIj5cdTdCMkMke3BvZW0uaWR9XHU3NTZBPC9zcGFuPlxuICAgICAgICAgICAgPHNwYW4+JHtlc2NhcGVIdG1sKHBvZW0ucG9ldCl9PC9zcGFuPlxuICAgICAgICAgIDwvZGl2PlxuICAgICAgICAgIDxzcGFuIGNsYXNzPVwieWMta2ltYXJpamktcGlsbFwiPlx1NkM3QVx1MzA3RVx1MzA4QVx1NUI1N1x1RkYxQSR7ZXNjYXBlSHRtbChwb2VtLmtpbWFyaWppKX1cdUZGMDgke3BvZW0ua2ltYXJpamkubGVuZ3RofVx1NUI1N1x1RkYwOTwvc3Bhbj5cbiAgICAgICAgPC9kaXY+XG4gICAgICAgIDxkaXYgY2xhc3M9XCJ5Yy1ib2R5XCI+XG4gICAgICAgICAgPGRpdiBjbGFzcz1cInljLWFydFwiIHN0eWxlPVwiYmFja2dyb3VuZC1wb3NpdGlvbjogJHtiZ1Bvc31cIiBhcmlhLWhpZGRlbj1cInRydWVcIj48L2Rpdj5cbiAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtcG9lbXNcIj5cbiAgICAgICAgICAgIDxkaXY+XG4gICAgICAgICAgICAgIDxzcGFuIGNsYXNzPVwieWMtYmxvY2stbGFiZWxcIj5cdTRFMEFcdTMwNkVcdTUzRTU8L3NwYW4+XG4gICAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJ5Yy1rYW1pXCI+JHtlc2NhcGVIdG1sKHBvZW0ua2FtaSl9PC9kaXY+XG4gICAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJ5Yy1rYW1pLWthbmFcIj4ke2Zvcm1hdEthbWlSZWFkaW5nV2l0aEtpbWFyaWppKHBvZW0pfTwvZGl2PlxuICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtc2hpbW8tcm93XCI+XG4gICAgICAgICAgICAgIDxkaXY+XG4gICAgICAgICAgICAgICAgPHNwYW4gY2xhc3M9XCJ5Yy1ibG9jay1sYWJlbFwiPlx1NEUwQlx1MzA2RVx1NTNFNVx1RkYwOFx1NTNENlx1MzA4QVx1NjcyRFx1RkYwOTwvc3Bhbj5cbiAgICAgICAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtc2hpbW8tdGV4dFwiPiR7ZXNjYXBlSHRtbChwb2VtLnNoaW1vKX08L2Rpdj5cbiAgICAgICAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtc2hpbW8ta2FuYVwiPiR7ZXNjYXBlSHRtbChwb2VtLnNoaW1vTGluZXMuam9pbignIFx1RkYwRiAnKSl9PC9kaXY+XG4gICAgICAgICAgICAgIDwvZGl2PlxuICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgPC9kaXY+XG4gICAgICAgIDwvZGl2PlxuICAgICAgICA8ZGl2IGNsYXNzPVwieWMtZm9vdGVyXCI+XG4gICAgICAgICAgPGRpdiBjbGFzcz1cInljLWdvcm9cIj5cbiAgICAgICAgICAgIDxzcGFuIGNsYXNzPVwieWMtZ29yby1sYWJlbFwiPlx1OEE5RVx1NTQ0Mjwvc3Bhbj5cbiAgICAgICAgICAgIDxkaXYgY2xhc3M9XCJ5Yy1nb3JvLWJvZHlcIj5cbiAgICAgICAgICAgICAgPGRpdiBjbGFzcz1cInljLWdvcm8tdGV4dFwiPiR7Zm9ybWF0R29yb1dpdGhLaW1hcmlqaShwb2VtLmdvcm8sIHBvZW0ua2ltYXJpamkpfTwvZGl2PlxuICAgICAgICAgICAgICA8ZGl2IGNsYXNzPVwieWMtZ29yby1rYW5hXCI+JHtlc2NhcGVIdG1sKHBvZW0uZ29yb1JlYWRpbmcpfTwvZGl2PlxuICAgICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgPC9kaXY+XG4gICAgICAgICAgPGJ1dHRvbiB0eXBlPVwiYnV0dG9uXCIgY2xhc3M9XCJ5Yy1wbGF5LWJ0biR7aXNQbGF5aW5nID8gJyBwbGF5aW5nJyA6ICcnfVwiIGRhdGEtcGxheS1pZD1cIiR7cG9lbS5pZH1cIj5cbiAgICAgICAgICAgICR7aXNQbGF5aW5nID8gJ1x1MjNGOSBcdThBQURcdTMwN0ZcdTRFMEFcdTMwNTJcdTUwNUNcdTZCNjInIDogJ1x1RDgzRFx1REQwQSBcdThBQURcdTMwN0ZcdTRFMEFcdTMwNTJcdTMwOTJcdTgwNUVcdTMwNEYnfVxuICAgICAgICAgIDwvYnV0dG9uPlxuICAgICAgICA8L2Rpdj5cbiAgICAgIGA7XG4gICAgICBmcmFnLmFwcGVuZENoaWxkKGNhcmQpO1xuICAgIH1cblxuICAgIHN0dWR5TGlzdC5pbm5lckhUTUwgPSAnJztcbiAgICBzdHVkeUxpc3QuYXBwZW5kQ2hpbGQoZnJhZyk7XG4gIH07XG5cbiAgc3R1ZHlMaXN0LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKGV2KSA9PiB7XG4gICAgY29uc3QgYnRuID0gKGV2LnRhcmdldCBhcyBIVE1MRWxlbWVudCk/LmNsb3Nlc3Q8SFRNTEJ1dHRvbkVsZW1lbnQ+KCcueWMtcGxheS1idG4nKTtcbiAgICBpZiAoIWJ0bikgcmV0dXJuO1xuICAgIGNvbnN0IHBvZW1JZCA9IE51bWJlcihidG4uZGF0YXNldC5wbGF5SWQpO1xuICAgIGNvbnN0IHBvZW0gPSBIWUFLVU5JTl9JU1NIVS5maW5kKChwKSA9PiBwLmlkID09PSBwb2VtSWQpO1xuICAgIGlmICghcG9lbSkgcmV0dXJuO1xuXG4gICAgdm9pZCBhdWRpby51bmxvY2tBbmRMb2FkKCk7XG4gICAgc3BlZWNoLnVubG9jaygpO1xuICAgIGF1ZGlvLnBsYXlDbGljaygpO1xuXG4gICAgaWYgKHBsYXlpbmdTdHVkeVBvZW1JZCA9PT0gcG9lbS5pZCkge1xuICAgICAgcGxheWluZ1N0dWR5UG9lbUlkID0gbnVsbDtcbiAgICAgIHNwZWVjaC5jYW5jZWwoKTtcbiAgICAgIHN5bmNTdHVkeVBsYXlpbmdWaXN1YWxzKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gRW5zdXJlIHZvaWNlIGlzIGVuYWJsZWQgd2hlbiB1c2VyIGV4cGxpY2l0bHkgdGFwcyBcIlx1OEFBRFx1MzA3Rlx1NEUwQVx1MzA1Mlx1MzA5Mlx1ODA1RVx1MzA0RlwiXG4gICAgaWYgKCFzcGVlY2guaXNFbmFibGVkKCkpIHtcbiAgICAgIHNwZWVjaC5zZXRFbmFibGVkKHRydWUpO1xuICAgICAgc3luY0F1ZGlvQnV0dG9ucygpO1xuICAgIH1cblxuICAgIHBsYXlpbmdTdHVkeVBvZW1JZCA9IHBvZW0uaWQ7XG4gICAgc3luY1N0dWR5UGxheWluZ1Zpc3VhbHMoKTtcbiAgICBzcGVlY2gucmVhZFBvZW0ocG9lbS5rYW1pUmVhZGluZywgcG9lbS5zaGltb1JlYWRpbmcsIHtcbiAgICAgIHRhZzogYHN0dWR5XyR7cG9lbS5pZH1gLFxuICAgICAgb25GaW5pc2g6ICgpID0+IHtcbiAgICAgICAgaWYgKHBsYXlpbmdTdHVkeVBvZW1JZCA9PT0gcG9lbS5pZCkge1xuICAgICAgICAgIHBsYXlpbmdTdHVkeVBvZW1JZCA9IG51bGw7XG4gICAgICAgICAgc3luY1N0dWR5UGxheWluZ1Zpc3VhbHMoKTtcbiAgICAgICAgfVxuICAgICAgfSxcbiAgICB9KTtcbiAgfSk7XG5cbiAgY29uc3Qgb3BlblN0dWR5ID0gKCkgPT4ge1xuICAgIHZvaWQgYXVkaW8udW5sb2NrQW5kTG9hZCgpO1xuICAgIHNwZWVjaC51bmxvY2soKTtcbiAgICBhdWRpby5wbGF5Q2xpY2soKTtcbiAgICBzdHVkeU92ZXJsYXkuY2xhc3NMaXN0LnJlbW92ZSgnaGlkZGVuJyk7XG4gICAgLy8gU2xlZXAgV2ViR0wgY2FudmFzIGxvb3Agd2hpbGUgZnVsbC1zY3JlZW4gc3R1ZHkgbW9kYWwgaXMgb3BlbiAoMCUgYmFja2dyb3VuZCBHUFUgbG9hZClcbiAgICBwaGFzZXJHYW1lUmVmPy5sb29wLnNsZWVwKCk7XG4gICAgcmVuZGVyU3R1ZHlMaXN0KCk7XG4gIH07XG5cbiAgY29uc3QgY2xvc2VTdHVkeSA9ICgpID0+IHtcbiAgICBpZiAoc3R1ZHlPdmVybGF5LmNsYXNzTGlzdC5jb250YWlucygnaGlkZGVuJykpIHJldHVybjtcbiAgICBhdWRpby5wbGF5Q2xpY2soKTtcbiAgICBpZiAocGxheWluZ1N0dWR5UG9lbUlkICE9PSBudWxsKSB7XG4gICAgICBwbGF5aW5nU3R1ZHlQb2VtSWQgPSBudWxsO1xuICAgICAgc3BlZWNoLmNhbmNlbCgpO1xuICAgIH1cbiAgICBzdHVkeU92ZXJsYXkuY2xhc3NMaXN0LmFkZCgnaGlkZGVuJyk7XG4gICAgaWYgKCFkb2N1bWVudC5oaWRkZW4pIHtcbiAgICAgIHBoYXNlckdhbWVSZWY/Lmxvb3Aud2FrZSgpO1xuICAgIH1cbiAgfTtcblxuICBidG5PcGVuU3R1ZHkuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBvcGVuU3R1ZHkpO1xuICBidG5SZXN1bHRTdHVkeS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIG9wZW5TdHVkeSk7XG4gIGJ0bkNsb3NlU3R1ZHkuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBjbG9zZVN0dWR5KTtcbiAgc3R1ZHlPdmVybGF5LmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKGV2KSA9PiB7XG4gICAgaWYgKGV2LnRhcmdldCA9PT0gc3R1ZHlPdmVybGF5KSB7XG4gICAgICBjbG9zZVN0dWR5KCk7XG4gICAgfVxuICB9KTtcbiAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCAoZXYpID0+IHtcbiAgICBpZiAoZXYua2V5ID09PSAnRXNjYXBlJyAmJiAhc3R1ZHlPdmVybGF5LmNsYXNzTGlzdC5jb250YWlucygnaGlkZGVuJykpIHtcbiAgICAgIGNsb3NlU3R1ZHkoKTtcbiAgICB9XG4gIH0pO1xuXG4gIHN0dWR5U2VhcmNoLmFkZEV2ZW50TGlzdGVuZXIoJ2lucHV0JywgKCkgPT4ge1xuICAgIGlmIChzdHVkeVNlYXJjaFRpbWVyICE9PSBudWxsKSB7XG4gICAgICB3aW5kb3cuY2xlYXJUaW1lb3V0KHN0dWR5U2VhcmNoVGltZXIpO1xuICAgIH1cbiAgICBzdHVkeVNlYXJjaFRpbWVyID0gd2luZG93LnNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgc3R1ZHlTZWFyY2hUaW1lciA9IG51bGw7XG4gICAgICByZW5kZXJTdHVkeUxpc3QoKTtcbiAgICB9LCA4MCk7XG4gIH0pO1xuXG4gIGZvciAoY29uc3QgZkJ0biBvZiBzdHVkeUZpbHRlckJ0bnMpIHtcbiAgICBmQnRuLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgYXVkaW8ucGxheUNsaWNrKCk7XG4gICAgICBjb25zdCBmID0gKGZCdG4uZGF0YXNldC5maWx0ZXIgYXMgU3R1ZHlGaWx0ZXIpIHx8ICdhbGwnO1xuICAgICAgYWN0aXZlU3R1ZHlGaWx0ZXIgPSBmO1xuICAgICAgZm9yIChjb25zdCBiIG9mIHN0dWR5RmlsdGVyQnRucykge1xuICAgICAgICBiLmNsYXNzTGlzdC50b2dnbGUoJ2FjdGl2ZScsIGIgPT09IGZCdG4pO1xuICAgICAgfVxuICAgICAgcmVuZGVyU3R1ZHlMaXN0KCk7XG4gICAgfSk7XG4gIH1cblxuICAvLyBEaWZmaWN1bHR5IHNlbGVjdG9yXG4gIGZvciAoY29uc3QgYnRuIG9mIGRpZmZCdXR0b25zKSB7XG4gICAgYnRuLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgICAgdm9pZCBhdWRpby51bmxvY2tBbmRMb2FkKCk7XG4gICAgICBzcGVlY2gudW5sb2NrKCk7XG4gICAgICBhdWRpby5wbGF5Q2xpY2soKTtcbiAgICAgIGNvbnN0IGRpZmYgPSBidG4uZGF0YXNldC5kaWZmIGFzIERpZmZpY3VsdHk7XG4gICAgICBpZiAoZGlmZiAmJiBESUZGX0lORk9bZGlmZl0pIHtcbiAgICAgICAgc2VsZWN0ZWREaWZmaWN1bHR5ID0gZGlmZjtcbiAgICAgICAgZm9yIChjb25zdCBiIG9mIGRpZmZCdXR0b25zKSB7XG4gICAgICAgICAgYi5jbGFzc0xpc3QudG9nZ2xlKCdhY3RpdmUnLCBiID09PSBidG4pO1xuICAgICAgICB9XG4gICAgICAgIGRpZmZEZXNjLnRleHRDb250ZW50ID0gRElGRl9JTkZPW2RpZmZdLmRlc2M7XG4gICAgICB9XG4gICAgfSk7XG4gIH1cblxuICAvLyBHYXRlIHN0YXJ0IGJ1dHRvbiB1bnRpbCBQaGFzZXIgc2NlbmUgaXMgcmVhZHlcbiAgbGV0IHNjZW5lUmVhZHkgPSBmYWxzZTtcbiAgc3RhcnRCdG4uZGlzYWJsZWQgPSB0cnVlO1xuXG4gIGNvbnN0IHN0YXJ0Q3VycmVudE1hdGNoID0gKCkgPT4ge1xuICAgIGlmICghc2NlbmVSZWFkeSkgcmV0dXJuO1xuICAgIGNsb3NlU3R1ZHkoKTtcbiAgICB2b2lkIGF1ZGlvLnVubG9ja0FuZExvYWQoKTtcbiAgICBzcGVlY2gudW5sb2NrKCk7XG4gICAgc2NlbmUuc3RhcnRNYXRjaChzZWxlY3RlZERpZmZpY3VsdHkpO1xuICB9O1xuXG4gIHN0YXJ0QnRuLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgc3RhcnRDdXJyZW50TWF0Y2gpO1xuICBidG5SZXN1bHRSZW1hdGNoLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgc3RhcnRDdXJyZW50TWF0Y2gpO1xuXG4gIGJ0bkJhY2tUaXRsZS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IHtcbiAgICBhdWRpby5wbGF5Q2xpY2soKTtcbiAgICBzY2VuZS5yZXR1cm5Ub1RpdGxlKCk7XG4gIH0pO1xuXG4gIGJ0blJlc3VsdFRpdGxlLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4ge1xuICAgIGF1ZGlvLnBsYXlDbGljaygpO1xuICAgIHNjZW5lLnJldHVyblRvVGl0bGUoKTtcbiAgfSk7XG5cbiAgYnRuTXV0ZS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IHtcbiAgICB2b2lkIGF1ZGlvLnVubG9ja0FuZExvYWQoKTtcbiAgICBhdWRpby50b2dnbGVNdXRlKCk7XG4gICAgc3luY0F1ZGlvQnV0dG9ucygpO1xuICB9KTtcblxuICBidG5Wb2ljZS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IHtcbiAgICBzcGVlY2gudG9nZ2xlKCk7XG4gICAgYXVkaW8ucGxheUNsaWNrKCk7XG4gICAgc3luY0F1ZGlvQnV0dG9ucygpO1xuICB9KTtcblxuICAvLyBET00gc3RhdGUgY2FjaGVzIHRvIGVsaW1pbmF0ZSByZWR1bmRhbnQgcmVmbG93cy9yZXBhaW50cyBkdXJpbmcgNS40IGNoYXJzL3NlYyByZWFkaW5nXG4gIGxldCBsYXN0WW9taVRhZyA9ICcnO1xuICBsZXQgbGFzdFlvbWlLaW1hcmlqaSA9ICcnO1xuICBsZXQgbGFzdFlvbWlSZXN0ID0gJyc7XG4gIGxldCBsYXN0WW9taVN1YiA9ICcnO1xuICBsZXQgbGFzdFlvbWlDYXB0dXJlZCA9IGZhbHNlO1xuICBsZXQgbGFzdFlvbWlBcnRJbmRleDogbnVtYmVyIHwgbnVsbCB8IHVuZGVmaW5lZCA9IHVuZGVmaW5lZDtcbiAgbGV0IGxhc3RZb21pR29yb0tleSA9ICcnO1xuICBsZXQgbGFzdEh1ZFJlbWFpbmluZyA9IC0xO1xuICBsZXQgbGFzdEh1ZERpZmYgPSAnJztcblxuICAvLyBXaXJlIFVJIGhvb2tzIGludG8gUGhhc2VyIHNjZW5lXG4gIGxldCBwb2V0U2hlZXRQcmVmZXRjaGVkID0gZmFsc2U7XG4gIHNjZW5lLmNvbmZpZ3VyZShhdWRpbywgc3BlZWNoLCB7XG4gICAgb25TY3JlZW5DaGFuZ2Uoc2NyZWVuOiBTY3JlZW5Nb2RlKSB7XG4gICAgICBzY2VuZVJlYWR5ID0gdHJ1ZTtcbiAgICAgIHN0YXJ0QnRuLmRpc2FibGVkID0gZmFsc2U7XG4gICAgICBpZiAoIXBvZXRTaGVldFByZWZldGNoZWQpIHtcbiAgICAgICAgcG9ldFNoZWV0UHJlZmV0Y2hlZCA9IHRydWU7XG4gICAgICAgIGNvbnN0IHdhcm0gPSBuZXcgSW1hZ2UoKTtcbiAgICAgICAgd2FybS5kZWNvZGluZyA9ICdhc3luYyc7XG4gICAgICAgIHdhcm0uc3JjID0gJ2Fzc2V0cy9zcHJpdGVzL3lvbWlmdWRhX3BvZXRzXzEweDEwLnBuZyc7XG4gICAgICB9XG4gICAgICB0aXRsZU92ZXJsYXkuY2xhc3NMaXN0LnRvZ2dsZSgnaGlkZGVuJywgc2NyZWVuICE9PSAndGl0bGUnKTtcbiAgICAgIGh1ZE92ZXJsYXkuY2xhc3NMaXN0LnRvZ2dsZSgnaGlkZGVuJywgc2NyZWVuICE9PSAncGxheWluZycpO1xuICAgICAgeW9taWZ1ZGFXcmFwLmNsYXNzTGlzdC50b2dnbGUoJ2hpZGRlbicsIHNjcmVlbiAhPT0gJ3BsYXlpbmcnKTtcbiAgICAgIHJlc3VsdE92ZXJsYXkuY2xhc3NMaXN0LnRvZ2dsZSgnaGlkZGVuJywgc2NyZWVuICE9PSAnZ2FtZW92ZXInKTtcbiAgICB9LFxuICAgIG9uSHVkVXBkYXRlKHJlbWFpbmluZzogbnVtYmVyLCBfdG90YWw6IG51bWJlciwgZGlmZjogRGlmZmljdWx0eSkge1xuICAgICAgaWYgKHJlbWFpbmluZyAhPT0gbGFzdEh1ZFJlbWFpbmluZykge1xuICAgICAgICBsYXN0SHVkUmVtYWluaW5nID0gcmVtYWluaW5nO1xuICAgICAgICBodWRSZW1haW5pbmcudGV4dENvbnRlbnQgPSBTdHJpbmcocmVtYWluaW5nKTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGRpZmZMYWJlbCA9IERJRkZfSU5GT1tkaWZmXS5sYWJlbDtcbiAgICAgIGlmIChkaWZmTGFiZWwgIT09IGxhc3RIdWREaWZmKSB7XG4gICAgICAgIGxhc3RIdWREaWZmID0gZGlmZkxhYmVsO1xuICAgICAgICBodWREaWZmQmFkZ2UudGV4dENvbnRlbnQgPSBkaWZmTGFiZWw7XG4gICAgICB9XG4gICAgfSxcbiAgICBvbllvbWlmdWRhVXBkYXRlKFxuICAgICAgdGFnOiBzdHJpbmcsXG4gICAgICBraW1hcmlqaVRleHQ6IHN0cmluZyxcbiAgICAgIHJlc3RUZXh0OiBzdHJpbmcsXG4gICAgICBzdWI6IHN0cmluZyxcbiAgICAgIGNhcHR1cmVkOiBib29sZWFuLFxuICAgICAgYXJ0SW5kZXg/OiBudW1iZXIgfCBudWxsLFxuICAgICAgZ29ybz86IHsgdGV4dDogc3RyaW5nOyByZWFkaW5nPzogc3RyaW5nOyBraW1hcmlqaTogc3RyaW5nIH0gfCBudWxsLFxuICAgICkge1xuICAgICAgaWYgKHRhZyAhPT0gbGFzdFlvbWlUYWcpIHtcbiAgICAgICAgbGFzdFlvbWlUYWcgPSB0YWc7XG4gICAgICAgIHlvbWlmdWRhVGFnLnRleHRDb250ZW50ID0gdGFnO1xuICAgICAgfVxuICAgICAgaWYgKGtpbWFyaWppVGV4dCAhPT0gbGFzdFlvbWlLaW1hcmlqaSkge1xuICAgICAgICBsYXN0WW9taUtpbWFyaWppID0ga2ltYXJpamlUZXh0O1xuICAgICAgICB5b21pZnVkYVRleHRLaW1hcmlqaS50ZXh0Q29udGVudCA9IGtpbWFyaWppVGV4dDtcbiAgICAgIH1cbiAgICAgIGlmIChyZXN0VGV4dCAhPT0gbGFzdFlvbWlSZXN0KSB7XG4gICAgICAgIGxhc3RZb21pUmVzdCA9IHJlc3RUZXh0O1xuICAgICAgICB5b21pZnVkYVRleHRSZXN0LnRleHRDb250ZW50ID0gcmVzdFRleHQ7XG4gICAgICB9XG4gICAgICBpZiAoc3ViICE9PSBsYXN0WW9taVN1Yikge1xuICAgICAgICBsYXN0WW9taVN1YiA9IHN1YjtcbiAgICAgICAgeW9taWZ1ZGFTdWIudGV4dENvbnRlbnQgPSBzdWI7XG4gICAgICB9XG4gICAgICBpZiAoY2FwdHVyZWQgIT09IGxhc3RZb21pQ2FwdHVyZWQpIHtcbiAgICAgICAgbGFzdFlvbWlDYXB0dXJlZCA9IGNhcHR1cmVkO1xuICAgICAgICB5b21pZnVkYUJhbm5lci5jbGFzc0xpc3QudG9nZ2xlKCdjYXB0dXJlZCcsIGNhcHR1cmVkKTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IG5vcm1hbGl6ZWRBcnQgPSB0eXBlb2YgYXJ0SW5kZXggPT09ICdudW1iZXInID8gYXJ0SW5kZXggOiBudWxsO1xuICAgICAgaWYgKG5vcm1hbGl6ZWRBcnQgIT09IGxhc3RZb21pQXJ0SW5kZXgpIHtcbiAgICAgICAgbGFzdFlvbWlBcnRJbmRleCA9IG5vcm1hbGl6ZWRBcnQ7XG4gICAgICAgIGlmIChub3JtYWxpemVkQXJ0ICE9PSBudWxsKSB7XG4gICAgICAgICAgeW9taWZ1ZGFBcnQuc3R5bGUuYmFja2dyb3VuZFBvc2l0aW9uID0gZ2V0UG9ldEFydEJnUG9zKG5vcm1hbGl6ZWRBcnQpO1xuICAgICAgICAgIHlvbWlmdWRhQXJ0LmNsYXNzTGlzdC5yZW1vdmUoJ2hpZGRlbicpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIHlvbWlmdWRhQXJ0LmNsYXNzTGlzdC5hZGQoJ2hpZGRlbicpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBjb25zdCBnb3JvS2V5ID0gZ29ybyAmJiBnb3JvLnRleHQgPyBgJHtnb3JvLmtpbWFyaWppfXwke2dvcm8udGV4dH18JHtnb3JvLnJlYWRpbmcgPz8gJyd9YCA6ICcnO1xuICAgICAgaWYgKGdvcm9LZXkgIT09IGxhc3RZb21pR29yb0tleSkge1xuICAgICAgICBsYXN0WW9taUdvcm9LZXkgPSBnb3JvS2V5O1xuICAgICAgICBpZiAoZ29ybyAmJiBnb3JvLnRleHQpIHtcbiAgICAgICAgICB5b21pZnVkYUdvcm9UZXh0LmlubmVySFRNTCA9IGZvcm1hdEdvcm9XaXRoS2ltYXJpamkoZ29yby50ZXh0LCBnb3JvLmtpbWFyaWppKTtcbiAgICAgICAgICB5b21pZnVkYUdvcm9LYW5hLnRleHRDb250ZW50ID0gZ29yby5yZWFkaW5nID8/ICcnO1xuICAgICAgICAgIHlvbWlmdWRhR29yb0thbmEuY2xhc3NMaXN0LnRvZ2dsZSgnaGlkZGVuJywgIWdvcm8ucmVhZGluZyk7XG4gICAgICAgICAgeW9taWZ1ZGFHb3JvLmNsYXNzTGlzdC5yZW1vdmUoJ2hpZGRlbicpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIHlvbWlmdWRhR29yb1RleHQudGV4dENvbnRlbnQgPSAnJztcbiAgICAgICAgICB5b21pZnVkYUdvcm9LYW5hLnRleHRDb250ZW50ID0gJyc7XG4gICAgICAgICAgeW9taWZ1ZGFHb3JvS2FuYS5jbGFzc0xpc3QuYWRkKCdoaWRkZW4nKTtcbiAgICAgICAgICB5b21pZnVkYUdvcm8uY2xhc3NMaXN0LmFkZCgnaGlkZGVuJyk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9LFxuICAgIG9uTWF0Y2hFbmQocmFua2luZ3M6IFBhcnRpY2lwYW50U3RhdGVbXSwgZGlmZjogRGlmZmljdWx0eSkge1xuICAgICAgY29uc3QgcGxheWVyUmFuayA9IHJhbmtpbmdzLmZpbmRJbmRleCgocikgPT4gci5pZCA9PT0gJ3BsYXllcicpICsgMTtcbiAgICAgIGlmIChwbGF5ZXJSYW5rID09PSAxKSB7XG4gICAgICAgIHJlc3VsdEhlYWRpbmcudGV4dENvbnRlbnQgPSAnXHU3OTVEXHUzMEZCXHU1MTJBXHU1MkREXHVGRjAxJztcbiAgICAgICAgcmVzdWx0TXNnLnRleHRDb250ZW50ID0gYFx1MzA0QVx1MzA4MVx1MzA2N1x1MzA2OFx1MzA0Nlx1MzA1NFx1MzA1Nlx1MzA0NFx1MzA3RVx1MzA1OVx1RkYwMVx1NjVCMFx1NjYyNVx1MzA0Qlx1MzA4Qlx1MzA1Rlx1NTQwOFx1NjIyNlx1RkYwOCR7RElGRl9JTkZPW2RpZmZdLmxhYmVsfVx1RkYwOVx1MzA5Mlx1NTIzNlx1MzA1N1x1MzA3RVx1MzA1N1x1MzA1Rlx1RkYwMWA7XG4gICAgICB9IGVsc2UgaWYgKHBsYXllclJhbmsgPT09IDIpIHtcbiAgICAgICAgcmVzdWx0SGVhZGluZy50ZXh0Q29udGVudCA9ICdcdTYwRENcdTMwNTdcdTMwNEZcdTMwODJcdTdCMkMyXHU0RjREXHVGRjAxJztcbiAgICAgICAgcmVzdWx0TXNnLnRleHRDb250ZW50ID0gYFx1MzA0Mlx1MzA2OFx1NEUwMFx1NkI2OVx1MzA2RVx1NTk3RFx1NTJERFx1OENBMFx1RkYwMVx1RkYwOFx1OTZFM1x1NjYxM1x1NUVBNlx1RkYxQSR7RElGRl9JTkZPW2RpZmZdLmxhYmVsfVx1RkYwOWA7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICByZXN1bHRIZWFkaW5nLnRleHRDb250ZW50ID0gYFx1OEE2Nlx1NTQwOFx1N0Q0Mlx1NEU4Nlx1RkYwOFx1N0IyQyR7cGxheWVyUmFua31cdTRGNERcdUZGMDlgO1xuICAgICAgICByZXN1bHRNc2cudGV4dENvbnRlbnQgPSBgXHU5MDU0XHU0RUJBXHUzMDVGXHUzMDYxXHUzMDZGXHU2MjRCXHU1RjM3XHUzMDQ0XHVGRjAxXHUzMDgyXHUzMDQ2XHU0RTAwXHU1RUE2XHU2MzExXHU2MjI2XHUzMDU3XHUzMDY2XHUzMDdGXHUzMDg4XHUzMDQ2XHVGRjA4JHtESUZGX0lORk9bZGlmZl0ubGFiZWx9XHVGRjA5YDtcbiAgICAgIH1cblxuICAgICAgcmFua2luZ0xpc3QuaW5uZXJIVE1MID0gJyc7XG4gICAgICByYW5raW5ncy5mb3JFYWNoKChlbnRyeSwgaWR4KSA9PiB7XG4gICAgICAgIGNvbnN0IHJvdyA9IGRvY3VtZW50LmNyZWF0ZUVsZW1lbnQoJ2RpdicpO1xuICAgICAgICByb3cuY2xhc3NOYW1lID0gYHJhbmstcm93JHtlbnRyeS5pZCA9PT0gJ3BsYXllcicgPyAnIGlzLXBsYXllcicgOiAnJ31gO1xuICAgICAgICByb3cuaW5uZXJIVE1MID0gYFxuICAgICAgICAgIDxkaXYgY2xhc3M9XCJyYW5rLWxlZnRcIj5cbiAgICAgICAgICAgIDxzcGFuIGNsYXNzPVwicmFuay1tZWRhbFwiPiR7aWR4ICsgMX08L3NwYW4+XG4gICAgICAgICAgICA8c3Bhbj4ke2VudHJ5Lm5hbWV9PC9zcGFuPlxuICAgICAgICAgIDwvZGl2PlxuICAgICAgICAgIDxkaXY+XG4gICAgICAgICAgICA8c3BhbiBjbGFzcz1cInJhbmstc2NvcmVcIj4ke2VudHJ5LnNjb3JlfVx1Njc5QTwvc3Bhbj5cbiAgICAgICAgICAgIDxzcGFuIGNsYXNzPVwicmFuay1mb3Vsc1wiPlx1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RCAke2VudHJ5LmZvdWxzfTwvc3Bhbj5cbiAgICAgICAgICA8L2Rpdj5cbiAgICAgICAgYDtcbiAgICAgICAgcmFua2luZ0xpc3QuYXBwZW5kQ2hpbGQocm93KTtcbiAgICAgIH0pO1xuICAgIH0sXG4gIH0pO1xuXG4gIC8vIEJvb3QgUGhhc2VyIDQgd2l0aCBHUFUtYWNjZWxlcmF0ZWQgV2ViR0wsIGhpZ2gtcGVyZm9ybWFuY2UgcHJlZmVyZW5jZSwgbGFyZ2Ugc3ByaXRlIGJhdGNoaW5nLCBhbmQgNjBmcHMgY2FwXG4gIGNvbnN0IHBoYXNlckdhbWUgPSBuZXcgUGhhc2VyLkdhbWUoe1xuICAgIHR5cGU6IFBoYXNlci5BVVRPLFxuICAgIHBhcmVudDogJ2dhbWUtY29udGFpbmVyJyxcbiAgICB3aWR0aDogd2luZG93LmlubmVyV2lkdGgsXG4gICAgaGVpZ2h0OiB3aW5kb3cuaW5uZXJIZWlnaHQsXG4gICAgYmFja2dyb3VuZENvbG9yOiAnIzJiMjQxYycsXG4gICAgc2NhbGU6IHtcbiAgICAgIG1vZGU6IFBoYXNlci5TY2FsZS5SRVNJWkUsXG4gICAgICBhdXRvQ2VudGVyOiBQaGFzZXIuU2NhbGUuTk9fQ0VOVEVSLFxuICAgIH0sXG4gICAgZnBzOiB7XG4gICAgICB0YXJnZXQ6IDYwLFxuICAgICAgbGltaXQ6IDYwLFxuICAgIH0sXG4gICAgcmVuZGVyOiB7XG4gICAgICBhbnRpYWxpYXM6IGZhbHNlLFxuICAgICAgYW50aWFsaWFzR0w6IGZhbHNlLFxuICAgICAgcm91bmRQaXhlbHM6IHRydWUsXG4gICAgICB0cmFuc3BhcmVudDogZmFsc2UsXG4gICAgICBjbGVhckJlZm9yZVJlbmRlcjogZmFsc2UsXG4gICAgICBwb3dlclByZWZlcmVuY2U6ICdoaWdoLXBlcmZvcm1hbmNlJyxcbiAgICAgIG1pcG1hcEZpbHRlcjogJ0xJTkVBUl9NSVBNQVBfTElORUFSJyxcbiAgICAgIGJhdGNoU2l6ZTogNDA5NixcbiAgICB9LFxuICAgIHNjZW5lOiBbc2NlbmVdLFxuICB9KTtcbiAgcGhhc2VyR2FtZVJlZiA9IHBoYXNlckdhbWU7XG5cbiAgLy8gSGFuZGxlIFdlYkdMIGNvbnRleHQgbG9zcyBncmFjZWZ1bGx5XG4gIHBoYXNlckdhbWUuY2FudmFzPy5hZGRFdmVudExpc3RlbmVyKCd3ZWJnbGNvbnRleHRsb3N0JywgKGUpID0+IHtcbiAgICBlLnByZXZlbnREZWZhdWx0KCk7XG4gIH0pO1xuXG4gIC8vIFBhdXNlIHNpbXVsYXRpb24sIGNhbmNlbCBzdHJheSBzcGVlY2ggJiBzbGVlcCBHUFUgbG9vcCB3aGVuIHRhYiBpcyBiYWNrZ3JvdW5kZWRcbiAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcigndmlzaWJpbGl0eWNoYW5nZScsICgpID0+IHtcbiAgICBpZiAoZG9jdW1lbnQuaGlkZGVuKSB7XG4gICAgICBzcGVlY2guY2FuY2VsKCk7XG4gICAgICBzY2VuZS5zZXRQYXVzZWQodHJ1ZSk7XG4gICAgICBwaGFzZXJHYW1lLmxvb3Auc2xlZXAoKTtcbiAgICB9IGVsc2Uge1xuICAgICAgaWYgKHN0dWR5T3ZlcmxheS5jbGFzc0xpc3QuY29udGFpbnMoJ2hpZGRlbicpKSB7XG4gICAgICAgIHBoYXNlckdhbWUubG9vcC53YWtlKCk7XG4gICAgICB9XG4gICAgICBzY2VuZS5zZXRQYXVzZWQoZmFsc2UpO1xuICAgIH1cbiAgfSk7XG5cbiAgLy8gRXhwb3NlIHR5cGVkIHdpbmRvdy5nYW1lIGhhbmRsZSBmb3IgZGV0ZXJtaW5pc3RpYyB0ZXN0aW5nICYgZGVidWdnaW5nXG4gIHdpbmRvdy5nYW1lID0ge1xuICAgIGdldCBzdGF0ZSgpIHtcbiAgICAgIHJldHVybiBzY2VuZS5nZXRTdGF0ZSgpO1xuICAgIH0sXG4gICAgc2ltKHNlY29uZHM6IG51bWJlcikge1xuICAgICAgY29uc3Qgc3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLmNlaWwoc2Vjb25kcyAvIDAuMDUpKTtcbiAgICAgIGNvbnN0IGR0ID0gc2Vjb25kcyAvIHN0ZXBzO1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzdGVwczsgaSsrKSB7XG4gICAgICAgIHNjZW5lLnN0ZXBTaW11bGF0aW9uKGR0KTtcbiAgICAgIH1cbiAgICB9LFxuICAgIHBhdXNlKCkge1xuICAgICAgc2NlbmUuc2V0UGF1c2VkKHRydWUpO1xuICAgIH0sXG4gICAgcmVzdW1lKCkge1xuICAgICAgc2NlbmUuc2V0UGF1c2VkKGZhbHNlKTtcbiAgICB9LFxuICAgIHN0YXJ0TWF0Y2goZGlmZj86IERpZmZpY3VsdHkpIHtcbiAgICAgIGlmIChkaWZmKSBzZWxlY3RlZERpZmZpY3VsdHkgPSBkaWZmO1xuICAgICAgaWYgKHNjZW5lUmVhZHkpIHtcbiAgICAgICAgY2xvc2VTdHVkeSgpO1xuICAgICAgICBzY2VuZS5zdGFydE1hdGNoKHNlbGVjdGVkRGlmZmljdWx0eSk7XG4gICAgICB9XG4gICAgfSxcbiAgICByZXR1cm5Ub1RpdGxlKCkge1xuICAgICAgY2xvc2VTdHVkeSgpO1xuICAgICAgc2NlbmUucmV0dXJuVG9UaXRsZSgpO1xuICAgIH0sXG4gICAgb3BlblN0dWR5KCkge1xuICAgICAgb3BlblN0dWR5KCk7XG4gICAgfSxcbiAgICBjbG9zZVN0dWR5KCkge1xuICAgICAgY2xvc2VTdHVkeSgpO1xuICAgIH0sXG4gIH07XG59XG5cbmlmIChkb2N1bWVudC5yZWFkeVN0YXRlID09PSAnbG9hZGluZycpIHtcbiAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcignRE9NQ29udGVudExvYWRlZCcsIGJvb3QpO1xufSBlbHNlIHtcbiAgYm9vdCgpO1xufVxuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBQbGF0Zm9ybSBzdG9yYWdlLCBhdXRvLXNhdmUsIGFuZCB0b3VjaC1nYW1lcGFkIGhlbHBlcnMgZm9yXG4gKiBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBXcmFwcyBgd2luZG93LnBpbGxvd2ZvcnQ/LnN0b3JhZ2VgICh3aXRoIGEgc2FmZSBgbG9jYWxTdG9yYWdlYCBmYWxsYmFjayBmb3JcbiAqIGxvY2FsIHBsYXl0ZXN0cyBhbmQgc3RhbmRhbG9uZSBwcmV2aWV3cykgYW5kIGB3aW5kb3cucGlsbG93Zm9ydD8uZ2FtZXBhZGBcbiAqIHNvIGdhbWVzIGRvIG5vdCBuZWVkIHRvIHJlLWltcGxlbWVudCBwZXJzaXN0ZW5jZSBwbHVtYmluZyBvciByZWFkIFNESyBgLmQudHNgXG4gKiBmaWxlcyBvbiBldmVyeSBidWlsZC5cbiAqL1xuXG4vKiogQSB0b3VjaC1nYW1lcGFkIGJ1dHRvbiBzcGVjIG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgdHlwZSBHYW1lcGFkQnV0dG9uID0gdHJ1ZSB8IHN0cmluZyB8IHtsYWJlbDogc3RyaW5nOyBrZXk6IHN0cmluZ307XG5cbi8qKiBUb3VjaC1nYW1lcGFkIGNvbnRyb2wgbGF5b3V0IG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVwYWRDb250cm9scyB7XG4gIGRwYWQ/OiB0cnVlIHwgJ2Fycm93cycgfCAnd2FzZCc7XG4gIGE/OiBHYW1lcGFkQnV0dG9uO1xuICBiPzogR2FtZXBhZEJ1dHRvbjtcbiAgeD86IEdhbWVwYWRCdXR0b247XG4gIHk/OiBHYW1lcGFkQnV0dG9uO1xuICBsb29rPzogKGR4OiBudW1iZXIsIGR5OiBudW1iZXIpID0+IHZvaWQ7XG4gIHpvb20/OiB0cnVlO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcmVnaXN0ZXJBdXRvU2F2ZSgpLCBtYXRjaGluZyBgcGlsbG93Zm9ydC9zdG9yYWdlLmQudHNgLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdXRvU2F2ZU9wdGlvbnMge1xuICAvKiogUGVyaW9kaWMgc2F2ZSBpbnRlcnZhbCBpbiBtcyAoZGVmYXVsdCAxMDAwMCwgbWluIDEwMDA7IDAgZGlzYWJsZXMpLiAqL1xuICBpbnRlcnZhbE1zPzogbnVtYmVyO1xuICAvKiogV2hlbiBzZXQsIHBlcnNpc3RzIHRoZSBjYWxsYmFjaydzIHJldHVybiB2YWx1ZSB1bmRlciB0aGlzIHNpbmdsZSBrZXkuICovXG4gIGtleT86IHN0cmluZztcbn1cblxuLyoqIENhbGxiYWNrIHBhc3NlZCB0byByZWdpc3RlckF1dG9TYXZlKCkuICovXG5leHBvcnQgdHlwZSBBdXRvU2F2ZUNhbGxiYWNrID0gKFxuICByZWFzb246IHN0cmluZyxcbikgPT5cbiAgfCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPlxuICB8IHVua25vd25cbiAgfCB2b2lkXG4gIHwgUHJvbWlzZTxSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IHVua25vd24gfCB2b2lkPjtcblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRTdG9yYWdlIHtcbiAgZ2V0PFQgPSB1bmtub3duPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlPzogVCk6IFByb21pc2U8VCB8IG51bGw+O1xuICBzZXQ8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPjtcbiAgZGVsZXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPjtcbiAgb25BdXRvU2F2ZShjYWxsYmFjazogQXV0b1NhdmVDYWxsYmFjaywgb3B0aW9ucz86IEF1dG9TYXZlT3B0aW9ucyk6ICgpID0+IHZvaWQ7XG59XG5cbmludGVyZmFjZSBQaWxsb3dmb3J0R2xvYmFsIHtcbiAgc3RvcmFnZT86IFBpbGxvd2ZvcnRTdG9yYWdlO1xuICBnYW1lcGFkPzoge1xuICAgIHNldENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZDtcbiAgfTtcbn1cblxuLyoqXG4gKiBNYXggdGltZSAobXMpIHRvIHdhaXQgZm9yIHRoZSBwYXJlbnQtZnJhbWUgc3RvcmFnZSBicmlkZ2UgYmVmb3JlIGZhbGxpbmcgYmFja1xuICogdG8gYGxvY2FsU3RvcmFnZWAuIFByZXZlbnRzIDE1cyBmcmVlemVzIHdoZW4gYSBnYW1lIGlzIGVtYmVkZGVkIGluIGFuIGlmcmFtZVxuICogd2l0aG91dCBQaWxsb3dmb3J0J3Mgc3RvcmFnZSBob3N0IChlLmcuIFppcGxpbmUgU3hTIG9yIENyb3dkUGl4KS5cbiAqL1xuY29uc3QgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMgPSAyMDAwO1xuXG4vKiogU3RvcmFnZSBpbnN0YW5jZXMgdGhhdCB0aW1lZCBvdXQgd2l0aCBubyBob3N0IHJlc3BvbmRlciAoY2lyY3VpdCBicmVha2VyKS4gKi9cbmNvbnN0IHRpbWVkT3V0U3RvcmFnZXMgPSBuZXcgV2Vha1NldDxQaWxsb3dmb3J0U3RvcmFnZT4oKTtcblxuZnVuY3Rpb24gZ2V0UGlsbG93Zm9ydCgpOiBQaWxsb3dmb3J0R2xvYmFsIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIChnbG9iYWxUaGlzIGFzIHtwaWxsb3dmb3J0PzogUGlsbG93Zm9ydEdsb2JhbH0pLnBpbGxvd2ZvcnQ7XG59XG5cbmZ1bmN0aW9uIGNhbGxIb3N0U3RvcmFnZTxUPihcbiAgc3RvcmFnZTogUGlsbG93Zm9ydFN0b3JhZ2UsXG4gIGZuOiAoKSA9PiBQcm9taXNlPFQ+LFxuKTogUHJvbWlzZTxUPiB7XG4gIGlmICh0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBQcm9taXNlLnJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gIH1cbiAgcmV0dXJuIG5ldyBQcm9taXNlPFQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBsZXQgc2V0dGxlZCA9IGZhbHNlO1xuICAgIGNvbnN0IHRpbWVyID0gc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICBpZiAoc2V0dGxlZCkgcmV0dXJuO1xuICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICB0aW1lZE91dFN0b3JhZ2VzLmFkZChzdG9yYWdlKTtcbiAgICAgIGNvbnNvbGUud2FybihcbiAgICAgICAgJ1t3ZWIta2l0XSBob3N0IHN0b3JhZ2UgdGltZWQgb3V0OyBmYWxsaW5nIGJhY2sgdG8gbG9jYWxTdG9yYWdlIGZvciB0aGlzIHNlc3Npb24uJyxcbiAgICAgICk7XG4gICAgICByZWplY3QobmV3IEVycm9yKCdIb3N0IHN0b3JhZ2UgdGltZWQgb3V0JykpO1xuICAgIH0sIEhPU1RfU1RPUkFHRV9USU1FT1VUX01TKTtcblxuICAgIFByb21pc2UucmVzb2x2ZSgpXG4gICAgICAudGhlbihmbilcbiAgICAgIC50aGVuKFxuICAgICAgICAodmFsdWUpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZXNvbHZlKHZhbHVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIChlcnIpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZWplY3QoZXJyKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICApO1xuICB9KTtcbn1cblxuZnVuY3Rpb24gcmVhZExvY2FsU3RvcmFnZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogVCB7XG4gIHRyeSB7XG4gICAgY29uc3QgcmF3ID0gZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsIHx8IHJhdyA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICAgIHJldHVybiBKU09OLnBhcnNlKHJhdykgYXMgVDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGRlZmF1bHRWYWx1ZTtcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RvcmFnZShrZXk6IHN0cmluZywgdmFsdWU6IHVua25vd24pOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkge1xuICAgICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgY29uc3Qgc2VyaWFsaXplZCA9IEpTT04uc3RyaW5naWZ5KHZhbHVlKTtcbiAgICBpZiAoc2VyaWFsaXplZCAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uc2V0SXRlbShrZXksIHNlcmlhbGl6ZWQpO1xuICAgIH1cbiAgfSBjYXRjaCB7XG4gICAgLy8gT3BhcXVlIGJsb2I6IGlmcmFtZXMgYW5kIHF1b3RhIGVycm9ycyB0aHJvdzsgaWdub3JlIHNhZmVseS5cbiAgfVxufVxuXG4vKipcbiAqIFJlYWRzIHBlcnNpc3RlZCBKU09OIGZvciBga2V5YCwgZmFsbGluZyBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgIGFuZCB0aGVuXG4gKiBgZGVmYXVsdFZhbHVlYCB3aGVuIG1pc3Npbmcgb3IgdW5yZWFkYWJsZS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRTdGF0ZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5nZXQpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgdmFsdWUgPSBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT5cbiAgICAgICAgc3RvcmFnZS5nZXQ8VD4oa2V5LCBkZWZhdWx0VmFsdWUpLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkID8gZGVmYXVsdFZhbHVlIDogdmFsdWU7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICByZXR1cm4gcmVhZExvY2FsU3RvcmFnZShrZXksIGRlZmF1bHRWYWx1ZSk7XG59XG5cbi8qKlxuICogUGVyc2lzdHMgSlNPTi1zZXJpYWxpemFibGUgYHZhbHVlYCB1bmRlciBga2V5YCB2aWEgcGxhdGZvcm0gc3RvcmFnZSwgZmFsbGluZ1xuICogYmFjayB0byBgbG9jYWxTdG9yYWdlYC4gTmV2ZXIgdGhyb3dzIG9uIHN0b3JhZ2UgdW5hdmFpbGFiaWxpdHkuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlU3RhdGU8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5zZXQpIHtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLnNldChrZXksIHZhbHVlKSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICB3cml0ZUxvY2FsU3RvcmFnZShrZXksIHZhbHVlKTtcbiAgcmV0dXJuIHZhbHVlO1xufVxuXG4vKiogRGVsZXRlcyBga2V5YCBmcm9tIHBsYXRmb3JtIHN0b3JhZ2UgKG9yIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrKS4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBkZWxldGVTdGF0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uZGVsZXRlKSB7XG4gICAgdHJ5IHtcbiAgICAgIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLmRlbGV0ZShrZXkpKTtcbiAgICAgIHJldHVybjtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHRyeSB7XG4gICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gSWdub3JlIGluIG9wYXF1ZSBpZnJhbWVzLlxuICB9XG59XG5cbmZ1bmN0aW9uIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IHZvaWQge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgd3JpdGVMb2NhbFN0b3JhZ2Uob3B0aW9ucy5rZXksIGRhdGEpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiBkYXRhID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShkYXRhKSkge1xuICAgIGZvciAoY29uc3QgW2ssIHZdIG9mIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pKSB7XG4gICAgICBpZiAodiAhPT0gdW5kZWZpbmVkKSB3cml0ZUxvY2FsU3RvcmFnZShrLCB2KTtcbiAgICB9XG4gIH1cbn1cblxuYXN5bmMgZnVuY3Rpb24gcGVyc2lzdEF1dG9TYXZlUmVzdWx0KFxuICBkYXRhOiB1bmtub3duLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMsXG4pOiBQcm9taXNlPHZvaWQ+IHtcbiAgaWYgKGRhdGEgPT09IHVuZGVmaW5lZCB8fCBkYXRhID09PSBudWxsKSByZXR1cm47XG4gIGlmIChvcHRpb25zLmtleSkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBPYmplY3QuZW50cmllcyhkYXRhIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVxuICAgICAgICAuZmlsdGVyKChbLCB2XSkgPT4gdiAhPT0gdW5kZWZpbmVkKVxuICAgICAgICAubWFwKChbaywgdl0pID0+IHNhdmVTdGF0ZShrLCB2KSksXG4gICAgKTtcbiAgfVxufVxuXG4vKipcbiAqIFJlZ2lzdGVycyBhbiBhdXRvLXNhdmUgY2FsbGJhY2sgdXNpbmcgYHBpbGxvd2ZvcnQuc3RvcmFnZS5vbkF1dG9TYXZlYCB3aGVuXG4gKiBhdmFpbGFibGUsIG9yIGZhbGxzIGJhY2sgdG8gYHZpc2liaWxpdHljaGFuZ2VgLCBgcGFnZWhpZGVgLCBhbmQgYSBwZXJpb2RpY1xuICogdGltZXIgd3JpdGluZyB0aHJvdWdoIGBzYXZlU3RhdGVgLiBSZXR1cm5zIGB1bnN1YnNjcmliZSgpYC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlZ2lzdGVyQXV0b1NhdmUoXG4gIGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMgPSB7fSxcbik6ICgpID0+IHZvaWQge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8ub25BdXRvU2F2ZSAmJiAhdGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICByZXR1cm4gc3RvcmFnZS5vbkF1dG9TYXZlKGFzeW5jIChyZWFzb24pID0+IHtcbiAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBjYWxsYmFjayhyZWFzb24pO1xuICAgICAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICAgIH1cbiAgICAgIC8vIE1pcnJvciB0byBsb2NhbFN0b3JhZ2UgKGNhdWdodCBuby1vcCBpbiByZWFsIFBpbGxvd2ZvcnQgZ2FtZSBpZnJhbWVzKVxuICAgICAgLy8gc28gaG9zdGxlc3MgaWZyYW1lcyBzdGlsbCBwZXJzaXN0IGlmIG5vIGVhcmxpZXIgcmVhZCB0aW1lZCBvdXQsIHdoaWxlXG4gICAgICAvLyByZXR1cm5pbmcgYGRhdGFgIHByZXNlcnZlcyBzdG9yYWdlLmpzJ3Mgc2V0QmF0Y2ggKyBmbHVzaEltbWVkaWF0ZS5cbiAgICAgIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoZGF0YSwgb3B0aW9ucyk7XG4gICAgICByZXR1cm4gZGF0YTtcbiAgICB9LCBvcHRpb25zKTtcbiAgfVxuXG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBjb25zdCBydW4gPSBhc3luYyAocmVhc29uOiBzdHJpbmcpID0+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICB0cnkge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBhd2FpdCBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoZGF0YSwgb3B0aW9ucyk7XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoJ1t3ZWIta2l0XSBhdXRvLXNhdmU6JywgZXJyb3IpO1xuICAgIH1cbiAgfTtcblxuICBjb25zdCBhYm9ydCA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcbiAgY29uc3QgbGlzdGVuZXJPcHRzID0ge3NpZ25hbDogYWJvcnQuc2lnbmFsfTtcbiAgY29uc3QgZG9jID0gKGdsb2JhbFRoaXMgYXMge2RvY3VtZW50PzogRG9jdW1lbnR9KS5kb2N1bWVudDtcbiAgY29uc3Qgd2luID0gKGdsb2JhbFRoaXMgYXMge3dpbmRvdz86IFdpbmRvd30pLndpbmRvdztcbiAgZG9jPy5hZGRFdmVudExpc3RlbmVyKFxuICAgICd2aXNpYmlsaXR5Y2hhbmdlJyxcbiAgICAoKSA9PiB7XG4gICAgICBpZiAoZG9jPy52aXNpYmlsaXR5U3RhdGUgPT09ICdoaWRkZW4nKSB2b2lkIHJ1bigndmlzaWJpbGl0eWNoYW5nZScpO1xuICAgIH0sXG4gICAgbGlzdGVuZXJPcHRzLFxuICApO1xuICB3aW4/LmFkZEV2ZW50TGlzdGVuZXIoJ3BhZ2VoaWRlJywgKCkgPT4gdm9pZCBydW4oJ3BhZ2VoaWRlJyksIGxpc3RlbmVyT3B0cyk7XG5cbiAgY29uc3QgcmF3SW50ZXJ2YWwgPSBvcHRpb25zLmludGVydmFsTXMgPz8gMTAwMDA7XG4gIGxldCB0aW1lcjogUmV0dXJuVHlwZTx0eXBlb2Ygc2V0SW50ZXJ2YWw+IHwgbnVsbCA9IG51bGw7XG4gIGlmIChOdW1iZXIuaXNGaW5pdGUocmF3SW50ZXJ2YWwpICYmIHJhd0ludGVydmFsID4gMCkge1xuICAgIGNvbnN0IGNsYW1wZWRNcyA9IE1hdGgubWF4KDEwMDAsIHJhd0ludGVydmFsKTtcbiAgICB0aW1lciA9IHNldEludGVydmFsKCgpID0+IHZvaWQgcnVuKCdpbnRlcnZhbCcpLCBjbGFtcGVkTXMpO1xuICB9XG5cbiAgcmV0dXJuICgpID0+IHtcbiAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgYWJvcnQuYWJvcnQoKTtcbiAgICBpZiAodGltZXIgIT09IG51bGwpIGNsZWFySW50ZXJ2YWwodGltZXIpO1xuICB9O1xufVxuXG4vKipcbiAqIFNob3dzIG9yIHVwZGF0ZXMgdG91Y2ggY29udHJvbHMgb24gcGhvbmVzLCBvciBoaWRlcyB0aGVtIHdoZW4gYG51bGxgLlxuICogU2FmZSBuby1vcCB3aGVuIHRoZSB0b3VjaC1nYW1lcGFkIHNjcmlwdCBpcyBub3QgbG9hZGVkLlxuICovXG5leHBvcnQgZnVuY3Rpb24gc2V0VG91Y2hDb250cm9scyhjb250cm9sczogR2FtZXBhZENvbnRyb2xzIHwgbnVsbCk6IHZvaWQge1xuICB0cnkge1xuICAgIChcbiAgICAgIGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfVxuICAgICkucGlsbG93Zm9ydD8uZ2FtZXBhZD8uc2V0Q29udHJvbHMoY29udHJvbHMpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaWYgdG91Y2gtZ2FtZXBhZCBob3N0IHNjcmlwdCBpcyB1bmF2YWlsYWJsZS5cbiAgfVxufVxuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBFbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIHBsdW1iaW5nIGZvciBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBIYW5kbGVzIGZpcnN0LWdlc3R1cmUgQXVkaW9Db250ZXh0IHVubG9jaywgaWZyYW1lLXNhZmUgYGZldGNoKHN0cmluZylgIGF1ZGlvXG4gKiBsb2FkaW5nLCBsb29waW5nIEJHTSB3aXRoIGNyb3NzZmFkZS9zdG9wLCByYXRlLWxpbWl0ZWQgb25lLXNob3QgU0ZYLCB2b2x1bWVcbiAqIGJ1c2VzLCBhbmQgb3B0aW9uYWwgbXV0ZSBwZXJzaXN0ZW5jZS4gQ29udGFpbnMgbm8gcHJlc2V0IHNvdW5kczsgZXhwb3Nlc1xuICogYGNvbnRleHRgIGFuZCBgc2Z4R2FpbmAvYGJnbUdhaW5gIHNvIGdhbWVzIHdpdGggY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMgY2FuXG4gKiBjb25uZWN0IGludG8gdGhlIHNhbWUgdW5sb2NrZWQsIG11dGUtYXdhcmUgYnVzLlxuICovXG5cbmltcG9ydCB7bG9hZFN0YXRlLCBzYXZlU3RhdGV9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0nO1xuXG4vKiogT3B0aW9ucyBmb3IgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9PcHRpb25zIHtcbiAgLyoqIEluaXRpYWwgQkdNIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjUuICovXG4gIGJnbVZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgU0ZYIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjguICovXG4gIHNmeFZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgbXV0ZSBzdGF0ZSAob3ZlcnJpZGRlbiBpZiBgbXV0ZVN0b3JhZ2VLZXlgIGhhcyBhIHNhdmVkIHZhbHVlKS4gKi9cbiAgbXV0ZWQ/OiBib29sZWFuO1xuICAvKiogV2hlbiBzZXQsIGxvYWRzIGFuZCBwZXJzaXN0cyB0aGUgbXV0ZSBib29sZWFuIHVuZGVyIHRoaXMgc3RvcmFnZSBrZXkuICovXG4gIG11dGVTdG9yYWdlS2V5Pzogc3RyaW5nO1xuICAvKiogRGVmYXVsdCBtaW5pbXVtIG1zIGJldHdlZW4gaWRlbnRpY2FsIFNGWCBwbGF5cy4gRGVmYXVsdCA0MC4gKi9cbiAgZGVmYXVsdFNmeE1pbkdhcE1zPzogbnVtYmVyO1xuICAvKiogVGVzdCBob29rIGZvciBzdXBwbHlpbmcgYSBmYWtlIEF1ZGlvQ29udGV4dC4gKi9cbiAgY3JlYXRlQ29udGV4dD86ICgpID0+IEF1ZGlvQ29udGV4dDtcbiAgLyoqIFRlc3QgaG9vayBmb3IgdGhlIG1vbm90b25pYyBjbG9jayAobXMpLiBEZWZhdWx0cyB0byBgcGVyZm9ybWFuY2Uubm93YC4gKi9cbiAgbm93PzogKCkgPT4gbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheUJnbSgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBCZ21QbGF5T3B0aW9ucyB7XG4gIGxvb3A/OiBib29sZWFuO1xuICAvKiogUGVyLXRyYWNrIGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogT3B0aW9uYWwgZmFkZS1pbi9vdXQgZHVyYXRpb24gaW4gbXMuIERlZmF1bHQgMC4gKi9cbiAgZmFkZU1zPzogbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheVNmeCgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBTZnhQbGF5T3B0aW9ucyB7XG4gIC8qKiBQZXItcGxheSBnYWluIG11bHRpcGxpZXIgaW4gWzAsIDFdLiBEZWZhdWx0IDEuICovXG4gIHZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEJhc2UgcGxheWJhY2sgcmF0ZS4gRGVmYXVsdCAxLiAqL1xuICByYXRlPzogbnVtYmVyO1xuICAvKiogUmFuZG9tIFx1MDBCMSBwbGF5YmFjayByYXRlIHNwcmVhZCAoZS5nLiAwLjA4IFx1MjE5MiBbcmF0ZS0wLjA4LCByYXRlKzAuMDhdKS4gKi9cbiAgaml0dGVyPzogbnVtYmVyO1xuICAvKiogTWluaW11bSBtcyBiZXR3ZWVuIHBsYXlzIG9mIHRoZSBzYW1lIGtleS4gRGVmYXVsdHMgdG8gYGRlZmF1bHRTZnhNaW5HYXBNc2AuICovXG4gIG1pbkdhcE1zPzogbnVtYmVyO1xufVxuXG4vKiogSGFuZGxlIHJldHVybmVkIGJ5IGNyZWF0ZUF1ZGlvKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1ZGlvTWFuYWdlciB7XG4gIC8qKiBVbmxvY2tlZCBBdWRpb0NvbnRleHQgKG51bGwgYmVmb3JlIGZpcnN0IHVubG9jayBvciB3aGVuIHVuc3VwcG9ydGVkKS4gKi9cbiAgcmVhZG9ubHkgY29udGV4dDogQXVkaW9Db250ZXh0IHwgbnVsbDtcbiAgLyoqIEJHTSBnYWluIGJ1cyBmb3IgY3VzdG9tIHJvdXRpbmcuICovXG4gIHJlYWRvbmx5IGJnbUdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIFNGWCBnYWluIGJ1cyBmb3IgY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMuICovXG4gIHJlYWRvbmx5IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIExhemlseSBjcmVhdGVzIGFuZCByZXN1bWVzIHRoZSBBdWRpb0NvbnRleHQ7IHNhZmUgdG8gY2FsbCByZXBlYXRlZGx5LiAqL1xuICB1bmxvY2soKTogUHJvbWlzZTx2b2lkPjtcbiAgLyoqIFByZWxvYWRzIG5hbWVkIGF1ZGlvIFVSTHMgaW4gcGFyYWxsZWw7IG5ldmVyIHJlamVjdHMgb24gbWlzc2luZyBmaWxlcy4gKi9cbiAgbG9hZChcbiAgICB0cmFja3M6IFJlY29yZDxzdHJpbmcsIHN0cmluZyB8IFVSTD4sXG4gICk6IFByb21pc2U8e2xvYWRlZDogc3RyaW5nW107IGZhaWxlZDogc3RyaW5nW119PjtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgbG9vcGluZyBCR00uICovXG4gIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IEJnbVBsYXlPcHRpb25zKTogdm9pZDtcbiAgLyoqIFN0b3BzIGFjdGl2ZSBCR00gKHdpdGggb3B0aW9uYWwgZmFkZS1vdXQgaW4gbXMpLiAqL1xuICBzdG9wQmdtKGZhZGVNcz86IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBQbGF5cyBhIHByZWxvYWRlZCBrZXkgb3IgVVJMIGFzIGEgb25lLXNob3QgU0ZYLiAqL1xuICBwbGF5U2Z4KGtleU9yVXJsOiBzdHJpbmcsIG9wdGlvbnM/OiBTZnhQbGF5T3B0aW9ucyk6IHZvaWQ7XG4gIHNldE11dGVkKG11dGVkOiBib29sZWFuKTogdm9pZDtcbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuO1xuICBpc011dGVkKCk6IGJvb2xlYW47XG4gIHNldEJnbVZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIHNldFNmeFZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBTdG9wcyBhdWRpbywgcmVtb3ZlcyBnZXN0dXJlIGxpc3RlbmVycywgYW5kIGNsb3NlcyB0aGUgQXVkaW9Db250ZXh0LiAqL1xuICBkaXNwb3NlKCk6IHZvaWQ7XG59XG5cbmZ1bmN0aW9uIGNsYW1wMDEodjogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZSh2KSA/IE1hdGgubWluKDEsIE1hdGgubWF4KDAsIHYpKSA6IDA7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRTYXZlZE11dGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPGJvb2xlYW4gfCBudWxsPiB7XG4gIGNvbnN0IHZhbCA9IGF3YWl0IGxvYWRTdGF0ZTxib29sZWFuIHwgbnVsbD4oa2V5LCBudWxsKTtcbiAgcmV0dXJuIHR5cGVvZiB2YWwgPT09ICdib29sZWFuJyA/IHZhbCA6IG51bGw7XG59XG5cbmZ1bmN0aW9uIHdyaXRlU2F2ZWRNdXRlKGtleTogc3RyaW5nLCBtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB2b2lkIHNhdmVTdGF0ZShrZXksIG11dGVkKTtcbn1cblxuLyoqIENyZWF0ZXMgYW4gZW5naW5lLWFnbm9zdGljIFdlYiBBdWRpbyBtYW5hZ2VyIHdpdGggYXV0b21hdGljIGdlc3R1cmUgdW5sb2NrLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZUF1ZGlvKG9wdGlvbnM6IEF1ZGlvT3B0aW9ucyA9IHt9KTogQXVkaW9NYW5hZ2VyIHtcbiAgbGV0IGJnbVZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5iZ21Wb2x1bWUgPz8gMC41KTtcbiAgbGV0IHNmeFZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5zZnhWb2x1bWUgPz8gMC44KTtcbiAgbGV0IG11dGVkID0gQm9vbGVhbihvcHRpb25zLm11dGVkID8/IGZhbHNlKTtcbiAgY29uc3QgbXV0ZVN0b3JhZ2VLZXkgPSBvcHRpb25zLm11dGVTdG9yYWdlS2V5O1xuICBjb25zdCBkZWZhdWx0U2Z4TWluR2FwTXMgPSBNYXRoLm1heCgwLCBvcHRpb25zLmRlZmF1bHRTZnhNaW5HYXBNcyA/PyA0MCk7XG4gIGNvbnN0IG5vdyA9IG9wdGlvbnMubm93ID8/ICgoKSA9PiBwZXJmb3JtYW5jZS5ub3coKSk7XG5cbiAgbGV0IGN0eDogQXVkaW9Db250ZXh0IHwgbnVsbCA9IG51bGw7XG4gIGxldCBtYXN0ZXJHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBsZXQgbXV0ZUV4cGxpY2l0bHlTZXQgPSBmYWxzZTtcblxuICBjb25zdCByYXdCeXRlcyA9IG5ldyBNYXA8c3RyaW5nLCBBcnJheUJ1ZmZlcj4oKTtcbiAgY29uc3QgZGVjb2RlZCA9IG5ldyBNYXA8c3RyaW5nLCBBdWRpb0J1ZmZlcj4oKTtcbiAgY29uc3QgcGVuZGluZ0xvYWRzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8dm9pZD4+KCk7XG4gIGNvbnN0IHJlZ2lzdGVyZWRLZXlzID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGNvbnN0IHBlbmRpbmdEZWNvZGVzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPj4oKTtcbiAgY29uc3QgbGFzdFNmeEF0ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKTtcblxuICBsZXQgY3VycmVudEJnbToge1xuICAgIGtleTogc3RyaW5nO1xuICAgIHNvdXJjZTogQXVkaW9CdWZmZXJTb3VyY2VOb2RlO1xuICAgIGdhaW46IEdhaW5Ob2RlO1xuICB9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBwZW5kaW5nQmdtOiB7a2V5OiBzdHJpbmc7IG9wdHM6IEJnbVBsYXlPcHRpb25zfSB8IG51bGwgPSBudWxsO1xuICBsZXQgbG9hZGluZ0JnbUtleTogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HZW5lcmF0aW9uID0gMDtcblxuICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHtcbiAgICB2b2lkIHJlYWRTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXkpLnRoZW4oKHNhdmVkKSA9PiB7XG4gICAgICBpZiAoIWRpc3Bvc2VkICYmICFtdXRlRXhwbGljaXRseVNldCAmJiBzYXZlZCAhPT0gbnVsbCkge1xuICAgICAgICBtdXRlZCA9IHNhdmVkO1xuICAgICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHN5bmNHYWlucygpOiB2b2lkIHtcbiAgICBpZiAobWFzdGVyR2FpbikgbWFzdGVyR2Fpbi5nYWluLnZhbHVlID0gbXV0ZWQgPyAwIDogMTtcbiAgICBpZiAoYmdtR2FpbikgYmdtR2Fpbi5nYWluLnZhbHVlID0gYmdtVm9sdW1lO1xuICAgIGlmIChzZnhHYWluKSBzZnhHYWluLmdhaW4udmFsdWUgPSBzZnhWb2x1bWU7XG4gIH1cblxuICBmdW5jdGlvbiBlbnN1cmVDb250ZXh0KCk6IEF1ZGlvQ29udGV4dCB8IG51bGwge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgaWYgKGN0eCkgcmV0dXJuIGN0eDtcbiAgICBjb25zdCBjdG9yID1cbiAgICAgIG9wdGlvbnMuY3JlYXRlQ29udGV4dCA/P1xuICAgICAgKCgpID0+IHtcbiAgICAgICAgY29uc3QgQXVkaW9DdHggPVxuICAgICAgICAgIGdsb2JhbFRoaXMuQXVkaW9Db250ZXh0ID8/XG4gICAgICAgICAgKGdsb2JhbFRoaXMgYXMge3dlYmtpdEF1ZGlvQ29udGV4dD86IHR5cGVvZiBBdWRpb0NvbnRleHR9KVxuICAgICAgICAgICAgLndlYmtpdEF1ZGlvQ29udGV4dDtcbiAgICAgICAgaWYgKCFBdWRpb0N0eCkgdGhyb3cgbmV3IEVycm9yKCdBdWRpb0NvbnRleHQgdW5hdmFpbGFibGUnKTtcbiAgICAgICAgcmV0dXJuIG5ldyBBdWRpb0N0eCgpO1xuICAgICAgfSk7XG4gICAgdHJ5IHtcbiAgICAgIGN0eCA9IGN0b3IoKTtcbiAgICAgIG1hc3RlckdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBzZnhHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGJnbUdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIHNmeEdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIG1hc3RlckdhaW4uY29ubmVjdChjdHguZGVzdGluYXRpb24pO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICByZXR1cm4gY3R4O1xuICAgIH0gY2F0Y2gge1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIGZldGNoQnl0ZXModXJsOiBzdHJpbmcgfCBVUkwpOiBQcm9taXNlPEFycmF5QnVmZmVyIHwgbnVsbD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBQbGFpbiBzdHJpbmcgZmV0Y2goKSB3b3JrcyBpbnNpZGUgdGhlIGJsb2I6IHByZXZpZXcgaWZyYW1lIGJyaWRnZS5cbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKFN0cmluZyh1cmwpKTtcbiAgICAgIGlmICghcmVzLm9rKSByZXR1cm4gbnVsbDtcbiAgICAgIHJldHVybiBhd2FpdCByZXMuYXJyYXlCdWZmZXIoKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVCdWZmZXIoa2V5T3JVcmw6IHN0cmluZyk6IFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjYWNoZWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgaWYgKGNhY2hlZCkgcmV0dXJuIGNhY2hlZDtcbiAgICBjb25zdCBpbmZsaWdodCA9IHBlbmRpbmdEZWNvZGVzLmdldChrZXlPclVybCk7XG4gICAgaWYgKGluZmxpZ2h0KSByZXR1cm4gaW5mbGlnaHQ7XG5cbiAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IHBlbmRpbmdMb2FkID0gcGVuZGluZ0xvYWRzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmIChwZW5kaW5nTG9hZCkge1xuICAgICAgICAgIGF3YWl0IHBlbmRpbmdMb2FkO1xuICAgICAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgYWZ0ZXJMb2FkID0gZGVjb2RlZC5nZXQoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmIChhZnRlckxvYWQpIHJldHVybiBhZnRlckxvYWQ7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgICAgIGlmICghYXVkaW9DdHgpIHJldHVybiBudWxsO1xuICAgICAgICBsZXQgYnl0ZXMgPSByYXdCeXRlcy5nZXQoa2V5T3JVcmwpO1xuICAgICAgICBpZiAoIWJ5dGVzKSB7XG4gICAgICAgICAgaWYgKHJlZ2lzdGVyZWRLZXlzLmhhcyhrZXlPclVybCkpIHJldHVybiBudWxsO1xuICAgICAgICAgIGNvbnN0IGZldGNoZWQgPSBhd2FpdCBmZXRjaEJ5dGVzKGtleU9yVXJsKTtcbiAgICAgICAgICBpZiAoIWZldGNoZWQgfHwgZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICAgIGJ5dGVzID0gZmV0Y2hlZDtcbiAgICAgICAgfVxuICAgICAgICAvLyBTbGljZSBzbyBkZWNvZGVBdWRpb0RhdGEgZGV0YWNoaW5nIHRoZSBidWZmZXIgZG9lcyBub3QgY29ycnVwdCBjYWNoZS5cbiAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgYXVkaW9DdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgZGVjb2RlZC5zZXQoa2V5T3JVcmwsIGJ1Zik7XG4gICAgICAgIHJldHVybiBidWY7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICB9IGZpbmFsbHkge1xuICAgICAgICBwZW5kaW5nRGVjb2Rlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgfVxuICAgIH0pKCk7XG4gICAgcGVuZGluZ0RlY29kZXMuc2V0KGtleU9yVXJsLCB0YXNrKTtcbiAgICByZXR1cm4gdGFzaztcbiAgfVxuXG4gIGZ1bmN0aW9uIHN0b3BCZ20oZmFkZU1zID0gMCk6IHZvaWQge1xuICAgIGJnbUdlbmVyYXRpb24rKztcbiAgICBwZW5kaW5nQmdtID0gbnVsbDtcbiAgICBsb2FkaW5nQmdtS2V5ID0gbnVsbDtcbiAgICBpZiAoIWN1cnJlbnRCZ20pIHJldHVybjtcbiAgICBjb25zdCBhY3RpdmUgPSBjdXJyZW50QmdtO1xuICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgIHRyeSB7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBjdHggJiYgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLmNhbmNlbFNjaGVkdWxlZFZhbHVlcz8uKHQpO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oYWN0aXZlLmdhaW4uZ2Fpbi52YWx1ZSwgdCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AodCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYWN0aXZlLnNvdXJjZS5zdG9wKCk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTb3VyY2UgbWF5IGFscmVhZHkgaGF2ZSBlbmRlZC5cbiAgICB9XG4gIH1cblxuICBmdW5jdGlvbiBzdGFydEJnbU5vdyhrZXk6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMsIGdlbjogbnVtYmVyKTogdm9pZCB7XG4gICAgbG9hZGluZ0JnbUtleSA9IGtleTtcbiAgICB2b2lkIHJlc29sdmVCdWZmZXIoa2V5KS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgIGlmIChnZW4gPT09IGJnbUdlbmVyYXRpb24gJiYgbG9hZGluZ0JnbUtleSA9PT0ga2V5KSB7XG4gICAgICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgICAgfVxuICAgICAgaWYgKGRpc3Bvc2VkIHx8IGdlbiAhPT0gYmdtR2VuZXJhdGlvbiB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIWJnbUdhaW4pIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgaWYgKGN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgcGVuZGluZ0JnbSA9IHtrZXksIG9wdHN9O1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGNvbnN0IHRhcmdldFZvbCA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgc291cmNlLmxvb3AgPSBvcHRzLmxvb3AgPz8gdHJ1ZTtcbiAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgZ2Fpbi5jb25uZWN0KGJnbUdhaW4pO1xuICAgICAgY29uc3QgZmFkZU1zID0gTWF0aC5tYXgoMCwgb3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUpIHtcbiAgICAgICAgY29uc3QgdCA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAgICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oMCwgdCk7XG4gICAgICAgIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSh0YXJnZXRWb2wsIHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IHRhcmdldFZvbDtcbiAgICAgIH1cbiAgICAgIHNvdXJjZS5vbmVuZGVkID0gKCkgPT4ge1xuICAgICAgICBpZiAoY3VycmVudEJnbT8uc291cmNlID09PSBzb3VyY2UpIHtcbiAgICAgICAgICBjdXJyZW50QmdtID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgY3VycmVudEJnbSA9IHtrZXksIHNvdXJjZSwgZ2Fpbn07XG4gICAgfSk7XG4gIH1cblxuICBmdW5jdGlvbiBwbGF5QmdtKGtleU9yVXJsOiBzdHJpbmcsIG9wdHM6IEJnbVBsYXlPcHRpb25zID0ge30pOiB2b2lkIHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBpZiAoY3VycmVudEJnbT8ua2V5ID09PSBrZXlPclVybCB8fCBsb2FkaW5nQmdtS2V5ID09PSBrZXlPclVybCkgcmV0dXJuO1xuICAgIHN0b3BCZ20ob3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgY29uc3QgZ2VuID0gKytiZ21HZW5lcmF0aW9uO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICBwZW5kaW5nQmdtID0ge2tleToga2V5T3JVcmwsIG9wdHN9O1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBzdGFydEJnbU5vdyhrZXlPclVybCwgb3B0cywgZ2VuKTtcbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICBpZiAoIWF1ZGlvQ3R4KSByZXR1cm47XG4gICAgaWYgKGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgdHJ5IHtcbiAgICAgICAgYXdhaXQgYXVkaW9DdHgucmVzdW1lKCk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdydW5uaW5nJykge1xuICAgICAgYWJvcnQuYWJvcnQoKTtcbiAgICAgIGlmIChwZW5kaW5nQmdtICYmICFkaXNwb3NlZCkge1xuICAgICAgICBjb25zdCB7a2V5LCBvcHRzfSA9IHBlbmRpbmdCZ207XG4gICAgICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgICAgICBzdGFydEJnbU5vdyhrZXksIG9wdHMsIGJnbUdlbmVyYXRpb24pO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBpZiAod2luPy5hZGRFdmVudExpc3RlbmVyKSB7XG4gICAgY29uc3Qgb25HZXN0dXJlID0gKCkgPT4ge1xuICAgICAgdm9pZCB1bmxvY2soKTtcbiAgICB9O1xuICAgIHdpbi5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCBvbkdlc3R1cmUsIHtzaWduYWw6IGFib3J0LnNpZ25hbH0pO1xuICB9XG5cbiAgcmV0dXJuIHtcbiAgICBnZXQgY29udGV4dCgpIHtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSxcbiAgICBnZXQgYmdtR2FpbigpIHtcbiAgICAgIHJldHVybiBiZ21HYWluO1xuICAgIH0sXG4gICAgZ2V0IHNmeEdhaW4oKSB7XG4gICAgICByZXR1cm4gc2Z4R2FpbjtcbiAgICB9LFxuICAgIHVubG9jayxcbiAgICBhc3luYyBsb2FkKHRyYWNrcykge1xuICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4ge2xvYWRlZDogW10sIGZhaWxlZDogT2JqZWN0LmtleXModHJhY2tzKX07XG4gICAgICBjb25zdCBsb2FkZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBjb25zdCBmYWlsZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgT2JqZWN0LmVudHJpZXModHJhY2tzKS5tYXAoKFtrZXksIHVybF0pID0+IHtcbiAgICAgICAgICByZWdpc3RlcmVkS2V5cy5hZGQoa2V5KTtcbiAgICAgICAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGJ5dGVzID0gYXdhaXQgZmV0Y2hCeXRlcyh1cmwpO1xuICAgICAgICAgICAgaWYgKCFieXRlcyB8fCBkaXNwb3NlZCkge1xuICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAoY3R4KSB7XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgY3R4LmRlY29kZUF1ZGlvRGF0YShieXRlcy5zbGljZSgwKSk7XG4gICAgICAgICAgICAgICAgaWYgKGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBkZWNvZGVkLnNldChrZXksIGJ1Zik7XG4gICAgICAgICAgICAgICAgbG9hZGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByYXdCeXRlcy5zZXQoa2V5LCBieXRlcyk7XG4gICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgIH0pKCk7XG4gICAgICAgICAgY29uc3QgdHJhY2tlZCA9IHRhc2suZmluYWxseSgoKSA9PiB7XG4gICAgICAgICAgICBpZiAocGVuZGluZ0xvYWRzLmdldChrZXkpID09PSB0cmFja2VkKSB7XG4gICAgICAgICAgICAgIHBlbmRpbmdMb2Fkcy5kZWxldGUoa2V5KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9KTtcbiAgICAgICAgICBwZW5kaW5nTG9hZHMuc2V0KGtleSwgdHJhY2tlZCk7XG4gICAgICAgICAgcmV0dXJuIHRyYWNrZWQ7XG4gICAgICAgIH0pLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB7bG9hZGVkLCBmYWlsZWR9O1xuICAgIH0sXG4gICAgcGxheUJnbSxcbiAgICBzdG9wQmdtLFxuICAgIHBsYXlTZngoa2V5T3JVcmwsIG9wdHMgPSB7fSkge1xuICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkKSByZXR1cm47XG4gICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnIHx8ICFzZnhHYWluKSByZXR1cm47XG4gICAgICBjb25zdCBtaW5HYXAgPSBvcHRzLm1pbkdhcE1zID8/IGRlZmF1bHRTZnhNaW5HYXBNcztcbiAgICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICAgIGNvbnN0IHByZXYgPSBsYXN0U2Z4QXQuZ2V0KGtleU9yVXJsKTtcbiAgICAgIGlmIChtaW5HYXAgPiAwICYmIHByZXYgIT09IHVuZGVmaW5lZCAmJiB0IC0gcHJldiA8IG1pbkdhcCkgcmV0dXJuO1xuICAgICAgbGFzdFNmeEF0LnNldChrZXlPclVybCwgdCk7XG5cbiAgICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXlPclVybCkudGhlbigoYnVmZmVyKSA9PiB7XG4gICAgICAgIGlmIChkaXNwb3NlZCB8fCBtdXRlZCB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgICAgY29uc3Qgc291cmNlID0gY3R4LmNyZWF0ZUJ1ZmZlclNvdXJjZSgpO1xuICAgICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgICAgc291cmNlLmJ1ZmZlciA9IGJ1ZmZlcjtcbiAgICAgICAgY29uc3QgYmFzZVJhdGUgPSBvcHRzLnJhdGUgPz8gMTtcbiAgICAgICAgY29uc3Qgaml0dGVyID0gb3B0cy5qaXR0ZXIgPz8gMDtcbiAgICAgICAgaWYgKHNvdXJjZS5wbGF5YmFja1JhdGUpIHtcbiAgICAgICAgICBzb3VyY2UucGxheWJhY2tSYXRlLnZhbHVlID1cbiAgICAgICAgICAgIGppdHRlciA+IDBcbiAgICAgICAgICAgICAgPyBNYXRoLm1heCgwLjI1LCBiYXNlUmF0ZSArIChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogaml0dGVyKVxuICAgICAgICAgICAgICA6IGJhc2VSYXRlO1xuICAgICAgICB9XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgICBnYWluLmNvbm5lY3Qoc2Z4R2Fpbik7XG4gICAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgfSk7XG4gICAgfSxcbiAgICBzZXRNdXRlZChuZXh0KSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9IEJvb2xlYW4obmV4dCk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIGlmIChtdXRlU3RvcmFnZUtleSkgd3JpdGVTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXksIG11dGVkKTtcbiAgICB9LFxuICAgIHRvZ2dsZU11dGUoKSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9ICFtdXRlZDtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgICAgcmV0dXJuIG11dGVkO1xuICAgIH0sXG4gICAgaXNNdXRlZDogKCkgPT4gbXV0ZWQsXG4gICAgc2V0QmdtVm9sdW1lKHZvbHVtZSkge1xuICAgICAgYmdtVm9sdW1lID0gY2xhbXAwMSh2b2x1bWUpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgfSxcbiAgICBzZXRTZnhWb2x1bWUodm9sdW1lKSB7XG4gICAgICBzZnhWb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIGRpc3Bvc2UoKSB7XG4gICAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgICBzdG9wQmdtKCk7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgY29uc3QgdG9DbG9zZSA9IGN0eDtcbiAgICAgIGN0eCA9IG51bGw7XG4gICAgICBtYXN0ZXJHYWluID0gbnVsbDtcbiAgICAgIGJnbUdhaW4gPSBudWxsO1xuICAgICAgc2Z4R2FpbiA9IG51bGw7XG4gICAgICB2b2lkIHRvQ2xvc2U/LmNsb3NlPy4oKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSxcbiAgfTtcbn1cbiIsICJpbXBvcnQgeyBjcmVhdGVBdWRpbywgdHlwZSBBdWRpb01hbmFnZXIgfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvJztcblxuY29uc3QgVFJBQ0tTOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+ID0ge1xuICBiZ206ICdhc3NldHMvYXVkaW8vYmdtX29zaG9nYXRzdS5tcDMnLFxuICBzbGlkZTogJ2Fzc2V0cy9hdWRpby9zZnhfc2xpZGUud2F2JyxcbiAgc2xhcDogJ2Fzc2V0cy9hdWRpby9zZnhfc2xhcC53YXYnLFxuICBmb3VsOiAnYXNzZXRzL2F1ZGlvL3NmeF9mb3VsLndhdicsXG4gIGNhcHR1cmU6ICdhc3NldHMvYXVkaW8vc2Z4X2NhcHR1cmUud2F2JyxcbiAgY3B1VGFrZTogJ2Fzc2V0cy9hdWRpby9zZnhfY3B1X3Rha2Uud2F2JyxcbiAgY2xpY2s6ICdhc3NldHMvYXVkaW8vc2Z4X2NsaWNrLndhdicsXG4gIHJvdW5kU3RhcnQ6ICdhc3NldHMvYXVkaW8vc2Z4X3JvdW5kX3N0YXJ0LndhdicsXG4gIGZhbmZhcmU6ICdhc3NldHMvYXVkaW8vc2Z4X2ZhbmZhcmUud2F2Jyxcbn07XG5cbmV4cG9ydCBjbGFzcyBLYXJ1dGFBdWRpbyB7XG4gIHByaXZhdGUgbWdyOiBBdWRpb01hbmFnZXI7XG4gIHByaXZhdGUgbG9hZGVkID0gZmFsc2U7XG4gIHByaXZhdGUgbG9hZGluZ1Byb21pc2U6IFByb21pc2U8dm9pZD4gfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBiZ21XYW50ZWQgPSBmYWxzZTtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICB0aGlzLm1nciA9IGNyZWF0ZUF1ZGlvKHtcbiAgICAgIGJnbVZvbHVtZTogMC4zOCxcbiAgICAgIHNmeFZvbHVtZTogMC44NSxcbiAgICAgIG11dGVTdG9yYWdlS2V5OiAnc2hpbnNodW5fa2FydXRhX211dGVkJyxcbiAgICAgIGRlZmF1bHRTZnhNaW5HYXBNczogNDUsXG4gICAgfSk7XG4gIH1cblxuICBwdWJsaWMgYXN5bmMgdW5sb2NrQW5kTG9hZCgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBpZiAodGhpcy5sb2FkZWQpIHJldHVybjtcbiAgICBpZiAoIXRoaXMubG9hZGluZ1Byb21pc2UpIHtcbiAgICAgIHRoaXMubG9hZGluZ1Byb21pc2UgPSB0aGlzLm1nclxuICAgICAgICAubG9hZChUUkFDS1MpXG4gICAgICAgIC50aGVuKCgpID0+IHtcbiAgICAgICAgICB0aGlzLmxvYWRlZCA9IHRydWU7XG4gICAgICAgICAgaWYgKHRoaXMuYmdtV2FudGVkICYmICF0aGlzLm1nci5pc011dGVkKCkpIHtcbiAgICAgICAgICAgIHRoaXMubWdyLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjM2LCBmYWRlTXM6IDYwMCB9KTtcbiAgICAgICAgICB9XG4gICAgICAgIH0pXG4gICAgICAgIC5jYXRjaCgoKSA9PiB7XG4gICAgICAgICAgLy8gR3JhY2VmdWwgZmFsbGJhY2sgaWYgYXVkaW8gZGVjb2RlIGZhaWxzXG4gICAgICAgIH0pO1xuICAgIH1cbiAgICBhd2FpdCB0aGlzLmxvYWRpbmdQcm9taXNlO1xuICB9XG5cbiAgcHVibGljIHN0YXJ0QmdtKCk6IHZvaWQge1xuICAgIHRoaXMuYmdtV2FudGVkID0gdHJ1ZTtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBpZiAodGhpcy5sb2FkZWQpIHtcbiAgICAgIHRoaXMubWdyLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjM2LCBmYWRlTXM6IDUwMCB9KTtcbiAgICB9IGVsc2Uge1xuICAgICAgdm9pZCB0aGlzLnVubG9ja0FuZExvYWQoKTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgc3RvcEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLmJnbVdhbnRlZCA9IGZhbHNlO1xuICAgIHRoaXMubWdyLnN0b3BCZ20oNDAwKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5U2xpZGUoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnc2xpZGUnLCB7IHZvbHVtZTogMC44OCwgaml0dGVyOiAwLjA2IH0pO1xuICB9XG5cbiAgcHVibGljIHBsYXlTbGFwKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3NsYXAnLCB7IHZvbHVtZTogMC45Miwgaml0dGVyOiAwLjA1IH0pO1xuICB9XG5cbiAgcHVibGljIHBsYXlGb3VsKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2ZvdWwnLCB7IHZvbHVtZTogMC44Miwgaml0dGVyOiAwLjAzIH0pO1xuICB9XG5cbiAgcHVibGljIHBsYXlDYXB0dXJlKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2NhcHR1cmUnLCB7IHZvbHVtZTogMC44NSB9KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5Q3B1VGFrZSgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdjcHVUYWtlJywgeyB2b2x1bWU6IDAuNzIgfSk7XG4gIH1cblxuICBwdWJsaWMgcGxheUNsaWNrKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2NsaWNrJywgeyB2b2x1bWU6IDAuNjUsIGppdHRlcjogMC4wNCB9KTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5Um91bmRTdGFydCgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdyb3VuZFN0YXJ0JywgeyB2b2x1bWU6IDAuNzUgfSk7XG4gIH1cblxuICBwdWJsaWMgcGxheUZhbmZhcmUoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnZmFuZmFyZScsIHsgdm9sdW1lOiAwLjkgfSk7XG4gIH1cblxuICBwdWJsaWMgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5tZ3IuaXNNdXRlZCgpO1xuICB9XG5cbiAgcHVibGljIHRvZ2dsZU11dGUoKTogYm9vbGVhbiB7XG4gICAgdGhpcy5tZ3IudG9nZ2xlTXV0ZSgpO1xuICAgIGlmICghdGhpcy5tZ3IuaXNNdXRlZCgpICYmIHRoaXMuYmdtV2FudGVkICYmIHRoaXMubG9hZGVkKSB7XG4gICAgICB0aGlzLm1nci5wbGF5QmdtKCdiZ20nLCB7IGxvb3A6IHRydWUsIHZvbHVtZTogMC4zNiwgZmFkZU1zOiAzMDAgfSk7XG4gICAgfVxuICAgIHJldHVybiB0aGlzLm1nci5pc011dGVkKCk7XG4gIH1cbn1cbiIsICIvKipcbiAqIFJlbGlhYmxlIEphcGFuZXNlIHZvaWNlIHJlYWRlciB1c2luZyBXZWIgU3BlZWNoIEFQSSAoc3BlZWNoU3ludGhlc2lzLCBqYS1KUCkuXG4gKlxuICogTWl0aWdhdGVzIHdlbGwta25vd24gYnJvd3NlciBzcGVlY2hTeW50aGVzaXMgYnVnczpcbiAqIDEuIEtlZXBzIHN0cm9uZyByZWZlcmVuY2VzIHRvIGFjdGl2ZSB1dHRlcmFuY2VzIHNvIEdDIG5ldmVyIGtpbGxzIHRoZW0gbWlkLXNwZWVjaC5cbiAqIDIuIENhbmNlbHMgY2xlYW5seSBhbmQgd2FpdHMgYSBicmllZiB0aWNrIGJlZm9yZSBzcGVha2luZyB0byBwcmV2ZW50IENocm9tZS9TYWZhcmlcbiAqICAgIGNhbmNlbC10aGVuLXNwZWFrIHJhY2UgZHJvcHMuXG4gKiAzLiBSdW5zIGEgcGVyaW9kaWMgcmVzdW1lKCkga2VlcC1hbGl2ZSB0byBwcmV2ZW50IENocm9tZSdzIHNpbGVudCBwYXVzZSBoYW5nLlxuICogNC4gUnVucyBhIHN0YXJ0LWRldGVjdGlvbiByZXRyeSBhbmQgbGVuZ3RoLWJhc2VkIGNvbXBsZXRpb24gd2F0Y2hkb2cgc28gY2FsbGJhY2tzXG4gKiAgICBhbmQgZ2FtZS9VSSBzdGF0ZSBuZXZlciBzdGFsbCBldmVuIGlmIG9uZW5kL29uZXJyb3IgZmFpbHMgdG8gZmlyZS5cbiAqIDUuIFByZWZlcnMgbG9jYWwgamEtSlAgdm9pY2VzIG92ZXIgY2xvdWQgdm9pY2VzIHRoYXQgY2FuIHN0YWxsIG9mZmxpbmUuXG4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgU3BlYWtPcHRpb25zIHtcbiAgcmF0ZT86IG51bWJlcjtcbiAgcGl0Y2g/OiBudW1iZXI7XG4gIHRhZz86IHN0cmluZztcbiAgb25GaW5pc2g/OiAoKSA9PiB2b2lkO1xufVxuXG5leHBvcnQgY2xhc3MgS2FydXRhU3BlZWNoIHtcbiAgcHJpdmF0ZSBlbmFibGVkID0gdHJ1ZTtcbiAgcHJpdmF0ZSBqYVZvaWNlOiBTcGVlY2hTeW50aGVzaXNWb2ljZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIHN1cHBvcnRlZCA9IGZhbHNlO1xuICBwcml2YXRlIHVubG9ja2VkID0gZmFsc2U7XG5cbiAgLy8gU3Ryb25nIHJlZmVyZW5jZSAmIEdDIGd1YXJkIGZvciBhY3RpdmUgdXR0ZXJhbmNlc1xuICBwcml2YXRlIGFjdGl2ZVV0dGVyYW5jZTogU3BlZWNoU3ludGhlc2lzVXR0ZXJhbmNlIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgZ2NHdWFyZCA9IG5ldyBTZXQ8U3BlZWNoU3ludGhlc2lzVXR0ZXJhbmNlPigpO1xuXG4gIHByaXZhdGUgc3BlYWtUb2tlbiA9IDA7XG4gIHByaXZhdGUgY3VycmVudFRhZzogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgc3BlYWtpbmcgPSBmYWxzZTtcbiAgcHJpdmF0ZSBhY3RpdmVGaW5pc2hDYjogKCgpID0+IHZvaWQpIHwgbnVsbCA9IG51bGw7XG5cbiAgcHJpdmF0ZSBkZWxheVRpbWVyOiBudW1iZXIgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBzdGFydFdhdGNoZG9nVGltZXI6IG51bWJlciB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGtlZXBBbGl2ZVRpbWVyOiBudW1iZXIgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBjb21wbGV0aW9uV2F0Y2hkb2dUaW1lcjogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgdGhpcy5zdXBwb3J0ZWQgPSB0eXBlb2Ygd2luZG93ICE9PSAndW5kZWZpbmVkJyAmJiAnc3BlZWNoU3ludGhlc2lzJyBpbiB3aW5kb3c7XG4gICAgaWYgKHRoaXMuc3VwcG9ydGVkKSB7XG4gICAgICB0aGlzLnBpY2tWb2ljZSgpO1xuICAgICAgd2luZG93LnNwZWVjaFN5bnRoZXNpcy5hZGRFdmVudExpc3RlbmVyPy4oJ3ZvaWNlc2NoYW5nZWQnLCAoKSA9PiB7XG4gICAgICAgIHRoaXMucGlja1ZvaWNlKCk7XG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBpY2tWb2ljZSgpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMuc3VwcG9ydGVkKSByZXR1cm47XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHZvaWNlcyA9IHdpbmRvdy5zcGVlY2hTeW50aGVzaXMuZ2V0Vm9pY2VzKCk7XG4gICAgICBpZiAoIXZvaWNlcyB8fCB2b2ljZXMubGVuZ3RoID09PSAwKSByZXR1cm47XG4gICAgICBjb25zdCBpc0phSnAgPSAodjogU3BlZWNoU3ludGhlc2lzVm9pY2UpID0+IHYubGFuZy50b0xvd2VyQ2FzZSgpLnJlcGxhY2UoJ18nLCAnLScpID09PSAnamEtanAnO1xuICAgICAgY29uc3QgaXNKYSA9ICh2OiBTcGVlY2hTeW50aGVzaXNWb2ljZSkgPT4gdi5sYW5nLnRvTG93ZXJDYXNlKCkuc3RhcnRzV2l0aCgnamEnKTtcblxuICAgICAgLy8gUHJlZmVyIGxvY2FsU2VydmljZSBqYS1KUCB2b2ljZXMgZmlyc3QgKHJlbGlhYmxlIG9mZmxpbmUgJiBsb3cgbGF0ZW5jeSlcbiAgICAgIHRoaXMuamFWb2ljZSA9XG4gICAgICAgIHZvaWNlcy5maW5kKCh2KSA9PiBpc0phSnAodikgJiYgdi5sb2NhbFNlcnZpY2UpID8/XG4gICAgICAgIHZvaWNlcy5maW5kKCh2KSA9PiBpc0phKHYpICYmIHYubG9jYWxTZXJ2aWNlKSA/P1xuICAgICAgICB2b2ljZXMuZmluZCgodikgPT4gaXNKYUpwKHYpKSA/P1xuICAgICAgICB2b2ljZXMuZmluZCgodikgPT4gaXNKYSh2KSkgPz9cbiAgICAgICAgbnVsbDtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHRoaXMuamFWb2ljZSA9IG51bGw7XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIENhbGwgaW5zaWRlIGEgdXNlciBnZXN0dXJlIChjbGljay90YXApIHRvIHdha2UgdXAgaU9TL0Nocm9tZSBzcGVlY2hTeW50aGVzaXNcbiAgICogYW5kIHJlZnJlc2ggYXZhaWxhYmxlIEphcGFuZXNlIHZvaWNlcy5cbiAgICovXG4gIHB1YmxpYyB1bmxvY2soKTogdm9pZCB7XG4gICAgaWYgKCF0aGlzLnN1cHBvcnRlZCkgcmV0dXJuO1xuICAgIHRoaXMucGlja1ZvaWNlKCk7XG4gICAgdHJ5IHtcbiAgICAgIGlmICh3aW5kb3cuc3BlZWNoU3ludGhlc2lzLnBhdXNlZCkge1xuICAgICAgICB3aW5kb3cuc3BlZWNoU3ludGhlc2lzLnJlc3VtZSgpO1xuICAgICAgfVxuICAgICAgaWYgKCF0aGlzLnVubG9ja2VkKSB7XG4gICAgICAgIHRoaXMudW5sb2NrZWQgPSB0cnVlO1xuICAgICAgICAvLyBQcmltZSB0aGUgZW5naW5lIGdlbnRseSBvbiBpT1MvQ2hyb21lIHdpdGhvdXQgYXVkaWJsZSBvdXRwdXRcbiAgICAgICAgaWYgKCF3aW5kb3cuc3BlZWNoU3ludGhlc2lzLnNwZWFraW5nICYmICF3aW5kb3cuc3BlZWNoU3ludGhlc2lzLnBlbmRpbmcpIHtcbiAgICAgICAgICBjb25zdCBwcmltZXIgPSBuZXcgU3BlZWNoU3ludGhlc2lzVXR0ZXJhbmNlKCcnKTtcbiAgICAgICAgICBwcmltZXIubGFuZyA9ICdqYS1KUCc7XG4gICAgICAgICAgcHJpbWVyLnZvbHVtZSA9IDA7XG4gICAgICAgICAgaWYgKHRoaXMuamFWb2ljZSkgcHJpbWVyLnZvaWNlID0gdGhpcy5qYVZvaWNlO1xuICAgICAgICAgIHdpbmRvdy5zcGVlY2hTeW50aGVzaXMuc3BlYWsocHJpbWVyKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gSWdub3JlIGJyb3dzZXIgdW5sb2NrIHJlc3RyaWN0aW9uc1xuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBpc0VuYWJsZWQoKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMuZW5hYmxlZDtcbiAgfVxuXG4gIHB1YmxpYyBpc1NwZWFraW5nKCk6IGJvb2xlYW4ge1xuICAgIHJldHVybiB0aGlzLnNwZWFraW5nO1xuICB9XG5cbiAgcHVibGljIGdldEN1cnJlbnRUYWcoKTogc3RyaW5nIHwgbnVsbCB7XG4gICAgcmV0dXJuIHRoaXMuc3BlYWtpbmcgPyB0aGlzLmN1cnJlbnRUYWcgOiBudWxsO1xuICB9XG5cbiAgcHVibGljIHNldEVuYWJsZWQoZW5hYmxlZDogYm9vbGVhbik6IHZvaWQge1xuICAgIHRoaXMuZW5hYmxlZCA9IGVuYWJsZWQ7XG4gICAgaWYgKCFlbmFibGVkKSB7XG4gICAgICB0aGlzLmNhbmNlbCgpO1xuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyB0b2dnbGUoKTogYm9vbGVhbiB7XG4gICAgdGhpcy5zZXRFbmFibGVkKCF0aGlzLmVuYWJsZWQpO1xuICAgIGlmICh0aGlzLmVuYWJsZWQpIHtcbiAgICAgIHRoaXMudW5sb2NrKCk7XG4gICAgfVxuICAgIHJldHVybiB0aGlzLmVuYWJsZWQ7XG4gIH1cblxuICBwcml2YXRlIGNsZWFyVGltZXJzKCk6IHZvaWQge1xuICAgIGlmICh0aGlzLmRlbGF5VGltZXIgIT09IG51bGwpIHtcbiAgICAgIHdpbmRvdy5jbGVhclRpbWVvdXQodGhpcy5kZWxheVRpbWVyKTtcbiAgICAgIHRoaXMuZGVsYXlUaW1lciA9IG51bGw7XG4gICAgfVxuICAgIGlmICh0aGlzLnN0YXJ0V2F0Y2hkb2dUaW1lciAhPT0gbnVsbCkge1xuICAgICAgd2luZG93LmNsZWFyVGltZW91dCh0aGlzLnN0YXJ0V2F0Y2hkb2dUaW1lcik7XG4gICAgICB0aGlzLnN0YXJ0V2F0Y2hkb2dUaW1lciA9IG51bGw7XG4gICAgfVxuICAgIGlmICh0aGlzLmtlZXBBbGl2ZVRpbWVyICE9PSBudWxsKSB7XG4gICAgICB3aW5kb3cuY2xlYXJJbnRlcnZhbCh0aGlzLmtlZXBBbGl2ZVRpbWVyKTtcbiAgICAgIHRoaXMua2VlcEFsaXZlVGltZXIgPSBudWxsO1xuICAgIH1cbiAgICBpZiAodGhpcy5jb21wbGV0aW9uV2F0Y2hkb2dUaW1lciAhPT0gbnVsbCkge1xuICAgICAgd2luZG93LmNsZWFyVGltZW91dCh0aGlzLmNvbXBsZXRpb25XYXRjaGRvZ1RpbWVyKTtcbiAgICAgIHRoaXMuY29tcGxldGlvbldhdGNoZG9nVGltZXIgPSBudWxsO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgZmluYWxpemVTcGVlY2godG9rZW46IG51bWJlciwgaW52b2tlQ2FsbGJhY2s6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBpZiAodG9rZW4gIT09IHRoaXMuc3BlYWtUb2tlbikgcmV0dXJuO1xuICAgIHRoaXMuY2xlYXJUaW1lcnMoKTtcbiAgICBpZiAodGhpcy5hY3RpdmVVdHRlcmFuY2UpIHtcbiAgICAgIHRoaXMuZ2NHdWFyZC5kZWxldGUodGhpcy5hY3RpdmVVdHRlcmFuY2UpO1xuICAgICAgdGhpcy5hY3RpdmVVdHRlcmFuY2UgPSBudWxsO1xuICAgIH1cbiAgICB0aGlzLnNwZWFraW5nID0gZmFsc2U7XG4gICAgdGhpcy5jdXJyZW50VGFnID0gbnVsbDtcbiAgICBjb25zdCBjYiA9IHRoaXMuYWN0aXZlRmluaXNoQ2I7XG4gICAgdGhpcy5hY3RpdmVGaW5pc2hDYiA9IG51bGw7XG4gICAgaWYgKGludm9rZUNhbGxiYWNrICYmIGNiKSB7XG4gICAgICB0cnkge1xuICAgICAgICBjYigpO1xuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIC8vIE5ldmVyIGFsbG93IFVJIGNhbGxiYWNrIGVycm9ycyB0byBicmVhayBzcGVlY2ggY2xlYW51cFxuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBjYW5jZWwoKTogdm9pZCB7XG4gICAgdGhpcy5zcGVha1Rva2VuICs9IDE7XG4gICAgdGhpcy5jbGVhclRpbWVycygpO1xuICAgIGlmICh0aGlzLmFjdGl2ZVV0dGVyYW5jZSkge1xuICAgICAgdGhpcy5nY0d1YXJkLmRlbGV0ZSh0aGlzLmFjdGl2ZVV0dGVyYW5jZSk7XG4gICAgICB0aGlzLmFjdGl2ZVV0dGVyYW5jZSA9IG51bGw7XG4gICAgfVxuICAgIHRoaXMuc3BlYWtpbmcgPSBmYWxzZTtcbiAgICB0aGlzLmN1cnJlbnRUYWcgPSBudWxsO1xuICAgIGNvbnN0IGNiID0gdGhpcy5hY3RpdmVGaW5pc2hDYjtcbiAgICB0aGlzLmFjdGl2ZUZpbmlzaENiID0gbnVsbDtcblxuICAgIGlmICh0aGlzLnN1cHBvcnRlZCkge1xuICAgICAgdHJ5IHtcbiAgICAgICAgd2luZG93LnNwZWVjaFN5bnRoZXNpcy5jYW5jZWwoKTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICAvLyBJZ25vcmUgc3ludGhlc2lzIGNhbmNlbCBlcnJvcnMgaW4gcmVzdHJpY3RlZCBicm93c2Vyc1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoY2IpIHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNiKCk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgLy8gSWdub3JlIGNhbGxiYWNrIGVycm9yc1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBzcGVhayh0ZXh0OiBzdHJpbmcsIHJhdGVPck9wdHM6IG51bWJlciB8IFNwZWFrT3B0aW9ucyA9IDAuOTIsIHBpdGNoQXJnID0gMS4wKTogdm9pZCB7XG4gICAgY29uc3Qgb3B0czogU3BlYWtPcHRpb25zID1cbiAgICAgIHR5cGVvZiByYXRlT3JPcHRzID09PSAnbnVtYmVyJ1xuICAgICAgICA/IHsgcmF0ZTogcmF0ZU9yT3B0cywgcGl0Y2g6IHBpdGNoQXJnIH1cbiAgICAgICAgOiByYXRlT3JPcHRzO1xuICAgIGNvbnN0IHJhdGUgPSBvcHRzLnJhdGUgPz8gMC45MjtcbiAgICBjb25zdCBwaXRjaCA9IG9wdHMucGl0Y2ggPz8gMS4wO1xuICAgIGNvbnN0IHRhZyA9IG9wdHMudGFnID8/IG51bGw7XG4gICAgY29uc3Qgb25GaW5pc2ggPSBvcHRzLm9uRmluaXNoID8/IG51bGw7XG5cbiAgICBjb25zdCBjbGVhblRleHQgPSB0ZXh0LnRyaW0oKTtcbiAgICBpZiAoIXRoaXMuZW5hYmxlZCB8fCAhdGhpcy5zdXBwb3J0ZWQgfHwgIWNsZWFuVGV4dCkge1xuICAgICAgaWYgKG9uRmluaXNoKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgb25GaW5pc2goKTtcbiAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgLy8gSWdub3JlXG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICAvLyBDYW5jZWwgYW55IHByZXZpb3VzIHV0dGVyYW5jZSBjbGVhbmx5IGFuZCBhZHZhbmNlIHRva2VuXG4gICAgdGhpcy5jYW5jZWwoKTtcbiAgICBjb25zdCB0b2tlbiA9ICsrdGhpcy5zcGVha1Rva2VuO1xuICAgIHRoaXMuc3BlYWtpbmcgPSB0cnVlO1xuICAgIHRoaXMuY3VycmVudFRhZyA9IHRhZztcbiAgICB0aGlzLmFjdGl2ZUZpbmlzaENiID0gb25GaW5pc2g7XG5cbiAgICBpZiAoIXRoaXMuamFWb2ljZSkge1xuICAgICAgdGhpcy5waWNrVm9pY2UoKTtcbiAgICB9XG5cbiAgICAvLyBTaG9ydCBkZWxheSBhZnRlciBjYW5jZWwoKSBhdm9pZHMgQ2hyb21lL1NhZmFyaSBkcm9wcGluZyB0aGUgbmV4dCB1dHRlcmFuY2VcbiAgICB0aGlzLmRlbGF5VGltZXIgPSB3aW5kb3cuc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICB0aGlzLmRlbGF5VGltZXIgPSBudWxsO1xuICAgICAgaWYgKHRva2VuICE9PSB0aGlzLnNwZWFrVG9rZW4gfHwgIXRoaXMuZW5hYmxlZCkgcmV0dXJuO1xuICAgICAgdGhpcy5kaXNwYXRjaFV0dGVyYW5jZShjbGVhblRleHQsIHJhdGUsIHBpdGNoLCB0b2tlbiwgMCk7XG4gICAgfSwgNTUpO1xuICB9XG5cbiAgcHJpdmF0ZSBkaXNwYXRjaFV0dGVyYW5jZShcbiAgICB0ZXh0OiBzdHJpbmcsXG4gICAgcmF0ZTogbnVtYmVyLFxuICAgIHBpdGNoOiBudW1iZXIsXG4gICAgdG9rZW46IG51bWJlcixcbiAgICBhdHRlbXB0OiBudW1iZXIsXG4gICk6IHZvaWQge1xuICAgIGlmICh0b2tlbiAhPT0gdGhpcy5zcGVha1Rva2VuIHx8ICF0aGlzLmVuYWJsZWQgfHwgIXRoaXMuc3VwcG9ydGVkKSByZXR1cm47XG5cbiAgICB0cnkge1xuICAgICAgY29uc3Qgc3ludGggPSB3aW5kb3cuc3BlZWNoU3ludGhlc2lzO1xuICAgICAgaWYgKHN5bnRoLnBhdXNlZCkge1xuICAgICAgICBzeW50aC5yZXN1bWUoKTtcbiAgICAgIH1cblxuICAgICAgY29uc3QgdXR0ZXIgPSBuZXcgU3BlZWNoU3ludGhlc2lzVXR0ZXJhbmNlKHRleHQpO1xuICAgICAgdXR0ZXIubGFuZyA9ICdqYS1KUCc7XG4gICAgICBpZiAodGhpcy5qYVZvaWNlKSB7XG4gICAgICAgIHV0dGVyLnZvaWNlID0gdGhpcy5qYVZvaWNlO1xuICAgICAgfVxuICAgICAgdXR0ZXIucmF0ZSA9IHJhdGU7XG4gICAgICB1dHRlci5waXRjaCA9IHBpdGNoO1xuICAgICAgdXR0ZXIudm9sdW1lID0gMC45NjtcblxuICAgICAgLy8gUmV0YWluIHN0cm9uZyByZWZlcmVuY2VzIHRvIHByZXZlbnQgQ2hyb21lL1NhZmFyaSBHQyBidWdcbiAgICAgIHRoaXMuYWN0aXZlVXR0ZXJhbmNlID0gdXR0ZXI7XG4gICAgICB0aGlzLmdjR3VhcmQuYWRkKHV0dGVyKTtcblxuICAgICAgbGV0IHN0YXJ0ZWQgPSBmYWxzZTtcblxuICAgICAgdXR0ZXIub25zdGFydCA9ICgpID0+IHtcbiAgICAgICAgaWYgKHRva2VuICE9PSB0aGlzLnNwZWFrVG9rZW4pIHJldHVybjtcbiAgICAgICAgc3RhcnRlZCA9IHRydWU7XG4gICAgICAgIGlmICh0aGlzLnN0YXJ0V2F0Y2hkb2dUaW1lciAhPT0gbnVsbCkge1xuICAgICAgICAgIHdpbmRvdy5jbGVhclRpbWVvdXQodGhpcy5zdGFydFdhdGNoZG9nVGltZXIpO1xuICAgICAgICAgIHRoaXMuc3RhcnRXYXRjaGRvZ1RpbWVyID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgfTtcblxuICAgICAgdXR0ZXIub25lbmQgPSAoKSA9PiB7XG4gICAgICAgIHRoaXMuZ2NHdWFyZC5kZWxldGUodXR0ZXIpO1xuICAgICAgICB0aGlzLmZpbmFsaXplU3BlZWNoKHRva2VuLCB0cnVlKTtcbiAgICAgIH07XG5cbiAgICAgIHV0dGVyLm9uZXJyb3IgPSAoZXYpID0+IHtcbiAgICAgICAgdGhpcy5nY0d1YXJkLmRlbGV0ZSh1dHRlcik7XG4gICAgICAgIC8vICdjYW5jZWxlZCcgLyAnaW50ZXJydXB0ZWQnIGFyZSBleHBlY3RlZCB3aGVuIGEgbmV3ZXIgc3BlYWsoKSBjYW5jZWxzIHRoaXMgb25lXG4gICAgICAgIGNvbnN0IGVyckNvZGUgPSAoZXYgYXMgU3BlZWNoU3ludGhlc2lzRXJyb3JFdmVudCk/LmVycm9yO1xuICAgICAgICBpZiAodG9rZW4gIT09IHRoaXMuc3BlYWtUb2tlbikgcmV0dXJuO1xuICAgICAgICBpZiAoZXJyQ29kZSAhPT0gJ2NhbmNlbGVkJyAmJiBlcnJDb2RlICE9PSAnaW50ZXJydXB0ZWQnICYmIGF0dGVtcHQgPCAxKSB7XG4gICAgICAgICAgLy8gUmV0cnkgb25jZSB3aXRob3V0IGV4cGxpY2l0IHZvaWNlIGluIGNhc2UgYSBzcGVjaWZpYyB2b2ljZSBmYWlsZWRcbiAgICAgICAgICB0aGlzLmphVm9pY2UgPSBudWxsO1xuICAgICAgICAgIHRoaXMuY2xlYXJUaW1lcnMoKTtcbiAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgc3ludGguY2FuY2VsKCk7XG4gICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAvLyBJZ25vcmVcbiAgICAgICAgICB9XG4gICAgICAgICAgdGhpcy5kZWxheVRpbWVyID0gd2luZG93LnNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgICAgICAgdGhpcy5kZWxheVRpbWVyID0gbnVsbDtcbiAgICAgICAgICAgIHRoaXMuZGlzcGF0Y2hVdHRlcmFuY2UodGV4dCwgcmF0ZSwgcGl0Y2gsIHRva2VuLCBhdHRlbXB0ICsgMSk7XG4gICAgICAgICAgfSwgODApO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLmZpbmFsaXplU3BlZWNoKHRva2VuLCB0cnVlKTtcbiAgICAgIH07XG5cbiAgICAgIHN5bnRoLnNwZWFrKHV0dGVyKTtcbiAgICAgIC8vIEV4dHJhIHJlc3VtZSBudWRnZSBmb3IgQ2hyb21lL0FuZHJvaWQgV2ViVmlldyB3aGVyZSBxdWV1ZSBzdGFydHMgcGF1c2VkXG4gICAgICBpZiAoc3ludGgucGF1c2VkKSB7XG4gICAgICAgIHN5bnRoLnJlc3VtZSgpO1xuICAgICAgfVxuXG4gICAgICAvLyBTdGFydCB3YXRjaGRvZzogaWYgb25zdGFydCBuZXZlciBmaXJlcyB3aXRoaW4gMS4zcywgbnVkZ2UgcmVzdW1lIG9yIHJldHJ5IG9uY2VcbiAgICAgIHRoaXMuc3RhcnRXYXRjaGRvZ1RpbWVyID0gd2luZG93LnNldFRpbWVvdXQoKCkgPT4ge1xuICAgICAgICB0aGlzLnN0YXJ0V2F0Y2hkb2dUaW1lciA9IG51bGw7XG4gICAgICAgIGlmICh0b2tlbiAhPT0gdGhpcy5zcGVha1Rva2VuIHx8IHN0YXJ0ZWQgfHwgIXRoaXMuZW5hYmxlZCkgcmV0dXJuO1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGlmIChzeW50aC5wYXVzZWQpIHtcbiAgICAgICAgICAgIHN5bnRoLnJlc3VtZSgpO1xuICAgICAgICAgIH1cbiAgICAgICAgICBpZiAoIXN5bnRoLnNwZWFraW5nICYmIGF0dGVtcHQgPCAxKSB7XG4gICAgICAgICAgICBzeW50aC5jYW5jZWwoKTtcbiAgICAgICAgICAgIHRoaXMuZGVsYXlUaW1lciA9IHdpbmRvdy5zZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgICAgICAgICAgdGhpcy5kZWxheVRpbWVyID0gbnVsbDtcbiAgICAgICAgICAgICAgdGhpcy5kaXNwYXRjaFV0dGVyYW5jZSh0ZXh0LCByYXRlLCBwaXRjaCwgdG9rZW4sIGF0dGVtcHQgKyAxKTtcbiAgICAgICAgICAgIH0sIDgwKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIC8vIElnbm9yZVxuICAgICAgICB9XG4gICAgICB9LCAxMzAwKTtcblxuICAgICAgLy8gQ2hyb21lIDE1LXNlY29uZCBwYXVzZSBrZWVwLWFsaXZlIGhlYXJ0YmVhdFxuICAgICAgdGhpcy5rZWVwQWxpdmVUaW1lciA9IHdpbmRvdy5zZXRJbnRlcnZhbCgoKSA9PiB7XG4gICAgICAgIGlmICh0b2tlbiAhPT0gdGhpcy5zcGVha1Rva2VuKSB7XG4gICAgICAgICAgdGhpcy5jbGVhclRpbWVycygpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICB0cnkge1xuICAgICAgICAgIGlmIChzeW50aC5wYXVzZWQpIHtcbiAgICAgICAgICAgIHN5bnRoLnJlc3VtZSgpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgLy8gSWdub3JlXG4gICAgICAgIH1cbiAgICAgIH0sIDI0MDApO1xuXG4gICAgICAvLyBDb21wbGV0aW9uIGZhbGxiYWNrIHdhdGNoZG9nIGJhc2VkIG9uIEphcGFuZXNlIGNoYXJhY3RlciBjb3VudCArIHJhdGVcbiAgICAgIGNvbnN0IGV4cGVjdGVkTXMgPSBNYXRoLmNlaWwoKHRleHQubGVuZ3RoIC8gTWF0aC5tYXgoMi4yLCByYXRlICogMy44KSkgKiAxMDAwKTtcbiAgICAgIGNvbnN0IG1heFdhaXRNcyA9IE1hdGgubWF4KDU1MDAsIGV4cGVjdGVkTXMgKyA0NTAwKTtcbiAgICAgIHRoaXMuY29tcGxldGlvbldhdGNoZG9nVGltZXIgPSB3aW5kb3cuc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICAgIGlmICh0b2tlbiAhPT0gdGhpcy5zcGVha1Rva2VuKSByZXR1cm47XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgaWYgKHN5bnRoLnNwZWFraW5nIHx8IHN5bnRoLnBlbmRpbmcpIHtcbiAgICAgICAgICAgIHN5bnRoLmNhbmNlbCgpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgLy8gSWdub3JlXG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5maW5hbGl6ZVNwZWVjaCh0b2tlbiwgdHJ1ZSk7XG4gICAgICB9LCBtYXhXYWl0TXMpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgdGhpcy5maW5hbGl6ZVNwZWVjaCh0b2tlbiwgdHJ1ZSk7XG4gICAgfVxuICB9XG5cbiAgLyoqXG4gICAqIFNwZWFrIHRoZSBmdWxsIHBvZW0gKGthbWktbm8ta3UgdGhlbiBwYXVzZSB0aGVuIHNoaW1vLW5vLWt1KSBhdCBrYXJ1dGEgY2hhbnRpbmcgcGFjZS5cbiAgICovXG4gIHB1YmxpYyByZWFkUG9lbShrYW1pUmVhZGluZzogc3RyaW5nLCBzaGltb1JlYWRpbmc6IHN0cmluZywgb3B0cz86IFBpY2s8U3BlYWtPcHRpb25zLCAndGFnJyB8ICdvbkZpbmlzaCc+KTogdm9pZCB7XG4gICAgdGhpcy5zcGVhayhgJHtrYW1pUmVhZGluZ31cdTMwMDEke3NoaW1vUmVhZGluZ31gLCB7XG4gICAgICByYXRlOiAwLjg2LFxuICAgICAgcGl0Y2g6IDEuMDIsXG4gICAgICB0YWc6IG9wdHM/LnRhZyxcbiAgICAgIG9uRmluaXNoOiBvcHRzPy5vbkZpbmlzaCxcbiAgICB9KTtcbiAgfVxuXG4gIC8qKlxuICAgKiBTcGVhayB0aGUgMm5kIGhhbGYgKFx1NEUwQlx1MzA2RVx1NTNFNSkgYW5kIGNlbGVicmF0b3J5IHdpbm5lciBjYWxsb3V0IG9uIGNhcHR1cmUuXG4gICAqL1xuICBwdWJsaWMgc3BlYWtDYXB0dXJlQ2FsbG91dChzaGltb1JlYWRpbmc6IHN0cmluZywgd2lubmVyTmFtZTogc3RyaW5nLCBpc1BsYXllcjogYm9vbGVhbik6IHZvaWQge1xuICAgIGNvbnN0IHN1ZmZpeCA9IGlzUGxheWVyID8gYFx1RkYwMVx1MzA0QVx1ODk4Qlx1NEU4Qlx1MzAwMSR7d2lubmVyTmFtZX1cdTMwNkVcdTczNzJcdTVGOTdcdUZGMDFgIDogYFx1RkYwMSR7d2lubmVyTmFtZX1cdTMwNENcdTUzRDZcdTMwOEFcdTMwN0VcdTMwNTdcdTMwNUZcdUZGMDFgO1xuICAgIHRoaXMuc3BlYWsoYCR7c2hpbW9SZWFkaW5nfSR7c3VmZml4fWAsIHsgcmF0ZTogMS4wNCwgcGl0Y2g6IDEuMDggfSk7XG4gIH1cbn1cbiIsICJpbXBvcnQgUGhhc2VyIGZyb20gJ3BoYXNlcic7XG5pbXBvcnQgeyBIWUFLVU5JTl9JU1NIVSwgY29tcHV0ZUR5bmFtaWNLaW1hcmlqaUxlbiB9IGZyb20gJy4vcG9lbXMnO1xuaW1wb3J0IHR5cGUgeyBLYXJ1dGFBdWRpbyB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHR5cGUgeyBLYXJ1dGFTcGVlY2ggfSBmcm9tICcuL3NwZWVjaCc7XG5pbXBvcnQgdHlwZSB7XG4gIERpZmZpY3VsdHksXG4gIEV4cHJlc3Npb25JbmRleCxcbiAgR2FtZUhhbmRsZVN0YXRlLFxuICBQYXJ0aWNpcGFudElkLFxuICBQYXJ0aWNpcGFudFN0YXRlLFxuICBQb2VtLFxuICBTY3JlZW5Nb2RlLFxufSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGludGVyZmFjZSBVSUhvb2tzIHtcbiAgb25TY3JlZW5DaGFuZ2U6IChzY3JlZW46IFNjcmVlbk1vZGUpID0+IHZvaWQ7XG4gIG9uSHVkVXBkYXRlOiAocmVtYWluaW5nOiBudW1iZXIsIHRvdGFsOiBudW1iZXIsIGRpZmZpY3VsdHk6IERpZmZpY3VsdHkpID0+IHZvaWQ7XG4gIG9uWW9taWZ1ZGFVcGRhdGU6IChcbiAgICB0YWc6IHN0cmluZyxcbiAgICBraW1hcmlqaVRleHQ6IHN0cmluZyxcbiAgICByZXN0VGV4dDogc3RyaW5nLFxuICAgIHN1Yjogc3RyaW5nLFxuICAgIGNhcHR1cmVkOiBib29sZWFuLFxuICAgIGFydEluZGV4PzogbnVtYmVyIHwgbnVsbCxcbiAgICBnb3JvPzogeyB0ZXh0OiBzdHJpbmc7IHJlYWRpbmc/OiBzdHJpbmc7IGtpbWFyaWppOiBzdHJpbmcgfSB8IG51bGwsXG4gICkgPT4gdm9pZDtcbiAgb25NYXRjaEVuZDogKHJhbmtpbmdzOiBQYXJ0aWNpcGFudFN0YXRlW10sIGRpZmZpY3VsdHk6IERpZmZpY3VsdHkpID0+IHZvaWQ7XG59XG5cbmludGVyZmFjZSBDYXJkRW50aXR5IHtcbiAgcG9lbTogUG9lbTtcbiAgc2xvdEluZGV4OiBudW1iZXI7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICB0YWtlbjogYm9vbGVhbjtcbiAgaG92ZXJlZDogYm9vbGVhbjtcbiAgaG92ZXJBbW91bnQ6IG51bWJlcjtcbiAgYmFzZVg6IG51bWJlcjtcbiAgYmFzZVk6IG51bWJlcjtcbiAgYmFzZVNjYWxlOiBudW1iZXI7XG4gIGJhc2VBbmdsZTogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgQ3B1V2lkZ2V0IHtcbiAgaWQ6IEV4Y2x1ZGU8UGFydGljaXBhbnRJZCwgJ3BsYXllcic+O1xuICBjb250YWluZXI6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHJpbmc6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcG9ydHJhaXQ6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGU7XG4gIG5hbWVQbGF0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBuYW1lVGV4dDogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHNjb3JlVGV4dDogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIGJ1YmJsZUNvbnRhaW5lcjogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgYnViYmxlQmc6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgYnViYmxlVGV4dDogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIGJhc2VYOiBudW1iZXI7XG4gIGJhc2VZOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBDcHVQbGFuIHtcbiAgaWQ6IEV4Y2x1ZGU8UGFydGljaXBhbnRJZCwgJ3BsYXllcic+O1xuICB0cmlnZ2VyRWxhcHNlZDogbnVtYmVyO1xuICB3aWxsRm91bDogYm9vbGVhbjtcbiAgZm91bEVsYXBzZWQ6IG51bWJlcjtcbiAgZm91bGVkVGhpc1JvdW5kOiBib29sZWFuO1xufVxuXG5pbnRlcmZhY2UgUGV0YWxQYXJ0aWNsZSB7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICB2Um90OiBudW1iZXI7XG4gIHN3YXlQaGFzZTogbnVtYmVyO1xuICBzd2F5QW1wOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBCdXJzdFBhcnRpY2xlIHtcbiAgc3ByaXRlOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIGFjdGl2ZTogYm9vbGVhbjtcbiAgdng6IG51bWJlcjtcbiAgdnk6IG51bWJlcjtcbiAgdlJvdDogbnVtYmVyO1xuICBsaWZlOiBudW1iZXI7XG4gIG1heExpZmU6IG51bWJlcjtcbiAgc3RhcnRTY2FsZTogbnVtYmVyO1xufVxuXG50eXBlIFJvdW5kUGhhc2UgPSAnaWRsZScgfCAnaW50cm8nIHwgJ3JlYWRpbmcnIHwgJ2NhcHR1cmVkJyB8ICdmaW5pc2hlZCc7XG5cbmNvbnN0IENBUkRTX1BFUl9NQVRDSCA9IDI0O1xuY29uc3QgQ0hBUlNfUEVSX1NFQyA9IDUuNDtcblxuLy8gU2luZ2xlIDEwMjR4MTAyNCBQb3dlci1vZi1Ud28gdGV4dHVyZSBhdGxhcyBwYWNraW5nIGFsbCAyNCBkZWFsdCBjYXJkcyArIGJha2VkIGRyb3Agc2hhZG93cy5cbi8vIFVzZXMgNE1CIFZSQU0gKDR4IGxlc3MgdGhhbiAyMDQ4eDIwNDgpLCBlbmFibGVzIFdlYkdMMSBoYXJkd2FyZSB0cmlsaW5lYXIgbWlwbWFwcywgYW5kIGRyYXdzIGFsbCAyNCBjYXJkcyBpbiAxIEdQVSBiYXRjaCFcbmNvbnN0IENBUkRfQVRMQVNfS0VZID0gJ2thcnV0YV9jYXJkc19hdGxhcyc7XG5jb25zdCBBVExBU19TSVpFID0gMTAyNDtcbmNvbnN0IEFUTEFTX0NPTFMgPSA2O1xuY29uc3QgQ0FSRF9XID0gMTY0O1xuY29uc3QgQ0FSRF9IID0gMjQwO1xuY29uc3QgU0hBRE9XX09YID0gNDtcbmNvbnN0IFNIQURPV19PWSA9IDU7XG5jb25zdCBDRUxMX1cgPSBDQVJEX1cgKyBTSEFET1dfT1ggKyAyOyAvLyAxNzBcbmNvbnN0IENFTExfSCA9IENBUkRfSCArIFNIQURPV19PWSArIDM7IC8vIDI0OFxuY29uc3QgU1RSSURFX1ggPSAxNzA7IC8vIDYgKiAxNzAgPSAxMDIwIDw9IDEwMjRcbmNvbnN0IFNUUklERV9ZID0gMjUwOyAvLyA0ICogMjUwID0gMTAwMCA8PSAxMDI0XG5cbi8vIFNpbmdsZSA1MTJ4MjU2IFBvd2VyLW9mLVR3byBVSSBzcHJpdGUgYXRsYXMgKHJlcGxhY2VzIGFsbCBHcmFwaGljcy9TaGFwZSBvYmplY3RzIHRvIHByZXZlbnQgV2ViR0wgYmF0Y2ggZmx1c2hlcylcbmNvbnN0IFVJX0FUTEFTX0tFWSA9ICdrYXJ1dGFfdWlfYXRsYXMnO1xuXG5jb25zdCBUSVRMRV9ERUNPUl9JTkRJQ0VTID0gWzAsIDEsIDgsIDE2LCA1NiwgNzYsIDk5XTtcblxuY29uc3QgQlVSU1RfUE9PTF9TSVpFID0gMjQ7XG5jb25zdCBBTUJJRU5UX1BFVEFMX0NPVU5UID0gNTtcblxuZXhwb3J0IGNsYXNzIEthcnV0YVNjZW5lIGV4dGVuZHMgUGhhc2VyLlNjZW5lIHtcbiAgcHJpdmF0ZSBhdWRpbyE6IEthcnV0YUF1ZGlvO1xuICBwcml2YXRlIHNwZWVjaCE6IEthcnV0YVNwZWVjaDtcbiAgcHJpdmF0ZSB1aUhvb2tzITogVUlIb29rcztcblxuICBwcml2YXRlIHNjcmVlbk1vZGU6IFNjcmVlbk1vZGUgPSAndGl0bGUnO1xuICBwcml2YXRlIGRpZmZpY3VsdHk6IERpZmZpY3VsdHkgPSAnbm9ybWFsJztcbiAgcHJpdmF0ZSByb3VuZFBoYXNlOiBSb3VuZFBoYXNlID0gJ2lkbGUnO1xuICBwcml2YXRlIHBhdXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIGlkbGVQZXRhbEFjYyA9IDA7XG5cbiAgcHJpdmF0ZSBiZ0ltYWdlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHBldGFsczogUGV0YWxQYXJ0aWNsZVtdID0gW107XG4gIHByaXZhdGUgYnVyc3RQb29sOiBCdXJzdFBhcnRpY2xlW10gPSBbXTtcbiAgcHJpdmF0ZSBoYW5kUG9vbDogUGFydGlhbDxSZWNvcmQ8UGFydGljaXBhbnRJZCwgUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlPj4gPSB7fTtcbiAgcHJpdmF0ZSBjYWxsb3V0UG9vbDogUGhhc2VyLkdhbWVPYmplY3RzLlRleHRbXSA9IFtdO1xuICBwcml2YXRlIGNhbGxvdXRDdXJzb3IgPSAwO1xuICBwcml2YXRlIGRlY29yQ2FyZHM6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZVtdID0gW107XG5cbiAgcHJpdmF0ZSBwYXJ0aWNpcGFudHMhOiBSZWNvcmQ8UGFydGljaXBhbnRJZCwgUGFydGljaXBhbnRTdGF0ZT47XG4gIHByaXZhdGUgY3B1V2lkZ2V0czogUGFydGlhbDxSZWNvcmQ8RXhjbHVkZTxQYXJ0aWNpcGFudElkLCAncGxheWVyJz4sIENwdVdpZGdldD4+ID0ge307XG4gIHByaXZhdGUgcGxheWVyQmFkZ2VDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHBsYXllckJhZGdlQmchOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgcGxheWVyU2NvcmVUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgcGxheWVyU3RhdHVzVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGxhc3RQbGF5ZXJTdGF0dXNTdHIgPSAnJztcbiAgcHJpdmF0ZSBwbGF5ZXJBbmNob3IgPSB7IHg6IDAsIHk6IDAgfTtcblxuICBwcml2YXRlIGNhcmRzOiBDYXJkRW50aXR5W10gPSBbXTtcbiAgcHJpdmF0ZSByZWFkaW5nUXVldWU6IFBvZW1bXSA9IFtdO1xuICBwcml2YXRlIHJvdW5kSW5kZXggPSAwO1xuICBwcml2YXRlIGN1cnJlbnRQb2VtOiBQb2VtIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgcGhhc2VUaW1lciA9IDA7XG4gIHByaXZhdGUgcmVhZGluZ0VsYXBzZWQgPSAwO1xuICBwcml2YXRlIGxhc3RSZXZlYWxlZENoYXJzID0gLTE7XG4gIHByaXZhdGUgY3B1UGxhbnM6IENwdVBsYW5bXSA9IFtdO1xuXG4gIHByaXZhdGUgcmVzaXplSGFuZGxlcj86IChnYW1lU2l6ZTogUGhhc2VyLlN0cnVjdHMuU2l6ZSkgPT4gdm9pZDtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICBzdXBlcignS2FydXRhU2NlbmUnKTtcbiAgfVxuXG4gIHB1YmxpYyBjb25maWd1cmUoYXVkaW86IEthcnV0YUF1ZGlvLCBzcGVlY2g6IEthcnV0YVNwZWVjaCwgdWlIb29rczogVUlIb29rcyk6IHZvaWQge1xuICAgIHRoaXMuYXVkaW8gPSBhdWRpbztcbiAgICB0aGlzLnNwZWVjaCA9IHNwZWVjaDtcbiAgICB0aGlzLnVpSG9va3MgPSB1aUhvb2tzO1xuICB9XG5cbiAgcHVibGljIHByZWxvYWQoKTogdm9pZCB7XG4gICAgdGhpcy5sb2FkLmltYWdlKCd0YXRhbWlfYXJlbmEnLCAnYXNzZXRzL2JhY2tncm91bmRzL3RhdGFtaV9hcmVuYS5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3RvcmlmdWRhX2Jhc2UnLCAnYXNzZXRzL3Nwcml0ZXMvdG9yaWZ1ZGFfYmFzZS5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2hhbmRfcmVhY2gnLCAnYXNzZXRzL3Nwcml0ZXMvaGFuZF9yZWFjaC5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3VtZV9ibG9zc29tJywgJ2Fzc2V0cy9zcHJpdGVzL3VtZV9ibG9zc29tLnBuZycpO1xuXG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdjcHVfa2l0c3VuZScsICdhc3NldHMvc3ByaXRlcy9jcHVfa2l0c3VuZV80eDEucG5nJywge1xuICAgICAgZnJhbWVXaWR0aDogMjU2LFxuICAgICAgZnJhbWVIZWlnaHQ6IDI1NixcbiAgICB9KTtcbiAgICB0aGlzLmxvYWQuc3ByaXRlc2hlZXQoJ2NwdV90ZW5ndScsICdhc3NldHMvc3ByaXRlcy9jcHVfdGVuZ3VfNHgxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDI1NixcbiAgICAgIGZyYW1lSGVpZ2h0OiAyNTYsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdjcHVfbmVrbycsICdhc3NldHMvc3ByaXRlcy9jcHVfbmVrb180eDEucG5nJywge1xuICAgICAgZnJhbWVXaWR0aDogMjU2LFxuICAgICAgZnJhbWVIZWlnaHQ6IDI1NixcbiAgICB9KTtcbiAgfVxuXG4gIHB1YmxpYyBjcmVhdGUoKTogdm9pZCB7XG4gICAgdGhpcy5zY3JlZW5Nb2RlID0gJ3RpdGxlJztcbiAgICB0aGlzLnJvdW5kUGhhc2UgPSAnaWRsZSc7XG4gICAgdGhpcy5wYXVzZWQgPSBmYWxzZTtcbiAgICB0aGlzLmlkbGVQZXRhbEFjYyA9IDA7XG4gICAgdGhpcy5jYXJkcyA9IFtdO1xuICAgIHRoaXMuZGVjb3JDYXJkcyA9IFtdO1xuICAgIHRoaXMucGV0YWxzID0gW107XG4gICAgdGhpcy5idXJzdFBvb2wgPSBbXTtcbiAgICB0aGlzLmhhbmRQb29sID0ge307XG4gICAgdGhpcy5jYWxsb3V0UG9vbCA9IFtdO1xuICAgIHRoaXMuY2FsbG91dEN1cnNvciA9IDA7XG4gICAgdGhpcy5jcHVXaWRnZXRzID0ge307XG4gICAgdGhpcy5sYXN0UGxheWVyU3RhdHVzU3RyID0gJyc7XG5cbiAgICB0aGlzLmluaXRQYXJ0aWNpcGFudHMoKTtcblxuICAgIC8vIEZ1bGwtYmxlZWQgdGF0YW1pIGJhY2tncm91bmRcbiAgICB0aGlzLmJnSW1hZ2UgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAndGF0YW1pX2FyZW5hJykuc2V0T3JpZ2luKDAuNSwgMC41KS5zZXREZXB0aCgwKTtcblxuICAgIC8vIFN1YnRsZSBmbG9hdGluZyBOZXcgWWVhcidzIHBsdW0gYmxvc3NvbXMgKGxpZ2h0d2VpZ2h0IGJhdGNoZWQgc3ByaXRlcylcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IEFNQklFTlRfUEVUQUxfQ09VTlQ7IGkrKykge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZFxuICAgICAgICAuaW1hZ2UoXG4gICAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigwLCBNYXRoLm1heCgxMDAsIHRoaXMuc2NhbGUud2lkdGgpKSxcbiAgICAgICAgICBQaGFzZXIuTWF0aC5CZXR3ZWVuKDAsIE1hdGgubWF4KDEwMCwgdGhpcy5zY2FsZS5oZWlnaHQpKSxcbiAgICAgICAgICAndW1lX2Jsb3Nzb20nLFxuICAgICAgICApXG4gICAgICAgIC5zZXREZXB0aCgyKVxuICAgICAgICAuc2V0QWxwaGEoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuMjgsIDAuNDgpKVxuICAgICAgICAuc2V0U2NhbGUoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuMDgsIDAuMTQpKTtcbiAgICAgIHRoaXMucGV0YWxzLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICB2eDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0xMiwgMTIpLFxuICAgICAgICB2eTogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDEyLCAyNCksXG4gICAgICAgIHZSb3Q6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMC41NSwgMC41NSksXG4gICAgICAgIHN3YXlQaGFzZTogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAsIE1hdGguUEkgKiAyKSxcbiAgICAgICAgc3dheUFtcDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDEwLCAyMCksXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBQcmUtYWxsb2NhdGUgcG9vbGVkIGJ1cnN0IHBldGFscyAoMCBydW50aW1lIGFsbG9jYXRpb25zIG9yIEdDIHNwaWtlcylcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IEJVUlNUX1BPT0xfU0laRTsgaSsrKSB7XG4gICAgICBjb25zdCBzcCA9IHRoaXMuYWRkLmltYWdlKC0xMDAsIC0xMDAsICd1bWVfYmxvc3NvbScpLnNldERlcHRoKDMwKS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuYnVyc3RQb29sLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICBhY3RpdmU6IGZhbHNlLFxuICAgICAgICB2eDogMCxcbiAgICAgICAgdnk6IDAsXG4gICAgICAgIHZSb3Q6IDAsXG4gICAgICAgIGxpZmU6IDAsXG4gICAgICAgIG1heExpZmU6IDAuNTUsXG4gICAgICAgIHN0YXJ0U2NhbGU6IDAuMTIsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBQcmUtYWxsb2NhdGUgcG9vbGVkIHJlYWNoaW5nIGhhbmRzICgxIHBlciBwYXJ0aWNpcGFudClcbiAgICBjb25zdCBoYW5kVGludHM6IFJlY29yZDxQYXJ0aWNpcGFudElkLCBudW1iZXI+ID0ge1xuICAgICAgcGxheWVyOiAweGZmZmZmZixcbiAgICAgIGtpdHN1bmU6IDB4ZmZlMmM2LFxuICAgICAgdGVuZ3U6IDB4ZDhlNGZmLFxuICAgICAgbmVrbzogMHhkOWY3ZTQsXG4gICAgfTtcbiAgICBmb3IgKGNvbnN0IGlkIG9mIFsncGxheWVyJywgJ2tpdHN1bmUnLCAndGVuZ3UnLCAnbmVrbyddIGFzIFBhcnRpY2lwYW50SWRbXSkge1xuICAgICAgdGhpcy5oYW5kUG9vbFtpZF0gPSB0aGlzLmFkZFxuICAgICAgICAuaW1hZ2UoLTIwMCwgLTIwMCwgJ2hhbmRfcmVhY2gnKVxuICAgICAgICAuc2V0T3JpZ2luKDAuNSwgMC4yMilcbiAgICAgICAgLnNldFRpbnQoaGFuZFRpbnRzW2lkXSlcbiAgICAgICAgLnNldERlcHRoKDI4KVxuICAgICAgICAuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuXG4gICAgLy8gUHJlLWFsbG9jYXRlIDIgcG9vbGVkIGZsb2F0aW5nIGNhbGxvdXQgdGV4dHMgKGF2b2lkcyBydW50aW1lIENhbnZhcyB0ZXh0IHVwbG9hZHMpXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAyOyBpKyspIHtcbiAgICAgIGNvbnN0IHR4dCA9IHRoaXMuYWRkXG4gICAgICAgIC50ZXh0KC0yMDAsIC0yMDAsICcnLCB7XG4gICAgICAgICAgZm9udEZhbWlseTogJ1wiSGlyYWdpbm8gTWluY2hvIFByb05cIiwgXCJZdSBNaW5jaG9cIiwgXCJJUEFQR290aGljXCIsIHNlcmlmJyxcbiAgICAgICAgICBmb250U2l6ZTogJzIycHgnLFxuICAgICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICAgIGNvbG9yOiAnI2ZmZmFmMCcsXG4gICAgICAgICAgc3Ryb2tlOiAnIzhlMWUxNScsXG4gICAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA1LFxuICAgICAgICB9KVxuICAgICAgICAuc2V0T3JpZ2luKDAuNSwgMC41KVxuICAgICAgICAuc2V0RGVwdGgoMzYpXG4gICAgICAgIC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuY2FsbG91dFBvb2wucHVzaCh0eHQpO1xuICAgIH1cblxuICAgIC8vIEJha2UgbGlnaHR3ZWlnaHQgNTEyeDI1NiBQT1QgVUkgYXRsYXMgb25jZSAocmVwbGFjZXMgYWxsIEdyYXBoaWNzL1NoYXBlIGJhdGNoIGJyZWFrZXJzKVxuICAgIHRoaXMuYmFrZVVpQXRsYXMoKTtcblxuICAgIC8vIEJ1aWxkIE9ORSBzaW5nbGUgMTAyNHgxMDI0IFBPVCB0ZXh0dXJlIGF0bGFzICgyNCBzbG90cykgYW5kIGJha2UgdGl0bGUgZGVjb3IgcG9lbXNcbiAgICB0aGlzLmJha2VDYXJkQXRsYXMoVElUTEVfREVDT1JfSU5ESUNFUy5tYXAoKGlkeCkgPT4gSFlBS1VOSU5fSVNTSFVbaWR4XSkpO1xuXG4gICAgLy8gRGVjb3JhdGl2ZSBmYW5uZWQgY2FyZHMgZm9yIFRpdGxlIFNjcmVlbiBiYWNrZ3JvdW5kIChhbGwgNyBzaGFyZSAxIEdQVSBkcmF3IGNhbGwhKVxuICAgIHRoaXMuY3JlYXRlVGl0bGVEZWNvckNhcmRzKCk7XG5cbiAgICAvLyBDcmVhdGUgQ1BVIHdpZGdldHMgJiBwbGF5ZXIgYmFkZ2UgKGhpZGRlbiBvbiB0aXRsZSBzY3JlZW4pXG4gICAgdGhpcy5jcmVhdGVDcHVXaWRnZXRzKCk7XG4gICAgdGhpcy5jcmVhdGVQbGF5ZXJCYWRnZSgpO1xuICAgIHRoaXMuc2V0QXJlbmFBY3RvcnNWaXNpYmxlKGZhbHNlKTtcblxuICAgIC8vIFJlc3BvbnNpdmUgbGF5b3V0XG4gICAgdGhpcy5sYXlvdXQodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuICAgIHRoaXMucmVzaXplSGFuZGxlciA9IChnYW1lU2l6ZTogUGhhc2VyLlN0cnVjdHMuU2l6ZSkgPT4ge1xuICAgICAgdGhpcy5sYXlvdXQoZ2FtZVNpemUud2lkdGgsIGdhbWVTaXplLmhlaWdodCk7XG4gICAgfTtcbiAgICB0aGlzLnNjYWxlLm9uKCdyZXNpemUnLCB0aGlzLnJlc2l6ZUhhbmRsZXIpO1xuICAgIHRoaXMuZXZlbnRzLm9uY2UoJ3NodXRkb3duJywgKCkgPT4ge1xuICAgICAgaWYgKHRoaXMucmVzaXplSGFuZGxlcikge1xuICAgICAgICB0aGlzLnNjYWxlLm9mZigncmVzaXplJywgdGhpcy5yZXNpemVIYW5kbGVyKTtcbiAgICAgIH1cbiAgICAgIHRoaXMuc3BlZWNoPy5jYW5jZWwoKTtcbiAgICB9KTtcblxuICAgIHRoaXMudWlIb29rcz8ub25TY3JlZW5DaGFuZ2UoJ3RpdGxlJyk7XG4gIH1cblxuICBwcml2YXRlIGluaXRQYXJ0aWNpcGFudHMoKTogdm9pZCB7XG4gICAgdGhpcy5wYXJ0aWNpcGFudHMgPSB7XG4gICAgICBwbGF5ZXI6IHtcbiAgICAgICAgaWQ6ICdwbGF5ZXInLFxuICAgICAgICBuYW1lOiAnXHUzMDQyXHUzMDZBXHUzMDVGJyxcbiAgICAgICAgc2hvcnROYW1lOiAnXHUzMDQyXHUzMDZBXHUzMDVGJyxcbiAgICAgICAgc2NvcmU6IDAsXG4gICAgICAgIGZvdWxzOiAwLFxuICAgICAgICBjb29sZG93blNlYzogMCxcbiAgICAgICAgZXhwcmVzc2lvbjogMCxcbiAgICAgICAgZXhwcmVzc2lvblRpbWVyOiAwLFxuICAgICAgICBhY2NlbnRDb2xvcjogMHhkOTM4MjksXG4gICAgICAgIGFjY2VudEhleDogJyNkOTM4MjknLFxuICAgICAgICB3aW5MaW5lczogWydcdTMwNEFcdTg5OEJcdTRFOEJcdUZGMDEnLCAnXHUzMDg0XHUzMDYzXHUzMDVGXHUzMDQxXHVGRjAxJywgJ1x1NUI4Q1x1NzRBN1x1RkYwMSddLFxuICAgICAgICBzaG9ja0xpbmVzOiBbXSxcbiAgICAgICAgZm91bExpbmVzOiBbJ1x1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RFx1RkYwMScsICdcdTMwNDJcdTMwNjNcdUZGMDEnXSxcbiAgICAgIH0sXG4gICAgICBraXRzdW5lOiB7XG4gICAgICAgIGlkOiAna2l0c3VuZScsXG4gICAgICAgIG5hbWU6ICdcdTMwNEFcdTdBMzJcdTgzNzdcdTMwQURcdTMwQzRcdTMwQ0QnLFxuICAgICAgICBzaG9ydE5hbWU6ICdcdTMwQURcdTMwQzRcdTMwQ0QnLFxuICAgICAgICBzY29yZTogMCxcbiAgICAgICAgZm91bHM6IDAsXG4gICAgICAgIGNvb2xkb3duU2VjOiAwLFxuICAgICAgICBleHByZXNzaW9uOiAwLFxuICAgICAgICBleHByZXNzaW9uVGltZXI6IDAsXG4gICAgICAgIGFjY2VudENvbG9yOiAweGU2NmEyZSxcbiAgICAgICAgYWNjZW50SGV4OiAnI2U2NmEyZScsXG4gICAgICAgIHdpbkxpbmVzOiBbJ1x1MzBCM1x1MzBGM1x1MjY2QSBcdTMwNDRcdTMwNUZcdTMwNjBcdTMwNERcdUZGMDEnLCAnXHUzMDc1XHUzMDc1XHUzMDYzXHUzMDAxXHU2NUU5XHUzMDQ0XHUzMDg4XHVGRjAxJywgJ1x1MzA4NFx1MzA2M1x1MzA1Rlx1MzBCM1x1MzBGM1x1RkYwMSddLFxuICAgICAgICBzaG9ja0xpbmVzOiBbJ1x1MzBCM1x1MzBGM1x1MzA2M1x1RkYwMVx1RkYxRlx1MzA2Rlx1MzA4NFx1MzA2M1x1RkYwMScsICdcdTMwNDJcdTMwNjNcdTMwMDFcdTUzRDZcdTMwODlcdTMwOENcdTMwNUZcdUZGMDEnLCAnXHUzMDQ2XHUzMDVEXHUzMDY3XHUzMDU3XHUzMDg3XHVGRjAxXHVGRjFGJ10sXG4gICAgICAgIGZvdWxMaW5lczogWydcdTMwNDJcdTMwOEZcdTMwOEZcdTMwMDFcdTMwNEFcdTYyNEJcdTMwNjRcdTMwNERcdUZGMDEnLCAnXHUzMEIzXHUzMEYzXHUzMEMzXHUyMDI2XHU5NTkzXHU5MDU1XHUzMDQ4XHUzMDVGXHVGRjAxJ10sXG4gICAgICB9LFxuICAgICAgdGVuZ3U6IHtcbiAgICAgICAgaWQ6ICd0ZW5ndScsXG4gICAgICAgIG5hbWU6ICdcdTU5MjlcdTcyRDdcdTMwNkVcdTkwNTRcdTRFQkEnLFxuICAgICAgICBzaG9ydE5hbWU6ICdcdTU5MjlcdTcyRDcnLFxuICAgICAgICBzY29yZTogMCxcbiAgICAgICAgZm91bHM6IDAsXG4gICAgICAgIGNvb2xkb3duU2VjOiAwLFxuICAgICAgICBleHByZXNzaW9uOiAwLFxuICAgICAgICBleHByZXNzaW9uVGltZXI6IDAsXG4gICAgICAgIGFjY2VudENvbG9yOiAweDJjNGE4YSxcbiAgICAgICAgYWNjZW50SGV4OiAnIzJjNGE4YScsXG4gICAgICAgIHdpbkxpbmVzOiBbJ1x1MzA4Rlx1MzA2M1x1MzA2Rlx1MzA2M1x1MzA2Rlx1RkYwMVx1ODk4Qlx1NEU4Qlx1RkYwMScsICdcdTMwN0VcdTMwNjBcdTMwN0VcdTMwNjBcdTc1MThcdTMwNDRcdTMwNkFcdUZGMDEnLCAnXHU5NkZCXHU1MTQ5XHU3N0YzXHU3MDZCXHUzMDU4XHUzMDgzXHVGRjAxJ10sXG4gICAgICAgIHNob2NrTGluZXM6IFsnXHUzMDZDXHUzMDhGXHUzMDYzXHVGRjAxXHVGRjFGXHU1MTQ4XHUzMDkyXHU4RDhBXHUzMDU1XHUzMDhDXHUzMDVGXHVGRjAxJywgJ1x1MzA2QVx1MzAwMVx1NEY1NVx1MzBBM1x1RkYwMVx1RkYxRicsICdcdTMwNEFcdTMwNkVcdTMwOENcdTMwMDFcdTkwMUZcdTMwNDRcdUZGMDEnXSxcbiAgICAgICAgZm91bExpbmVzOiBbJ1x1MzA4MFx1MzA2M1x1MzAwMVx1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RFx1MzA1OFx1MzA4M1x1RkYwMScsICdcdTMwNEZcdTMwNjNcdTIwMjZcdTcxMjZcdTMwNjNcdTMwNUZcdTMwOEZcdTMwNDRcdUZGMDEnXSxcbiAgICAgIH0sXG4gICAgICBuZWtvOiB7XG4gICAgICAgIGlkOiAnbmVrbycsXG4gICAgICAgIG5hbWU6ICdcdTYyREJcdTMwNERcdTczMkJcdTMwNkVcdTgyRTVcdTY1RTZcdTkwQTMnLFxuICAgICAgICBzaG9ydE5hbWU6ICdcdTYyREJcdTMwNERcdTczMkInLFxuICAgICAgICBzY29yZTogMCxcbiAgICAgICAgZm91bHM6IDAsXG4gICAgICAgIGNvb2xkb3duU2VjOiAwLFxuICAgICAgICBleHByZXNzaW9uOiAwLFxuICAgICAgICBleHByZXNzaW9uVGltZXI6IDAsXG4gICAgICAgIGFjY2VudENvbG9yOiAweDFmNmU0OCxcbiAgICAgICAgYWNjZW50SGV4OiAnIzFmNmU0OCcsXG4gICAgICAgIHdpbkxpbmVzOiBbJ1x1MzA0NFx1MzA1Rlx1MzA2MFx1MzA0RFx1MzBDQlx1MzBFM1x1RkYwMScsICdcdTc5OEZcdTMwNENcdTY3NjVcdTMwNUZcdTMwQ0JcdTMwRTNcdTI2NkEnLCAnXHUzMDRBXHU1MTQ4XHUzMDZCXHU1OTMxXHU3OTNDXHUzMENCXHUzMEUzXHVGRjAxJ10sXG4gICAgICAgIHNob2NrTGluZXM6IFsnXHUzMENCXHUzMEUzXHUzMEMzXHVGRjAxXHVGRjFGXHU1M0Q2XHUzMDg5XHUzMDhDXHUzMDVGXHVGRjAxJywgJ1x1MzA3Mlx1MzA4M1x1MzA0Mlx1MzAwMVx1OTAxRlx1MzA0NFx1MzBDQlx1MzBFM1x1RkYwMScsICdcdTMwNTdcdTMwN0VcdTMwNjNcdTMwNUZcdTMwQ0JcdTMwRTNcdUZGMDEnXSxcbiAgICAgICAgZm91bExpbmVzOiBbJ1x1MzBDQlx1MzBFM1x1MzBBMlx1RkYwMVx1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RFx1RkYwMScsICdcdTMwODRcdTMwNjNcdTMwNjFcdTMwODNcdTMwNjNcdTMwNUZcdTMwQ0JcdTMwRTNcdTIwMjYnXSxcbiAgICAgIH0sXG4gICAgfTtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0U2xvdEZyYW1lTmFtZShzbG90SW5kZXg6IG51bWJlcik6IHN0cmluZyB7XG4gICAgcmV0dXJuIGBzbG90XyR7c2xvdEluZGV4fWA7XG4gIH1cblxuICAvKipcbiAgICogQmFrZXMgc3RhdGljIFVJIHNoYXBlcyAoQ1BVIHBvcnRyYWl0IHJpbmdzLCBuYW1lcGxhdGVzLCBzcGVlY2ggYnViYmxlLCBwbGF5ZXIgYmFkZ2UpXG4gICAqIGludG8gYSBzaW5nbGUgNTEyeDI1NiBQb3dlci1vZi1Ud28gdGV4dHVyZSBhdGxhcyBvbmNlIGF0IHN0YXJ0dXAuXG4gICAqIEVsaW1pbmF0ZXMgYWxsIFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcyBhbmQgUmVjdGFuZ2xlIG9iamVjdHMgc28gV2ViR0wgbmV2ZXIgZmx1c2hlcyBzcHJpdGUgYmF0Y2hlcyFcbiAgICovXG4gIHByaXZhdGUgYmFrZVVpQXRsYXMoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMudGV4dHVyZXMuZXhpc3RzKFVJX0FUTEFTX0tFWSkpIHJldHVybjtcbiAgICBjb25zdCB0ZXggPSB0aGlzLnRleHR1cmVzLmNyZWF0ZUNhbnZhcyhVSV9BVExBU19LRVksIDUxMiwgMjU2KTtcbiAgICBpZiAoIXRleCkgcmV0dXJuO1xuXG4gICAgY29uc3QgY3R4ID0gdGV4LmdldENvbnRleHQoKTtcbiAgICBjdHguY2xlYXJSZWN0KDAsIDAsIDUxMiwgMjU2KTtcblxuICAgIGNvbnN0IGRyYXdSb3VuZGVkUmVjdCA9IChcbiAgICAgIHg6IG51bWJlcixcbiAgICAgIHk6IG51bWJlcixcbiAgICAgIHc6IG51bWJlcixcbiAgICAgIGg6IG51bWJlcixcbiAgICAgIHI6IG51bWJlcixcbiAgICAgIGZpbGw6IHN0cmluZyxcbiAgICAgIHN0cm9rZTogc3RyaW5nLFxuICAgICAgbGluZVc6IG51bWJlcixcbiAgICApID0+IHtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5tb3ZlVG8oeCArIHIsIHkpO1xuICAgICAgY3R4LmxpbmVUbyh4ICsgdyAtIHIsIHkpO1xuICAgICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCArIHcsIHksIHggKyB3LCB5ICsgcik7XG4gICAgICBjdHgubGluZVRvKHggKyB3LCB5ICsgaCAtIHIpO1xuICAgICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCArIHcsIHkgKyBoLCB4ICsgdyAtIHIsIHkgKyBoKTtcbiAgICAgIGN0eC5saW5lVG8oeCArIHIsIHkgKyBoKTtcbiAgICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKHgsIHkgKyBoLCB4LCB5ICsgaCAtIHIpO1xuICAgICAgY3R4LmxpbmVUbyh4LCB5ICsgcik7XG4gICAgICBjdHgucXVhZHJhdGljQ3VydmVUbyh4LCB5LCB4ICsgciwgeSk7XG4gICAgICBjdHguY2xvc2VQYXRoKCk7XG4gICAgICBjdHguZmlsbFN0eWxlID0gZmlsbDtcbiAgICAgIGN0eC5maWxsKCk7XG4gICAgICBjdHgubGluZVdpZHRoID0gbGluZVc7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSBzdHJva2U7XG4gICAgICBjdHguc3Ryb2tlKCk7XG4gICAgfTtcblxuICAgIC8vIFJvdyAxICh5OiAwLi4xMjgpOiAzIENQVSBwb3J0cmFpdCByaW5ncyAoMTI4eDEyOCBlYWNoKVxuICAgIGNvbnN0IHJpbmdEZWZzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgY29sb3I6IHN0cmluZzsgeDogbnVtYmVyIH0+ID0gW1xuICAgICAgeyBuYW1lOiAncmluZ19raXRzdW5lJywgY29sb3I6ICcjZTY2YTJlJywgeDogMCB9LFxuICAgICAgeyBuYW1lOiAncmluZ190ZW5ndScsIGNvbG9yOiAnIzJjNGE4YScsIHg6IDEyOCB9LFxuICAgICAgeyBuYW1lOiAncmluZ19uZWtvJywgY29sb3I6ICcjMWY2ZTQ4JywgeDogMjU2IH0sXG4gICAgXTtcbiAgICBmb3IgKGNvbnN0IHJkIG9mIHJpbmdEZWZzKSB7XG4gICAgICBjb25zdCBjeCA9IHJkLnggKyA2NDtcbiAgICAgIGNvbnN0IGN5ID0gNjQ7XG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBjdHguYXJjKGN4LCBjeSwgNTgsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgyNTAsIDI0MywgMjI0LCAwLjk0KSc7XG4gICAgICBjdHguZmlsbCgpO1xuICAgICAgY3R4LmxpbmVXaWR0aCA9IDY7XG4gICAgICBjdHguc3Ryb2tlU3R5bGUgPSByZC5jb2xvcjtcbiAgICAgIGN0eC5zdHJva2UoKTtcbiAgICAgIHRleC5hZGQocmQubmFtZSwgMCwgcmQueCwgMCwgMTI4LCAxMjgpO1xuICAgIH1cblxuICAgIC8vIE5hbWVwbGF0ZSAoMTIweDMyIGF0IHg6Mzg4LCB5OjgpXG4gICAgZHJhd1JvdW5kZWRSZWN0KDM5MCwgMTAsIDExNiwgMjgsIDQsICdyZ2JhKDM1LCAyNSwgMjAsIDAuOSknLCAnI2Q5YTQ0MScsIDIuNSk7XG4gICAgdGV4LmFkZCgnbmFtZXBsYXRlJywgMCwgMzg4LCA4LCAxMjAsIDMyKTtcblxuICAgIC8vIFNwZWVjaCBidWJibGUgYmFja2dyb3VuZCAoMjQweDQ4IGF0IHg6NCwgeToxMzYpXG4gICAgZHJhd1JvdW5kZWRSZWN0KDYsIDEzOCwgMjM2LCA0NCwgMTAsICdyZ2JhKDI1NSwgMjUwLCAyNDAsIDAuOTYpJywgJyMyMzE5MTQnLCAyLjUpO1xuICAgIHRleC5hZGQoJ2J1YmJsZV9iZycsIDAsIDQsIDEzNiwgMjQwLCA0OCk7XG5cbiAgICAvLyBQbGF5ZXIgYm90dG9tIGJhZGdlICgzMjB4NTYgYXQgeDo0LCB5OjE5MilcbiAgICBkcmF3Um91bmRlZFJlY3QoNiwgMTk0LCAzMTYsIDUyLCAxMiwgJ3JnYmEoMzUsIDI1LCAyMCwgMC44OCknLCAnI2Q5YTQ0MScsIDIuNSk7XG4gICAgdGV4LmFkZCgncGxheWVyX2JhZGdlJywgMCwgNCwgMTkyLCAzMjAsIDU2KTtcblxuICAgIHRleC5yZWZyZXNoKCk7XG4gIH1cblxuICAvKipcbiAgICogQmFrZXMgdXAgdG8gMjQgZGVhbHQgdG9yaWZ1ZGEgY2FyZHMgKGJhc2UgYXJ0ICsgYmFrZWQgZHJvcCBzaGFkb3cgKyB2ZXJ0aWNhbCBjYWxsaWdyYXBoeSlcbiAgICogaW50byBhIHNpbmdsZSAxMDI0eDEwMjQgUG93ZXItb2YtVHdvIFdlYkdMIENhbnZhc1RleHR1cmUgYXRsYXMuXG4gICAqIFJlc3VsdDogNE1CIFZSQU0gKDR4IHNtYWxsZXIpLCAxIEdQVSB1cGxvYWQgcGVyIG1hdGNoLCBoYXJkd2FyZSBtaXBtYXBzIGVuYWJsZWQsIGFuZCAxIGRyYXcgY2FsbCBmb3IgYWxsIDI0IGNhcmRzLlxuICAgKi9cbiAgcHJpdmF0ZSBiYWtlQ2FyZEF0bGFzKHBvZW1zOiBQb2VtW10pOiB2b2lkIHtcbiAgICBsZXQgY2FudmFzVGV4OiBQaGFzZXIuVGV4dHVyZXMuQ2FudmFzVGV4dHVyZSB8IG51bGw7XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cyhDQVJEX0FUTEFTX0tFWSkpIHtcbiAgICAgIGNhbnZhc1RleCA9IHRoaXMudGV4dHVyZXMuY3JlYXRlQ2FudmFzKENBUkRfQVRMQVNfS0VZLCBBVExBU19TSVpFLCBBVExBU19TSVpFKTtcbiAgICAgIGlmICghY2FudmFzVGV4KSByZXR1cm47XG4gICAgICBmb3IgKGxldCBzbG90ID0gMDsgc2xvdCA8IENBUkRTX1BFUl9NQVRDSDsgc2xvdCsrKSB7XG4gICAgICAgIGNvbnN0IGNvbElkeCA9IHNsb3QgJSBBVExBU19DT0xTO1xuICAgICAgICBjb25zdCByb3dJZHggPSBNYXRoLmZsb29yKHNsb3QgLyBBVExBU19DT0xTKTtcbiAgICAgICAgY29uc3Qgb3ggPSBjb2xJZHggKiBTVFJJREVfWCArIDE7XG4gICAgICAgIGNvbnN0IG95ID0gcm93SWR4ICogU1RSSURFX1kgKyAxO1xuICAgICAgICBjYW52YXNUZXguYWRkKHRoaXMuZ2V0U2xvdEZyYW1lTmFtZShzbG90KSwgMCwgb3gsIG95LCBDRUxMX1csIENFTExfSCk7XG4gICAgICB9XG4gICAgfSBlbHNlIHtcbiAgICAgIGNhbnZhc1RleCA9IHRoaXMudGV4dHVyZXMuZ2V0KENBUkRfQVRMQVNfS0VZKSBhcyBQaGFzZXIuVGV4dHVyZXMuQ2FudmFzVGV4dHVyZTtcbiAgICB9XG4gICAgaWYgKCFjYW52YXNUZXgpIHJldHVybjtcblxuICAgIGNvbnN0IGN0eCA9IGNhbnZhc1RleC5nZXRDb250ZXh0KCk7XG4gICAgY3R4LmNsZWFyUmVjdCgwLCAwLCBBVExBU19TSVpFLCBBVExBU19TSVpFKTtcblxuICAgIGNvbnN0IGJhc2VTcmMgPSB0aGlzLnRleHR1cmVzLmdldCgndG9yaWZ1ZGFfYmFzZScpLmdldFNvdXJjZUltYWdlKCkgYXMgSFRNTEltYWdlRWxlbWVudCB8IEhUTUxDYW52YXNFbGVtZW50O1xuICAgIGNvbnN0IGNvbFhzID0gWzExOCwgODIsIDQ2XTtcbiAgICBjb25zdCB0b3BZID0gMzg7XG4gICAgY29uc3QgYm90dG9tWSA9IENBUkRfSCAtIDI2O1xuICAgIGNvbnN0IGF2YWlsSCA9IGJvdHRvbVkgLSB0b3BZO1xuXG4gICAgY3R4LnRleHRBbGlnbiA9ICdjZW50ZXInO1xuICAgIGN0eC50ZXh0QmFzZWxpbmUgPSAnbWlkZGxlJztcblxuICAgIGNvbnN0IGNvdW50VG9CYWtlID0gTWF0aC5taW4oQ0FSRFNfUEVSX01BVENILCBwb2Vtcy5sZW5ndGgpO1xuICAgIGZvciAobGV0IGlkeCA9IDA7IGlkeCA8IGNvdW50VG9CYWtlOyBpZHgrKykge1xuICAgICAgY29uc3QgcG9lbSA9IHBvZW1zW2lkeF07XG4gICAgICBjb25zdCBjb2xJZHggPSBpZHggJSBBVExBU19DT0xTO1xuICAgICAgY29uc3Qgcm93SWR4ID0gTWF0aC5mbG9vcihpZHggLyBBVExBU19DT0xTKTtcbiAgICAgIGNvbnN0IG94ID0gY29sSWR4ICogU1RSSURFX1ggKyAxO1xuICAgICAgY29uc3Qgb3kgPSByb3dJZHggKiBTVFJJREVfWSArIDE7XG5cbiAgICAgIC8vIEJha2VkIHNvZnQgZHJvcCBzaGFkb3cgZGlyZWN0bHkgaW4gdGhlIGF0bGFzIGNlbGwgKGVsaW1pbmF0ZXMgMjQgUmVjdGFuZ2xlIGRyYXcgY2FsbHMhKVxuICAgICAgY3R4LmZpbGxTdHlsZSA9ICdyZ2JhKDI2LCAxOCwgMTIsIDAuMzIpJztcbiAgICAgIGN0eC5maWxsUmVjdChveCArIFNIQURPV19PWCwgb3kgKyBTSEFET1dfT1ksIENBUkRfVywgQ0FSRF9IKTtcblxuICAgICAgLy8gRHJhdyBjcm9wcGVkIHRvcmlmdWRhX2Jhc2UgKGJvZHkgc2l0cyBhdCB4MDoxMiwgeTA6ODYsIHc6MjMyLCBoOjMzOSBpbiAyNTZ4NTEyIHNvdXJjZSlcbiAgICAgIGN0eC5kcmF3SW1hZ2UoYmFzZVNyYywgMTIsIDg2LCAyMzIsIDMzOSwgb3gsIG95LCBDQVJEX1csIENBUkRfSCk7XG5cbiAgICAgIC8vIFN1YnRsZSB3YXJtIHBhcGVyIGhpZ2hsaWdodCBpbnNpZGUgYm9yZGVyXG4gICAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoMjU1LCAyNTAsIDIzNiwgMC4xNiknO1xuICAgICAgY3R4LmZpbGxSZWN0KG94ICsgMTMsIG95ICsgMTMsIENBUkRfVyAtIDI2LCBDQVJEX0ggLSAyNik7XG5cbiAgICAgIC8vIFRyYWRpdGlvbmFsIDMtY29sdW1uIHZlcnRpY2FsIGhpcmFnYW5hIChyaWdodC10by1sZWZ0KVxuICAgICAgY29uc3QgY29scyA9IHBvZW0uc2hpbW9MaW5lcztcbiAgICAgIGZvciAobGV0IGMgPSAwOyBjIDwgMzsgYysrKSB7XG4gICAgICAgIGNvbnN0IGNoYXJzID0gQXJyYXkuZnJvbShjb2xzW2NdID8/ICcnKTtcbiAgICAgICAgY29uc3QgY291bnQgPSBjaGFycy5sZW5ndGg7XG4gICAgICAgIGlmIChjb3VudCA9PT0gMCkgY29udGludWU7XG5cbiAgICAgICAgY29uc3QgZm9udFNpemUgPSBjb3VudCA+PSA2ID8gMjIgOiAyNTtcbiAgICAgICAgY3R4LmZvbnQgPSBgOTAwICR7Zm9udFNpemV9cHggXCJIaXJhZ2lubyBNaW5jaG8gUHJvTlwiLCBcIll1IE1pbmNob1wiLCBcIk5vdG8gU2VyaWYgSlBcIiwgXCJJUEFQR290aGljXCIsIFwiSVBBR290aGljXCIsIHNlcmlmYDtcblxuICAgICAgICBjb25zdCBzdGVwID0gTWF0aC5taW4oMzUsIGF2YWlsSCAvIE1hdGgubWF4KDEsIGNvdW50KSk7XG4gICAgICAgIGNvbnN0IHN0YXJ0WSA9IHRvcFkgKyBzdGVwICogMC40NTtcblxuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgICAgICBjb25zdCBjaCA9IGNoYXJzW2ldO1xuICAgICAgICAgIGNvbnN0IGN4ID0gb3ggKyBjb2xYc1tjXTtcbiAgICAgICAgICBjb25zdCBjeSA9IG95ICsgc3RhcnRZICsgaSAqIHN0ZXA7XG5cbiAgICAgICAgICBjdHguZmlsbFN0eWxlID0gJ3JnYmEoMzAsIDIwLCAxMiwgMC4xNCknO1xuICAgICAgICAgIGN0eC5maWxsVGV4dChjaCwgY3ggKyAxLCBjeSArIDEpO1xuXG4gICAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICcjMWIxNDEwJztcbiAgICAgICAgICBjdHguZmlsbFRleHQoY2gsIGN4LCBjeSk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG5cbiAgICBjYW52YXNUZXgucmVmcmVzaCgpO1xuICB9XG5cbiAgcHJpdmF0ZSBjcmVhdGVUaXRsZURlY29yQ2FyZHMoKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBUSVRMRV9ERUNPUl9JTkRJQ0VTLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBpbWcgPSB0aGlzLmFkZFxuICAgICAgICAuaW1hZ2UoMCwgMCwgQ0FSRF9BVExBU19LRVksIHRoaXMuZ2V0U2xvdEZyYW1lTmFtZShpKSlcbiAgICAgICAgLnNldERlcHRoKDMpXG4gICAgICAgIC5zZXRBbHBoYSgwLjg4KTtcbiAgICAgIHRoaXMuZGVjb3JDYXJkcy5wdXNoKGltZyk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBjcmVhdGVDcHVXaWRnZXRzKCk6IHZvaWQge1xuICAgIGNvbnN0IGRlZnM6IEFycmF5PHsgaWQ6IEV4Y2x1ZGU8UGFydGljaXBhbnRJZCwgJ3BsYXllcic+OyB0ZXg6IHN0cmluZzsgcmluZ0ZyYW1lOiBzdHJpbmcgfT4gPSBbXG4gICAgICB7IGlkOiAna2l0c3VuZScsIHRleDogJ2NwdV9raXRzdW5lJywgcmluZ0ZyYW1lOiAncmluZ19raXRzdW5lJyB9LFxuICAgICAgeyBpZDogJ3Rlbmd1JywgdGV4OiAnY3B1X3Rlbmd1JywgcmluZ0ZyYW1lOiAncmluZ190ZW5ndScgfSxcbiAgICAgIHsgaWQ6ICduZWtvJywgdGV4OiAnY3B1X25la28nLCByaW5nRnJhbWU6ICdyaW5nX25la28nIH0sXG4gICAgXTtcblxuICAgIGZvciAoY29uc3QgZGVmIG9mIGRlZnMpIHtcbiAgICAgIGNvbnN0IHAgPSB0aGlzLnBhcnRpY2lwYW50c1tkZWYuaWRdO1xuICAgICAgY29uc3QgY29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApLnNldERlcHRoKDE4KTtcblxuICAgICAgY29uc3QgcmluZyA9IHRoaXMuYWRkLmltYWdlKDAsIDAsIFVJX0FUTEFTX0tFWSwgZGVmLnJpbmdGcmFtZSkuc2V0T3JpZ2luKDAuNSwgMC41KTtcbiAgICAgIGNvbnN0IHBvcnRyYWl0ID0gdGhpcy5hZGQuc3ByaXRlKDAsIDAsIGRlZi50ZXgsIDApLnNldE9yaWdpbigwLjUsIDAuNSk7XG5cbiAgICAgIGNvbnN0IG5hbWVQbGF0ZSA9IHRoaXMuYWRkLmltYWdlKDAsIDQ0LCBVSV9BVExBU19LRVksICduYW1lcGxhdGUnKS5zZXRPcmlnaW4oMC41LCAwLjUpO1xuXG4gICAgICBjb25zdCBuYW1lVGV4dCA9IHRoaXMuYWRkXG4gICAgICAgIC50ZXh0KDAsIDQ0LCBwLnNob3J0TmFtZSwge1xuICAgICAgICAgIGZvbnRGYW1pbHk6ICdcIkhpcmFnaW5vIEtha3UgR290aGljIFByb05cIiwgXCJZdSBHb3RoaWNcIiwgXCJJUEFQR290aGljXCIsIHNhbnMtc2VyaWYnLFxuICAgICAgICAgIGZvbnRTaXplOiAnMTNweCcsXG4gICAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgICAgY29sb3I6ICcjZmFmM2UwJyxcbiAgICAgICAgfSlcbiAgICAgICAgLnNldE9yaWdpbigwLjUsIDAuNSk7XG5cbiAgICAgIGNvbnN0IHNjb3JlVGV4dCA9IHRoaXMuYWRkXG4gICAgICAgIC50ZXh0KDM2LCAtMzQsICcwXHU2NzlBJywge1xuICAgICAgICAgIGZvbnRGYW1pbHk6ICdcIkhpcmFnaW5vIE1pbmNobyBQcm9OXCIsIFwiWXUgTWluY2hvXCIsIFwiSVBBUEdvdGhpY1wiLCBzZXJpZicsXG4gICAgICAgICAgZm9udFNpemU6ICcxNXB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogJyNmZmZhZjAnLFxuICAgICAgICAgIGJhY2tncm91bmRDb2xvcjogcC5hY2NlbnRIZXgsXG4gICAgICAgICAgcGFkZGluZzogeyB4OiA3LCB5OiAzIH0sXG4gICAgICAgIH0pXG4gICAgICAgIC5zZXRPcmlnaW4oMC41LCAwLjUpO1xuXG4gICAgICAvLyBDb21pY2FsIHJlYWN0aW9uIHNwZWVjaCBidWJibGUgKGhpZGRlbiB3aXRoIHZpc2libGU9ZmFsc2Ugd2hlbiBpbmFjdGl2ZSB0byBzYXZlIGRyYXcgY2FsbHMpXG4gICAgICBjb25zdCBidWJibGVDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgLTY0KS5zZXREZXB0aCgyNikuc2V0QWxwaGEoMCkuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICBjb25zdCBidWJibGVCZyA9IHRoaXMuYWRkLmltYWdlKDAsIDAsIFVJX0FUTEFTX0tFWSwgJ2J1YmJsZV9iZycpLnNldE9yaWdpbigwLjUsIDAuNSk7XG4gICAgICBjb25zdCBidWJibGVUZXh0ID0gdGhpcy5hZGRcbiAgICAgICAgLnRleHQoMCwgMCwgJycsIHtcbiAgICAgICAgICBmb250RmFtaWx5OiAnXCJIaXJhZ2lubyBLYWt1IEdvdGhpYyBQcm9OXCIsIFwiWXUgR290aGljXCIsIFwiSVBBUEdvdGhpY1wiLCBzYW5zLXNlcmlmJyxcbiAgICAgICAgICBmb250U2l6ZTogJzEzcHgnLFxuICAgICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICAgIGNvbG9yOiAnIzIzMTkxNCcsXG4gICAgICAgIH0pXG4gICAgICAgIC5zZXRPcmlnaW4oMC41LCAwLjUpO1xuICAgICAgYnViYmxlQ29udGFpbmVyLmFkZChbYnViYmxlQmcsIGJ1YmJsZVRleHRdKTtcblxuICAgICAgY29udGFpbmVyLmFkZChbcmluZywgcG9ydHJhaXQsIG5hbWVQbGF0ZSwgbmFtZVRleHQsIHNjb3JlVGV4dCwgYnViYmxlQ29udGFpbmVyXSk7XG5cbiAgICAgIHRoaXMuY3B1V2lkZ2V0c1tkZWYuaWRdID0ge1xuICAgICAgICBpZDogZGVmLmlkLFxuICAgICAgICBjb250YWluZXIsXG4gICAgICAgIHJpbmcsXG4gICAgICAgIHBvcnRyYWl0LFxuICAgICAgICBuYW1lUGxhdGUsXG4gICAgICAgIG5hbWVUZXh0LFxuICAgICAgICBzY29yZVRleHQsXG4gICAgICAgIGJ1YmJsZUNvbnRhaW5lcixcbiAgICAgICAgYnViYmxlQmcsXG4gICAgICAgIGJ1YmJsZVRleHQsXG4gICAgICAgIGJhc2VYOiAwLFxuICAgICAgICBiYXNlWTogMCxcbiAgICAgIH07XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBjcmVhdGVQbGF5ZXJCYWRnZSgpOiB2b2lkIHtcbiAgICB0aGlzLnBsYXllckJhZGdlQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApLnNldERlcHRoKDE4KTtcbiAgICB0aGlzLnBsYXllckJhZGdlQmcgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCBVSV9BVExBU19LRVksICdwbGF5ZXJfYmFkZ2UnKS5zZXRPcmlnaW4oMC41LCAwLjUpO1xuXG4gICAgdGhpcy5wbGF5ZXJTY29yZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgLTQsICdcdTMwNDJcdTMwNkFcdTMwNUZcdUZGMUEwXHU2NzlBJywge1xuICAgICAgICBmb250RmFtaWx5OiAnXCJIaXJhZ2lubyBNaW5jaG8gUHJvTlwiLCBcIll1IE1pbmNob1wiLCBcIklQQVBHb3RoaWNcIiwgc2VyaWYnLFxuICAgICAgICBmb250U2l6ZTogJzE4cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmFmM2UwJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSwgMC41KTtcblxuICAgIHRoaXMucGxheWVyU3RhdHVzVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAxNSwgJ1x1NEUwQlx1MzA2RVx1NTNFNVx1MzA2RVx1NjcyRFx1MzA5Mlx1MzBCRlx1MzBDM1x1MzBEN1x1MzA1N1x1MzA2Nlx1NTNENlx1MzA4RFx1MzA0Nlx1RkYwMScsIHtcbiAgICAgICAgZm9udEZhbWlseTogJ1wiSGlyYWdpbm8gS2FrdSBHb3RoaWMgUHJvTlwiLCBcIll1IEdvdGhpY1wiLCBcIklQQVBHb3RoaWNcIiwgc2Fucy1zZXJpZicsXG4gICAgICAgIGZvbnRTaXplOiAnMTJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmNmUyYTEnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41LCAwLjUpO1xuICAgIHRoaXMubGFzdFBsYXllclN0YXR1c1N0ciA9ICdcdTRFMEJcdTMwNkVcdTUzRTVcdTMwNkVcdTY3MkRcdTMwOTJcdTMwQkZcdTMwQzNcdTMwRDdcdTMwNTdcdTMwNjZcdTUzRDZcdTMwOERcdTMwNDZcdUZGMDEnO1xuXG4gICAgdGhpcy5wbGF5ZXJCYWRnZUNvbnRhaW5lci5hZGQoW3RoaXMucGxheWVyQmFkZ2VCZywgdGhpcy5wbGF5ZXJTY29yZVRleHQsIHRoaXMucGxheWVyU3RhdHVzVGV4dF0pO1xuICB9XG5cbiAgcHJpdmF0ZSBzZXRBcmVuYUFjdG9yc1Zpc2libGUodmlzaWJsZTogYm9vbGVhbik6IHZvaWQge1xuICAgIGZvciAoY29uc3QgaWQgb2YgWydraXRzdW5lJywgJ3Rlbmd1JywgJ25la28nXSBhcyBjb25zdCkge1xuICAgICAgdGhpcy5jcHVXaWRnZXRzW2lkXT8uY29udGFpbmVyLnNldFZpc2libGUodmlzaWJsZSk7XG4gICAgfVxuICAgIHRoaXMucGxheWVyQmFkZ2VDb250YWluZXI/LnNldFZpc2libGUodmlzaWJsZSk7XG4gICAgZm9yIChjb25zdCBkYyBvZiB0aGlzLmRlY29yQ2FyZHMpIHtcbiAgICAgIGRjLnNldFZpc2libGUoIXZpc2libGUgJiYgdGhpcy5zY3JlZW5Nb2RlID09PSAndGl0bGUnKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHJlc2V0UG9vbGVkVmZ4KCk6IHZvaWQge1xuICAgIGZvciAoY29uc3QgYnAgb2YgdGhpcy5idXJzdFBvb2wpIHtcbiAgICAgIGJwLmFjdGl2ZSA9IGZhbHNlO1xuICAgICAgYnAuc3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgIH1cbiAgICBmb3IgKGNvbnN0IGlkIG9mIFsncGxheWVyJywgJ2tpdHN1bmUnLCAndGVuZ3UnLCAnbmVrbyddIGFzIFBhcnRpY2lwYW50SWRbXSkge1xuICAgICAgY29uc3QgaCA9IHRoaXMuaGFuZFBvb2xbaWRdO1xuICAgICAgaWYgKGgpIHtcbiAgICAgICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKGgpO1xuICAgICAgICBoLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cbiAgICBmb3IgKGNvbnN0IGMgb2YgdGhpcy5jYWxsb3V0UG9vbCkge1xuICAgICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKGMpO1xuICAgICAgYy5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgc3RhcnRNYXRjaChkaWZmaWN1bHR5OiBEaWZmaWN1bHR5KTogdm9pZCB7XG4gICAgdGhpcy5kaWZmaWN1bHR5ID0gZGlmZmljdWx0eTtcbiAgICB0aGlzLnNjcmVlbk1vZGUgPSAncGxheWluZyc7XG4gICAgdGhpcy5yb3VuZFBoYXNlID0gJ2ludHJvJztcbiAgICB0aGlzLnBhdXNlZCA9IGZhbHNlO1xuICAgIHRoaXMucm91bmRJbmRleCA9IDA7XG4gICAgdGhpcy5jdXJyZW50UG9lbSA9IG51bGw7XG4gICAgdGhpcy5waGFzZVRpbWVyID0gMC42NTtcbiAgICB0aGlzLnJlYWRpbmdFbGFwc2VkID0gMDtcbiAgICB0aGlzLmxhc3RSZXZlYWxlZENoYXJzID0gLTE7XG4gICAgdGhpcy5jcHVQbGFucyA9IFtdO1xuXG4gICAgdGhpcy5zcGVlY2guY2FuY2VsKCk7XG4gICAgdGhpcy5hdWRpby5zdGFydEJnbSgpO1xuICAgIHRoaXMuYXVkaW8ucGxheUNsaWNrKCk7XG4gICAgdGhpcy5yZXNldFBvb2xlZFZmeCgpO1xuXG4gICAgLy8gUmVzZXQgc2NvcmVzICYgZXhwcmVzc2lvbnNcbiAgICB0aGlzLmluaXRQYXJ0aWNpcGFudHMoKTtcbiAgICB0aGlzLnVwZGF0ZVNjb3JlTGFiZWxzKCk7XG4gICAgZm9yIChjb25zdCBpZCBvZiBbJ2tpdHN1bmUnLCAndGVuZ3UnLCAnbmVrbyddIGFzIGNvbnN0KSB7XG4gICAgICB0aGlzLnNldENwdUV4cHJlc3Npb24oaWQsIDAsIDApO1xuICAgICAgY29uc3QgdyA9IHRoaXMuY3B1V2lkZ2V0c1tpZF07XG4gICAgICBpZiAodykge1xuICAgICAgICB0aGlzLnR3ZWVucy5raWxsVHdlZW5zT2Yody5idWJibGVDb250YWluZXIpO1xuICAgICAgICB3LmJ1YmJsZUNvbnRhaW5lci5zZXRBbHBoYSgwKS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBDbGVhciBwcmV2aW91cyBjYXJkc1xuICAgIGZvciAoY29uc3QgYyBvZiB0aGlzLmNhcmRzKSB7XG4gICAgICB0aGlzLnR3ZWVucy5raWxsVHdlZW5zT2YoYy5zcHJpdGUpO1xuICAgICAgYy5zcHJpdGUuZGVzdHJveSgpO1xuICAgIH1cbiAgICB0aGlzLmNhcmRzID0gW107XG5cbiAgICAvLyBTYW1wbGUgJiBzaHVmZmxlIDI0IHBvZW1zIGZyb20gYWxsIDEwMCBhbmQgYmFrZSB0aGVtIGludG8gdGhlIDI0LXNsb3QgUE9UIGF0bGFzXG4gICAgY29uc3Qgc2h1ZmZsZWRQb2VtcyA9IFBoYXNlci5VdGlscy5BcnJheS5TaHVmZmxlKFsuLi5IWUFLVU5JTl9JU1NIVV0pLnNsaWNlKDAsIENBUkRTX1BFUl9NQVRDSCk7XG4gICAgdGhpcy5iYWtlQ2FyZEF0bGFzKHNodWZmbGVkUG9lbXMpO1xuICAgIHRoaXMucmVhZGluZ1F1ZXVlID0gUGhhc2VyLlV0aWxzLkFycmF5LlNodWZmbGUoWy4uLnNodWZmbGVkUG9lbXNdKTtcblxuICAgIC8vIENyZWF0ZSBpbnRlcmFjdGl2ZSB0b3JpZnVkYSBjYXJkcyAoYWxsIDI0IHNoYXJlIENBUkRfQVRMQVNfS0VZIC0+IDEgR1BVIGJhdGNoISlcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHNodWZmbGVkUG9lbXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IHBvZW0gPSBzaHVmZmxlZFBvZW1zW2ldO1xuICAgICAgY29uc3Qgc3ByaXRlID0gdGhpcy5hZGRcbiAgICAgICAgLmltYWdlKDAsIDAsIENBUkRfQVRMQVNfS0VZLCB0aGlzLmdldFNsb3RGcmFtZU5hbWUoaSkpXG4gICAgICAgIC5zZXRPcmlnaW4oMC41LCAwLjUpXG4gICAgICAgIC5zZXREZXB0aCgxMCk7XG5cbiAgICAgIHNwcml0ZS5zZXRJbnRlcmFjdGl2ZSh7IHVzZUhhbmRDdXJzb3I6IHRydWUgfSk7XG4gICAgICBjb25zdCBjYXJkRW50aXR5OiBDYXJkRW50aXR5ID0ge1xuICAgICAgICBwb2VtLFxuICAgICAgICBzbG90SW5kZXg6IGksXG4gICAgICAgIHNwcml0ZSxcbiAgICAgICAgdGFrZW46IGZhbHNlLFxuICAgICAgICBob3ZlcmVkOiBmYWxzZSxcbiAgICAgICAgaG92ZXJBbW91bnQ6IDAsXG4gICAgICAgIGJhc2VYOiAwLFxuICAgICAgICBiYXNlWTogMCxcbiAgICAgICAgYmFzZVNjYWxlOiAwLjM1LFxuICAgICAgICBiYXNlQW5nbGU6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMi4yLCAyLjIpLFxuICAgICAgfTtcblxuICAgICAgc3ByaXRlLm9uKCdwb2ludGVyZG93bicsICgpID0+IHtcbiAgICAgICAgdGhpcy5vblBsYXllclRhcENhcmQoY2FyZEVudGl0eSk7XG4gICAgICB9KTtcbiAgICAgIHNwcml0ZS5vbigncG9pbnRlcm92ZXInLCAoKSA9PiB7XG4gICAgICAgIGlmICghY2FyZEVudGl0eS50YWtlbiAmJiB0aGlzLnNjcmVlbk1vZGUgPT09ICdwbGF5aW5nJyAmJiB0aGlzLnJvdW5kUGhhc2UgPT09ICdyZWFkaW5nJykge1xuICAgICAgICAgIGNhcmRFbnRpdHkuaG92ZXJlZCA9IHRydWU7XG4gICAgICAgICAgc3ByaXRlLnNldERlcHRoKDE0KTtcbiAgICAgICAgfVxuICAgICAgfSk7XG4gICAgICBzcHJpdGUub24oJ3BvaW50ZXJvdXQnLCAoKSA9PiB7XG4gICAgICAgIGlmICghY2FyZEVudGl0eS50YWtlbikge1xuICAgICAgICAgIGNhcmRFbnRpdHkuaG92ZXJlZCA9IGZhbHNlO1xuICAgICAgICAgIHNwcml0ZS5zZXREZXB0aCgxMCk7XG4gICAgICAgIH1cbiAgICAgIH0pO1xuXG4gICAgICB0aGlzLmNhcmRzLnB1c2goY2FyZEVudGl0eSk7XG4gICAgfVxuXG4gICAgdGhpcy5zZXRBcmVuYUFjdG9yc1Zpc2libGUodHJ1ZSk7XG4gICAgdGhpcy5sYXlvdXQodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuXG4gICAgLy8gU3VidGxlIGRlYWwtaW4gYW5pbWF0aW9uXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNhcmRzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBjYXJkID0gdGhpcy5jYXJkc1tpXTtcbiAgICAgIGNhcmQuc3ByaXRlLnNldEFscGhhKDApO1xuICAgICAgY2FyZC5zcHJpdGUuc2V0U2NhbGUoY2FyZC5iYXNlU2NhbGUgKiAwLjcyKTtcbiAgICAgIHRoaXMudHdlZW5zLmFkZCh7XG4gICAgICAgIHRhcmdldHM6IGNhcmQuc3ByaXRlLFxuICAgICAgICBhbHBoYTogMSxcbiAgICAgICAgc2NhbGVYOiBjYXJkLmJhc2VTY2FsZSxcbiAgICAgICAgc2NhbGVZOiBjYXJkLmJhc2VTY2FsZSxcbiAgICAgICAgZHVyYXRpb246IDIyMCxcbiAgICAgICAgZGVsYXk6IGkgKiAxNCxcbiAgICAgICAgZWFzZTogJ0JhY2suZWFzZU91dCcsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICB0aGlzLnVpSG9va3Mub25TY3JlZW5DaGFuZ2UoJ3BsYXlpbmcnKTtcbiAgICB0aGlzLnVpSG9va3Mub25IdWRVcGRhdGUoQ0FSRFNfUEVSX01BVENILCBDQVJEU19QRVJfTUFUQ0gsIHRoaXMuZGlmZmljdWx0eSk7XG4gICAgdGhpcy51aUhvb2tzLm9uWW9taWZ1ZGFVcGRhdGUoJ1x1OEE2Nlx1NTQwOFx1OTU4Qlx1NTlDQicsICcnLCAnXHUzMDdFXHUzMDgyXHUzMDZBXHUzMDRGXHU4QUFEXHUzMDdGXHU0RTBBXHUzMDUyXHUzMDdFXHUzMDU5XHUyMDI2JywgJ1x1ODAzM1x1MzA5Mlx1NkY4NFx1MzA3RVx1MzA1Qlx1MzA2Nlx1MzA0QVx1NUY4NVx1MzA2MVx1MzA0Rlx1MzA2MFx1MzA1NVx1MzA0NCcsIGZhbHNlKTtcbiAgICB0aGlzLmF1ZGlvLnBsYXlSb3VuZFN0YXJ0KCk7XG4gIH1cblxuICBwdWJsaWMgcmV0dXJuVG9UaXRsZSgpOiB2b2lkIHtcbiAgICB0aGlzLnNwZWVjaC5jYW5jZWwoKTtcbiAgICB0aGlzLnNjcmVlbk1vZGUgPSAndGl0bGUnO1xuICAgIHRoaXMucm91bmRQaGFzZSA9ICdpZGxlJztcbiAgICB0aGlzLmN1cnJlbnRQb2VtID0gbnVsbDtcbiAgICB0aGlzLnJlc2V0UG9vbGVkVmZ4KCk7XG5cbiAgICBmb3IgKGNvbnN0IGMgb2YgdGhpcy5jYXJkcykge1xuICAgICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKGMuc3ByaXRlKTtcbiAgICAgIGMuc3ByaXRlLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgdGhpcy5jYXJkcyA9IFtdO1xuXG4gICAgLy8gUmV1c2UgYWxyZWFkeS1iYWtlZCAxMDI0eDEwMjQgYXRsYXMgc2xvdHMgMC4uNiBmb3IgdGl0bGUgZGVjb3IgY2FyZHMgKDBtcyBiYWtpbmcsIDAgR1BVIHRleHR1cmUgdXBsb2FkcylcbiAgICB0aGlzLnNldEFyZW5hQWN0b3JzVmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5sYXlvdXQodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuICAgIHRoaXMudWlIb29rcy5vblNjcmVlbkNoYW5nZSgndGl0bGUnKTtcbiAgfVxuXG4gIHB1YmxpYyBzZXRQYXVzZWQocDogYm9vbGVhbik6IHZvaWQge1xuICAgIHRoaXMucGF1c2VkID0gcDtcbiAgfVxuXG4gIHB1YmxpYyBnZXRTdGF0ZSgpOiBHYW1lSGFuZGxlU3RhdGUge1xuICAgIGxldCByZW1haW5pbmcgPSAwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5jYXJkcy5sZW5ndGg7IGkrKykge1xuICAgICAgaWYgKCF0aGlzLmNhcmRzW2ldLnRha2VuKSByZW1haW5pbmcrKztcbiAgICB9XG4gICAgcmV0dXJuIHtcbiAgICAgIHNjcmVlbjogdGhpcy5zY3JlZW5Nb2RlLFxuICAgICAgZGlmZmljdWx0eTogdGhpcy5kaWZmaWN1bHR5LFxuICAgICAgc2NvcmU6IHRoaXMucGFydGljaXBhbnRzPy5wbGF5ZXI/LnNjb3JlID8/IDAsXG4gICAgICBsaXZlczogMyxcbiAgICAgIHJlbWFpbmluZ0NhcmRzOiByZW1haW5pbmcsXG4gICAgICByb3VuZEluZGV4OiB0aGlzLnJvdW5kSW5kZXgsXG4gICAgICB0b3RhbENhcmRzOiBDQVJEU19QRVJfTUFUQ0gsXG4gICAgICBjdXJyZW50UG9lbUlkOiB0aGlzLmN1cnJlbnRQb2VtPy5pZCA/PyBudWxsLFxuICAgICAgcm91bmRQaGFzZTogdGhpcy5yb3VuZFBoYXNlLFxuICAgICAgc2NvcmVzOiB7XG4gICAgICAgIHBsYXllcjogdGhpcy5wYXJ0aWNpcGFudHM/LnBsYXllcj8uc2NvcmUgPz8gMCxcbiAgICAgICAga2l0c3VuZTogdGhpcy5wYXJ0aWNpcGFudHM/LmtpdHN1bmU/LnNjb3JlID8/IDAsXG4gICAgICAgIHRlbmd1OiB0aGlzLnBhcnRpY2lwYW50cz8udGVuZ3U/LnNjb3JlID8/IDAsXG4gICAgICAgIG5la286IHRoaXMucGFydGljaXBhbnRzPy5uZWtvPy5zY29yZSA/PyAwLFxuICAgICAgfSxcbiAgICAgIHBsYXllcjoge1xuICAgICAgICBzY29yZTogdGhpcy5wYXJ0aWNpcGFudHM/LnBsYXllcj8uc2NvcmUgPz8gMCxcbiAgICAgICAgZm91bHM6IHRoaXMucGFydGljaXBhbnRzPy5wbGF5ZXI/LmZvdWxzID8/IDAsXG4gICAgICAgIGNvb2xkb3duU2VjOiBOdW1iZXIoKHRoaXMucGFydGljaXBhbnRzPy5wbGF5ZXI/LmNvb2xkb3duU2VjID8/IDApLnRvRml4ZWQoMikpLFxuICAgICAgfSxcbiAgICB9O1xuICB9XG5cbiAgcHVibGljIHN0ZXBTaW11bGF0aW9uKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5wYXVzZWQpIHJldHVybjtcblxuICAgIGNvbnN0IGlzUGxheWluZyA9IHRoaXMuc2NyZWVuTW9kZSA9PT0gJ3BsYXlpbmcnO1xuICAgIGNvbnN0IHcgPSB0aGlzLnNjYWxlLndpZHRoO1xuICAgIGNvbnN0IGggPSB0aGlzLnNjYWxlLmhlaWdodDtcblxuICAgIC8vIFRocm90dGxlIGRyaWZ0aW5nIHBsdW0gYmxvc3NvbXMgdG8gfjMwZnBzIG9uIGlkbGUgdGl0bGUvcmVzdWx0IHNjcmVlbnMgdG8gc2F2ZSBHUFUvYmF0dGVyeVxuICAgIGxldCBwZXRhbER0ID0gZHQ7XG4gICAgbGV0IHVwZGF0ZVBldGFscyA9IHRydWU7XG4gICAgaWYgKCFpc1BsYXlpbmcpIHtcbiAgICAgIHRoaXMuaWRsZVBldGFsQWNjICs9IGR0O1xuICAgICAgaWYgKHRoaXMuaWRsZVBldGFsQWNjIDwgMSAvIDMwKSB7XG4gICAgICAgIHVwZGF0ZVBldGFscyA9IGZhbHNlO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgcGV0YWxEdCA9IHRoaXMuaWRsZVBldGFsQWNjO1xuICAgICAgICB0aGlzLmlkbGVQZXRhbEFjYyA9IDA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgaWYgKHVwZGF0ZVBldGFscykge1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLnBldGFscy5sZW5ndGg7IGkrKykge1xuICAgICAgICBjb25zdCBwID0gdGhpcy5wZXRhbHNbaV07XG4gICAgICAgIHAuc3dheVBoYXNlICs9IHBldGFsRHQgKiAxLjQ7XG4gICAgICAgIHAuc3ByaXRlLnggKz0gKHAudnggKyBNYXRoLnNpbihwLnN3YXlQaGFzZSkgKiBwLnN3YXlBbXApICogcGV0YWxEdDtcbiAgICAgICAgcC5zcHJpdGUueSArPSBwLnZ5ICogcGV0YWxEdDtcbiAgICAgICAgcC5zcHJpdGUucm90YXRpb24gKz0gcC52Um90ICogcGV0YWxEdDtcbiAgICAgICAgaWYgKHAuc3ByaXRlLnkgPiBoICsgMzApIHtcbiAgICAgICAgICBwLnNwcml0ZS55ID0gLTMwO1xuICAgICAgICAgIHAuc3ByaXRlLnggPSBQaGFzZXIuTWF0aC5CZXR3ZWVuKDAsIE1hdGgubWF4KDEwMCwgdykpO1xuICAgICAgICB9XG4gICAgICAgIGlmIChwLnNwcml0ZS54IDwgLTMwKSBwLnNwcml0ZS54ID0gdyArIDMwO1xuICAgICAgICBpZiAocC5zcHJpdGUueCA+IHcgKyAzMCkgcC5zcHJpdGUueCA9IC0zMDtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgcG9vbGVkIGNhcHR1cmUgYnVyc3QgcGFydGljbGVzICh6ZXJvIEdDLCB6ZXJvIHR3ZWVucylcbiAgICBjb25zdCBkcmFnID0gTWF0aC5leHAoLTMuMiAqIGR0KTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuYnVyc3RQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBicCA9IHRoaXMuYnVyc3RQb29sW2ldO1xuICAgICAgaWYgKCFicC5hY3RpdmUpIGNvbnRpbnVlO1xuICAgICAgYnAubGlmZSArPSBkdDtcbiAgICAgIGlmIChicC5saWZlID49IGJwLm1heExpZmUpIHtcbiAgICAgICAgYnAuYWN0aXZlID0gZmFsc2U7XG4gICAgICAgIGJwLnNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICBjb25zdCB0ID0gYnAubGlmZSAvIGJwLm1heExpZmU7XG4gICAgICBicC52eCAqPSBkcmFnO1xuICAgICAgYnAudnkgKj0gZHJhZztcbiAgICAgIGJwLnNwcml0ZS54ICs9IGJwLnZ4ICogZHQ7XG4gICAgICBicC5zcHJpdGUueSArPSBicC52eSAqIGR0O1xuICAgICAgYnAuc3ByaXRlLnJvdGF0aW9uICs9IGJwLnZSb3QgKiBkdDtcbiAgICAgIGJwLnNwcml0ZS5zZXRBbHBoYSgxIC0gdCk7XG4gICAgICBicC5zcHJpdGUuc2V0U2NhbGUoYnAuc3RhcnRTY2FsZSAqICgxIC0gMC43MiAqIHQpKTtcbiAgICB9XG5cbiAgICBpZiAoIWlzUGxheWluZykgcmV0dXJuO1xuXG4gICAgLy8gWmVyby1hbGxvY2F0aW9uIHNtb290aCBob3ZlciBzY2FsZSBsZXJwIGZvciBhY3RpdmUgY2FyZHNcbiAgICBjb25zdCBob3ZlclN0ZXAgPSBNYXRoLm1pbigxLCBkdCAqIDE4KTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY2FyZHMubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IGNhcmQgPSB0aGlzLmNhcmRzW2ldO1xuICAgICAgaWYgKGNhcmQudGFrZW4pIGNvbnRpbnVlO1xuICAgICAgY29uc3QgdGFyZ2V0ID0gY2FyZC5ob3ZlcmVkICYmIHRoaXMucm91bmRQaGFzZSA9PT0gJ3JlYWRpbmcnID8gMSA6IDA7XG4gICAgICBpZiAoY2FyZC5ob3ZlckFtb3VudCAhPT0gdGFyZ2V0KSB7XG4gICAgICAgIGNhcmQuaG92ZXJBbW91bnQgKz0gKHRhcmdldCAtIGNhcmQuaG92ZXJBbW91bnQpICogaG92ZXJTdGVwO1xuICAgICAgICBpZiAoTWF0aC5hYnModGFyZ2V0IC0gY2FyZC5ob3ZlckFtb3VudCkgPCAwLjAxKSB7XG4gICAgICAgICAgY2FyZC5ob3ZlckFtb3VudCA9IHRhcmdldDtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBzID0gY2FyZC5iYXNlU2NhbGUgKiAoMSArIDAuMDcgKiBjYXJkLmhvdmVyQW1vdW50KTtcbiAgICAgICAgY2FyZC5zcHJpdGUuc2V0U2NhbGUocyk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gVXBkYXRlIGNvb2xkb3ducyAmIGV4cHJlc3Npb24gcmV0dXJuLXRvLW5ldXRyYWwgdGltZXJzXG4gICAgY29uc3QgaWRzOiBQYXJ0aWNpcGFudElkW10gPSBbJ3BsYXllcicsICdraXRzdW5lJywgJ3Rlbmd1JywgJ25la28nXTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGlkcy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgaWQgPSBpZHNbaV07XG4gICAgICBjb25zdCBwYXJ0ID0gdGhpcy5wYXJ0aWNpcGFudHNbaWRdO1xuICAgICAgaWYgKHBhcnQuY29vbGRvd25TZWMgPiAwKSB7XG4gICAgICAgIHBhcnQuY29vbGRvd25TZWMgPSBNYXRoLm1heCgwLCBwYXJ0LmNvb2xkb3duU2VjIC0gZHQpO1xuICAgICAgICBpZiAoaWQgPT09ICdwbGF5ZXInKSB7XG4gICAgICAgICAgdGhpcy51cGRhdGVQbGF5ZXJTdGF0dXNMYWJlbCgpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBpZiAocGFydC5leHByZXNzaW9uVGltZXIgPiAwKSB7XG4gICAgICAgIHBhcnQuZXhwcmVzc2lvblRpbWVyIC09IGR0O1xuICAgICAgICBpZiAocGFydC5leHByZXNzaW9uVGltZXIgPD0gMCAmJiBpZCAhPT0gJ3BsYXllcicpIHtcbiAgICAgICAgICB0aGlzLnNldENwdUV4cHJlc3Npb24oaWQsIDAsIDApO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgaWYgKHRoaXMucm91bmRQaGFzZSA9PT0gJ2ludHJvJykge1xuICAgICAgdGhpcy5waGFzZVRpbWVyIC09IGR0O1xuICAgICAgaWYgKHRoaXMucGhhc2VUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMuYmVnaW5OZXh0UG9lbSgpO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAodGhpcy5yb3VuZFBoYXNlID09PSAncmVhZGluZycpIHtcbiAgICAgIHRoaXMucmVhZGluZ0VsYXBzZWQgKz0gZHQ7XG4gICAgICB0aGlzLnVwZGF0ZVlvbWlmdWRhUmV2ZWFsKCk7XG4gICAgICB0aGlzLnVwZGF0ZUNwdURlY2lzaW9ucygpO1xuICAgIH0gZWxzZSBpZiAodGhpcy5yb3VuZFBoYXNlID09PSAnY2FwdHVyZWQnKSB7XG4gICAgICB0aGlzLnBoYXNlVGltZXIgLT0gZHQ7XG4gICAgICBpZiAodGhpcy5waGFzZVRpbWVyIDw9IDApIHtcbiAgICAgICAgaWYgKHRoaXMucm91bmRJbmRleCA+PSB0aGlzLnJlYWRpbmdRdWV1ZS5sZW5ndGgpIHtcbiAgICAgICAgICB0aGlzLmZpbmlzaE1hdGNoKCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgdGhpcy5yb3VuZFBoYXNlID0gJ2ludHJvJztcbiAgICAgICAgICB0aGlzLnBoYXNlVGltZXIgPSAwLjU1O1xuICAgICAgICAgIHRoaXMuYXVkaW8ucGxheVJvdW5kU3RhcnQoKTtcbiAgICAgICAgICB0aGlzLnVpSG9va3Mub25Zb21pZnVkYVVwZGF0ZShcbiAgICAgICAgICAgIGBcdTdCMkMgJHt0aGlzLnJvdW5kSW5kZXggKyAxfSBcdTk5OTZgLFxuICAgICAgICAgICAgJycsXG4gICAgICAgICAgICAnXHU2QjIxXHUzMDZFXHU2NzJEXHUzMDkyXHU4QUFEXHUzMDdGXHU0RTBBXHUzMDUyXHUzMDdFXHUzMDU5XHUyMDI2JyxcbiAgICAgICAgICAgICcnLFxuICAgICAgICAgICAgZmFsc2UsXG4gICAgICAgICAgKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyB1cGRhdGUoX3RpbWU6IG51bWJlciwgZGVsdGE6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGR0ID0gTWF0aC5taW4oMC4xLCBkZWx0YSAvIDEwMDApO1xuICAgIHRoaXMuc3RlcFNpbXVsYXRpb24oZHQpO1xuICB9XG5cbiAgcHJpdmF0ZSBiZWdpbk5leHRQb2VtKCk6IHZvaWQge1xuICAgIGlmICh0aGlzLnJvdW5kSW5kZXggPj0gdGhpcy5yZWFkaW5nUXVldWUubGVuZ3RoKSB7XG4gICAgICB0aGlzLmZpbmlzaE1hdGNoKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgdGhpcy5jdXJyZW50UG9lbSA9IHRoaXMucmVhZGluZ1F1ZXVlW3RoaXMucm91bmRJbmRleF07XG4gICAgdGhpcy5yb3VuZEluZGV4ICs9IDE7XG4gICAgdGhpcy5yb3VuZFBoYXNlID0gJ3JlYWRpbmcnO1xuICAgIHRoaXMucmVhZGluZ0VsYXBzZWQgPSAwO1xuICAgIHRoaXMubGFzdFJldmVhbGVkQ2hhcnMgPSAtMTtcblxuICAgIC8vIFNjaGVkdWxlIENQVSBBSSBwbGFucyB1c2luZyBkeW5hbWljIGtpbWFyaS1qaVxuICAgIHRoaXMuc2NoZWR1bGVDcHVQbGFucyh0aGlzLmN1cnJlbnRQb2VtKTtcblxuICAgIC8vIFNwZWFrIGFsb3VkIGluIEphcGFuZXNlXG4gICAgdGhpcy5zcGVlY2gucmVhZFBvZW0odGhpcy5jdXJyZW50UG9lbS5rYW1pUmVhZGluZywgdGhpcy5jdXJyZW50UG9lbS5zaGltb1JlYWRpbmcpO1xuICAgIHRoaXMudXBkYXRlWW9taWZ1ZGFSZXZlYWwoKTtcbiAgfVxuXG4gIHByaXZhdGUgc2NoZWR1bGVDcHVQbGFucyhwb2VtOiBQb2VtKTogdm9pZCB7XG4gICAgY29uc3QgcmVtYWluaW5nUG9lbXMgPSB0aGlzLmNhcmRzLmZpbHRlcigoYykgPT4gIWMudGFrZW4pLm1hcCgoYykgPT4gYy5wb2VtKTtcbiAgICBjb25zdCBkeW5hbWljS2ltYXJpamlMZW4gPSBjb21wdXRlRHluYW1pY0tpbWFyaWppTGVuKHBvZW0sIHJlbWFpbmluZ1BvZW1zKTtcbiAgICBjb25zdCBraW1hcmlqaVRpbWVTZWMgPSBkeW5hbWljS2ltYXJpamlMZW4gLyBDSEFSU19QRVJfU0VDO1xuICAgIGNvbnN0IGthbWlFbmRUaW1lU2VjID0gcG9lbS5rYW1pUmVhZGluZy5sZW5ndGggLyBDSEFSU19QRVJfU0VDO1xuXG4gICAgY29uc3QgY3B1SWRzOiBBcnJheTxFeGNsdWRlPFBhcnRpY2lwYW50SWQsICdwbGF5ZXInPj4gPSBbJ2tpdHN1bmUnLCAndGVuZ3UnLCAnbmVrbyddO1xuICAgIHRoaXMuY3B1UGxhbnMgPSBjcHVJZHMubWFwKChpZCkgPT4ge1xuICAgICAgY29uc3Qgc3BlZWRCaWFzID0gaWQgPT09ICd0ZW5ndScgPyAwLjkgOiBpZCA9PT0gJ2tpdHN1bmUnID8gMC45OCA6IDEuMDU7XG4gICAgICBsZXQgdHJpZ2dlckVsYXBzZWQ6IG51bWJlcjtcbiAgICAgIGxldCBmb3VsQ2hhbmNlOiBudW1iZXI7XG5cbiAgICAgIGlmICh0aGlzLmRpZmZpY3VsdHkgPT09ICdlYXN5Jykge1xuICAgICAgICB0cmlnZ2VyRWxhcHNlZCA9IGthbWlFbmRUaW1lU2VjICsgUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuOSwgMi45KSAqIHNwZWVkQmlhcztcbiAgICAgICAgZm91bENoYW5jZSA9IDAuMTI7XG4gICAgICB9IGVsc2UgaWYgKHRoaXMuZGlmZmljdWx0eSA9PT0gJ25vcm1hbCcpIHtcbiAgICAgICAgdHJpZ2dlckVsYXBzZWQgPSBNYXRoLm1heCgxLjUsIGtpbWFyaWppVGltZVNlYyArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigxLjQ1LCAzLjApICogc3BlZWRCaWFzKTtcbiAgICAgICAgZm91bENoYW5jZSA9IDAuMDY7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBjb25zdCBlYXJseUdhbWJsZSA9IGlkID09PSAndGVuZ3UnICYmIE1hdGgucmFuZG9tKCkgPCAwLjIgPyAtMC4xOCA6IDA7XG4gICAgICAgIHRyaWdnZXJFbGFwc2VkID0gTWF0aC5tYXgoXG4gICAgICAgICAgMC41NSxcbiAgICAgICAgICBraW1hcmlqaVRpbWVTZWMgKyBlYXJseUdhbWJsZSArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjM4LCAxLjA4KSAqIHNwZWVkQmlhcyxcbiAgICAgICAgKTtcbiAgICAgICAgZm91bENoYW5jZSA9IDAuMDM7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHdpbGxGb3VsID0gcmVtYWluaW5nUG9lbXMubGVuZ3RoID4gMiAmJiBNYXRoLnJhbmRvbSgpIDwgZm91bENoYW5jZTtcbiAgICAgIGNvbnN0IGZvdWxFbGFwc2VkID0gd2lsbEZvdWxcbiAgICAgICAgPyBNYXRoLm1heCgwLjgsIHRyaWdnZXJFbGFwc2VkIC0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuMzUsIDAuODUpKVxuICAgICAgICA6IDk5OTtcblxuICAgICAgcmV0dXJuIHtcbiAgICAgICAgaWQsXG4gICAgICAgIHRyaWdnZXJFbGFwc2VkLFxuICAgICAgICB3aWxsRm91bCxcbiAgICAgICAgZm91bEVsYXBzZWQsXG4gICAgICAgIGZvdWxlZFRoaXNSb3VuZDogZmFsc2UsXG4gICAgICB9O1xuICAgIH0pO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVZb21pZnVkYVJldmVhbCgpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMuY3VycmVudFBvZW0pIHJldHVybjtcbiAgICBjb25zdCBmdWxsU3RyID0gYCR7dGhpcy5jdXJyZW50UG9lbS5rYW1pUmVhZGluZ31cdTMwMDAke3RoaXMuY3VycmVudFBvZW0uc2hpbW9SZWFkaW5nfWA7XG4gICAgY29uc3QgcmV2ZWFsZWRDb3VudCA9IE1hdGgubWluKGZ1bGxTdHIubGVuZ3RoLCBNYXRoLm1heCgxLCBNYXRoLmZsb29yKHRoaXMucmVhZGluZ0VsYXBzZWQgKiBDSEFSU19QRVJfU0VDKSArIDEpKTtcblxuICAgIGlmIChyZXZlYWxlZENvdW50ID09PSB0aGlzLmxhc3RSZXZlYWxlZENoYXJzKSByZXR1cm47XG4gICAgdGhpcy5sYXN0UmV2ZWFsZWRDaGFycyA9IHJldmVhbGVkQ291bnQ7XG5cbiAgICBjb25zdCB2aXNpYmxlID0gZnVsbFN0ci5zbGljZSgwLCByZXZlYWxlZENvdW50KTtcbiAgICBjb25zdCBrTGVuID0gdGhpcy5jdXJyZW50UG9lbS5raW1hcmlqaS5sZW5ndGg7XG5cbiAgICBsZXQga2ltYXJpamlUZXh0ID0gJyc7XG4gICAgbGV0IHJlc3RUZXh0ID0gdmlzaWJsZTtcbiAgICBpZiAodGhpcy5kaWZmaWN1bHR5ID09PSAnZWFzeScpIHtcbiAgICAgIGtpbWFyaWppVGV4dCA9IHZpc2libGUuc2xpY2UoMCwgTWF0aC5taW4oa0xlbiwgdmlzaWJsZS5sZW5ndGgpKTtcbiAgICAgIHJlc3RUZXh0ID0gdmlzaWJsZS5zbGljZShraW1hcmlqaVRleHQubGVuZ3RoKTtcbiAgICB9XG5cbiAgICBjb25zdCBzdWIgPVxuICAgICAgdGhpcy5kaWZmaWN1bHR5ID09PSAnZWFzeSdcbiAgICAgICAgPyBgXHU2QzdBXHUzMDdFXHUzMDhBXHU1QjU3XHVGRjFBXHUzMDBDJHt0aGlzLmN1cnJlbnRQb2VtLmtpbWFyaWppfVx1MzAwRCBcdUZGMEYgJHt0aGlzLmN1cnJlbnRQb2VtLnBvZXR9YFxuICAgICAgICA6IGBcdThBNjBcdTMwN0ZcdTRFQkFcdUZGMUEke3RoaXMuY3VycmVudFBvZW0ucG9ldH1gO1xuXG4gICAgdGhpcy51aUhvb2tzLm9uWW9taWZ1ZGFVcGRhdGUoXG4gICAgICBgXHU3QjJDICR7dGhpcy5yb3VuZEluZGV4fSBcdTk5OTZcdTMwRkJcdThBQURcdTMwN0ZcdTRFMEFcdTMwNTJcdTRFMkRgLFxuICAgICAga2ltYXJpamlUZXh0LFxuICAgICAgcmVzdFRleHQsXG4gICAgICBzdWIsXG4gICAgICBmYWxzZSxcbiAgICAgIHRoaXMuY3VycmVudFBvZW0uYXJ0SW5kZXgsXG4gICAgICB7IHRleHQ6IHRoaXMuY3VycmVudFBvZW0uZ29ybywgcmVhZGluZzogdGhpcy5jdXJyZW50UG9lbS5nb3JvUmVhZGluZywga2ltYXJpamk6IHRoaXMuY3VycmVudFBvZW0ua2ltYXJpamkgfSxcbiAgICApO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVDcHVEZWNpc2lvbnMoKTogdm9pZCB7XG4gICAgaWYgKCF0aGlzLmN1cnJlbnRQb2VtKSByZXR1cm47XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNwdVBsYW5zLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBwbGFuID0gdGhpcy5jcHVQbGFuc1tpXTtcbiAgICAgIGNvbnN0IHBhcnQgPSB0aGlzLnBhcnRpY2lwYW50c1twbGFuLmlkXTtcbiAgICAgIGlmIChwYXJ0LmNvb2xkb3duU2VjID4gMCkgY29udGludWU7XG5cbiAgICAgIGlmIChwbGFuLndpbGxGb3VsICYmICFwbGFuLmZvdWxlZFRoaXNSb3VuZCAmJiB0aGlzLnJlYWRpbmdFbGFwc2VkID49IHBsYW4uZm91bEVsYXBzZWQpIHtcbiAgICAgICAgcGxhbi5mb3VsZWRUaGlzUm91bmQgPSB0cnVlO1xuICAgICAgICBjb25zdCB3cm9uZ0NhcmRzID0gdGhpcy5jYXJkcy5maWx0ZXIoKGMpID0+ICFjLnRha2VuICYmIGMucG9lbS5pZCAhPT0gdGhpcy5jdXJyZW50UG9lbSEuaWQpO1xuICAgICAgICBpZiAod3JvbmdDYXJkcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgY29uc3Qgd3JvbmcgPSBQaGFzZXIuVXRpbHMuQXJyYXkuR2V0UmFuZG9tKHdyb25nQ2FyZHMpO1xuICAgICAgICAgIHRoaXMudHJpZ2dlckZvdWwocGxhbi5pZCwgd3JvbmcpO1xuICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGlmICh0aGlzLnJlYWRpbmdFbGFwc2VkID49IHBsYW4udHJpZ2dlckVsYXBzZWQpIHtcbiAgICAgICAgY29uc3QgdGFyZ2V0Q2FyZCA9IHRoaXMuY2FyZHMuZmluZCgoYykgPT4gIWMudGFrZW4gJiYgYy5wb2VtLmlkID09PSB0aGlzLmN1cnJlbnRQb2VtIS5pZCk7XG4gICAgICAgIGlmICh0YXJnZXRDYXJkKSB7XG4gICAgICAgICAgdGhpcy5jYXB0dXJlQ2FyZChwbGFuLmlkLCB0YXJnZXRDYXJkKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIG9uUGxheWVyVGFwQ2FyZChjYXJkOiBDYXJkRW50aXR5KTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2NyZWVuTW9kZSAhPT0gJ3BsYXlpbmcnIHx8IHRoaXMucm91bmRQaGFzZSAhPT0gJ3JlYWRpbmcnIHx8IGNhcmQudGFrZW4gfHwgIXRoaXMuY3VycmVudFBvZW0pIHtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgaWYgKHRoaXMucGFydGljaXBhbnRzLnBsYXllci5jb29sZG93blNlYyA+IDApIHtcbiAgICAgIHRoaXMuc2hha2VPYmplY3QodGhpcy5wbGF5ZXJCYWRnZUNvbnRhaW5lciwgdGhpcy5wbGF5ZXJBbmNob3IueCwgNik7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKGNhcmQucG9lbS5pZCA9PT0gdGhpcy5jdXJyZW50UG9lbS5pZCkge1xuICAgICAgdGhpcy5jYXB0dXJlQ2FyZCgncGxheWVyJywgY2FyZCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMudHJpZ2dlckZvdWwoJ3BsYXllcicsIGNhcmQpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc2hvd0Zsb2F0aW5nQ2FsbG91dCh4OiBudW1iZXIsIHk6IG51bWJlciwgbGFiZWw6IHN0cmluZywgaXNGb3VsOiBib29sZWFuKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuY2FsbG91dFBvb2wubGVuZ3RoID09PSAwKSByZXR1cm47XG4gICAgY29uc3QgdHh0ID0gdGhpcy5jYWxsb3V0UG9vbFt0aGlzLmNhbGxvdXRDdXJzb3IgJSB0aGlzLmNhbGxvdXRQb29sLmxlbmd0aF07XG4gICAgdGhpcy5jYWxsb3V0Q3Vyc29yID0gKHRoaXMuY2FsbG91dEN1cnNvciArIDEpICUgdGhpcy5jYWxsb3V0UG9vbC5sZW5ndGg7XG5cbiAgICB0aGlzLnR3ZWVucy5raWxsVHdlZW5zT2YodHh0KTtcbiAgICB0eHRcbiAgICAgIC5zZXRUZXh0KGxhYmVsKVxuICAgICAgLnNldFBvc2l0aW9uKHgsIHkpXG4gICAgICAuc2V0QWxwaGEoMSlcbiAgICAgIC5zZXRTY2FsZSgxKVxuICAgICAgLnNldEFuZ2xlKGlzRm91bCA/IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtOCwgOCkgOiAwKVxuICAgICAgLnNldEJhY2tncm91bmRDb2xvcihpc0ZvdWwgPyAnI2M5MzMyNicgOiAnJylcbiAgICAgIC5zZXRQYWRkaW5nKGlzRm91bCA/IHsgeDogOCwgeTogNCB9IDogeyB4OiAwLCB5OiAwIH0pXG4gICAgICAuc2V0U3Ryb2tlKGlzRm91bCA/ICcjNWMwZTA4JyA6ICcjOGUxZTE1JywgaXNGb3VsID8gMiA6IDUpXG4gICAgICAuc2V0Rm9udFNpemUoaXNGb3VsID8gJzE4cHgnIDogJzIycHgnKVxuICAgICAgLnNldFZpc2libGUodHJ1ZSk7XG5cbiAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgdGFyZ2V0czogdHh0LFxuICAgICAgeTogeSAtIChpc0ZvdWwgPyAyOCA6IDU0KSxcbiAgICAgIGFscGhhOiAwLFxuICAgICAgc2NhbGU6IDEuMTYsXG4gICAgICBkdXJhdGlvbjogaXNGb3VsID8gOTAwIDogMTAwMCxcbiAgICAgIGVhc2U6ICdDdWJpYy5lYXNlT3V0JyxcbiAgICAgIG9uQ29tcGxldGU6ICgpID0+IHtcbiAgICAgICAgdHh0LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfSxcbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgdHJpZ2dlckZvdWwod2hvOiBQYXJ0aWNpcGFudElkLCB3cm9uZ0NhcmQ6IENhcmRFbnRpdHkpOiB2b2lkIHtcbiAgICBjb25zdCBwYXJ0ID0gdGhpcy5wYXJ0aWNpcGFudHNbd2hvXTtcbiAgICBwYXJ0LmZvdWxzICs9IDE7XG4gICAgcGFydC5jb29sZG93blNlYyA9IDEuNjtcblxuICAgIHRoaXMuYXVkaW8ucGxheVNsaWRlKCk7XG4gICAgdGhpcy5hdWRpby5wbGF5Rm91bCgpO1xuICAgIG5hdmlnYXRvci52aWJyYXRlPy4oNDApO1xuXG4gICAgLy8gUXVpY2sgcmVhY2hpbmcgaGFuZCB0aGF0IHN0b3BzIHNob3J0IGluIGVtYmFycmFzc21lbnRcbiAgICB0aGlzLmFuaW1hdGVIYW5kUmVhY2god2hvLCB3cm9uZ0NhcmQuYmFzZVgsIHdyb25nQ2FyZC5iYXNlWSwgdHJ1ZSk7XG5cbiAgICAvLyBXb2JibGUgdGhlIHdyb25nIGNhcmQgKyBwb29sZWQgcmVkIFwiXHUzMDRBXHU2MjRCXHUzMDY0XHUzMDREXHVGRjAxXCIgc3RhbXBcbiAgICB0aGlzLnNoYWtlT2JqZWN0KHdyb25nQ2FyZC5zcHJpdGUsIHdyb25nQ2FyZC5iYXNlWCwgOCk7XG4gICAgdGhpcy5zaG93RmxvYXRpbmdDYWxsb3V0KHdyb25nQ2FyZC5iYXNlWCwgd3JvbmdDYXJkLmJhc2VZLCAnXHUyNzE1IFx1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RFx1RkYwMScsIHRydWUpO1xuXG4gICAgaWYgKHdobyA9PT0gJ3BsYXllcicpIHtcbiAgICAgIHRoaXMudXBkYXRlUGxheWVyU3RhdHVzTGFiZWwoKTtcbiAgICAgIHRoaXMuc2hha2VPYmplY3QodGhpcy5wbGF5ZXJCYWRnZUNvbnRhaW5lciwgdGhpcy5wbGF5ZXJBbmNob3IueCwgOCk7XG4gICAgICBjb25zdCBzbWlya2VyID0gUGhhc2VyLlV0aWxzLkFycmF5LkdldFJhbmRvbShbJ2tpdHN1bmUnLCAndGVuZ3UnLCAnbmVrbyddIGFzIGNvbnN0KTtcbiAgICAgIHRoaXMuc2V0Q3B1RXhwcmVzc2lvbihzbWlya2VyLCAxLCAwLjkpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnNldENwdUV4cHJlc3Npb24od2hvLCAzLCAxLjUpO1xuICAgICAgdGhpcy5zaG93Q3B1QnViYmxlKHdobywgUGhhc2VyLlV0aWxzLkFycmF5LkdldFJhbmRvbShwYXJ0LmZvdWxMaW5lcykpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgY2FwdHVyZUNhcmQod2lubmVyOiBQYXJ0aWNpcGFudElkLCBjYXJkOiBDYXJkRW50aXR5KTogdm9pZCB7XG4gICAgaWYgKGNhcmQudGFrZW4gfHwgIXRoaXMuY3VycmVudFBvZW0pIHJldHVybjtcblxuICAgIGNhcmQudGFrZW4gPSB0cnVlO1xuICAgIGNhcmQuaG92ZXJlZCA9IGZhbHNlO1xuICAgIGNhcmQuc3ByaXRlLmRpc2FibGVJbnRlcmFjdGl2ZSgpO1xuICAgIHRoaXMucm91bmRQaGFzZSA9ICdjYXB0dXJlZCc7XG4gICAgdGhpcy5waGFzZVRpbWVyID0gMi4wNTtcblxuICAgIGNvbnN0IHBhcnQgPSB0aGlzLnBhcnRpY2lwYW50c1t3aW5uZXJdO1xuICAgIHBhcnQuc2NvcmUgKz0gMTtcbiAgICB0aGlzLnVwZGF0ZVNjb3JlTGFiZWxzKCk7XG5cbiAgICBsZXQgcmVtYWluaW5nID0gMDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY2FyZHMubGVuZ3RoOyBpKyspIHtcbiAgICAgIGlmICghdGhpcy5jYXJkc1tpXS50YWtlbikgcmVtYWluaW5nKys7XG4gICAgfVxuICAgIHRoaXMudWlIb29rcy5vbkh1ZFVwZGF0ZShyZW1haW5pbmcsIENBUkRTX1BFUl9NQVRDSCwgdGhpcy5kaWZmaWN1bHR5KTtcblxuICAgIC8vIFNGWDogdGF0YW1pIHNsaWRlIFwiXHUzMEI3XHUzMEU1XHUzMEMzXHVGRjAxXCIgKyBjcmlzcCBzbGFwIFwiXHUzMEQxXHUzMEI3XHUzMEMzXHVGRjAxXCIgKyB3aW4gY2hpbWVcbiAgICB0aGlzLmF1ZGlvLnBsYXlTbGlkZSgpO1xuICAgIHRoaXMudGltZS5kZWxheWVkQ2FsbCg5MCwgKCkgPT4ge1xuICAgICAgdGhpcy5hdWRpby5wbGF5U2xhcCgpO1xuICAgICAgaWYgKHdpbm5lciA9PT0gJ3BsYXllcicpIHtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5Q2FwdHVyZSgpO1xuICAgICAgICBuYXZpZ2F0b3IudmlicmF0ZT8uKDIwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheUNwdVRha2UoKTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIC8vIFNwZWFrIDJuZCBoYWxmIChcdTRFMEJcdTMwNkVcdTUzRTUpICsgY2VsZWJyYXRvcnkgd2lubmVyIGNhbGxvdXRcbiAgICB0aGlzLnNwZWVjaC5zcGVha0NhcHR1cmVDYWxsb3V0KHRoaXMuY3VycmVudFBvZW0uc2hpbW9SZWFkaW5nLCBwYXJ0LnNob3J0TmFtZSwgd2lubmVyID09PSAncGxheWVyJyk7XG5cbiAgICAvLyBVcGRhdGUgWW9taWZ1ZGEgQmFubmVyIHdpdGggMm5kIGhhbGYgKFx1NEUwQlx1MzA2RVx1NTNFNSkgKyB3aW5uZXJcbiAgICBjb25zdCB3aW5uZXJCYW5uZXJUZXh0ID1cbiAgICAgIHdpbm5lciA9PT0gJ3BsYXllcicgPyAnXHUyNjA1IFx1MzA0Mlx1MzA2QVx1MzA1Rlx1MzA0Q1x1NzM3Mlx1NUY5N1x1RkYwMSBcdTI2MDUnIDogYCR7cGFydC5uYW1lfVx1MzA0Q1x1NzM3Mlx1NUY5N1x1RkYwMWA7XG4gICAgdGhpcy51aUhvb2tzLm9uWW9taWZ1ZGFVcGRhdGUoXG4gICAgICB3aW5uZXJCYW5uZXJUZXh0LFxuICAgICAgJycsXG4gICAgICBgXHUzMDBDJHt0aGlzLmN1cnJlbnRQb2VtLnNoaW1vfVx1MzAwRGAsXG4gICAgICBgXHU0RTBBXHUzMDZFXHU1M0U1XHVGRjFBJHt0aGlzLmN1cnJlbnRQb2VtLmthbWl9XHVGRjA4JHt0aGlzLmN1cnJlbnRQb2VtLnBvZXR9XHVGRjA5YCxcbiAgICAgIHRydWUsXG4gICAgICB0aGlzLmN1cnJlbnRQb2VtLmFydEluZGV4LFxuICAgICAgeyB0ZXh0OiB0aGlzLmN1cnJlbnRQb2VtLmdvcm8sIHJlYWRpbmc6IHRoaXMuY3VycmVudFBvZW0uZ29yb1JlYWRpbmcsIGtpbWFyaWppOiB0aGlzLmN1cnJlbnRQb2VtLmtpbWFyaWppIH0sXG4gICAgKTtcblxuICAgIC8vIFN0eWxpemVkIHJlYWNoaW5nIGhhbmQgc2hvb3RzIGFjcm9zcyB0aGUgdGF0YW1pIVxuICAgIHRoaXMuYW5pbWF0ZUhhbmRSZWFjaCh3aW5uZXIsIGNhcmQuYmFzZVgsIGNhcmQuYmFzZVksIGZhbHNlKTtcblxuICAgIC8vIENlbGVicmF0b3J5IHBvb2xlZCBidXJzdCBvZiBwbHVtIGJsb3Nzb21zIGF0IGNhcmQgaW1wYWN0XG4gICAgdGhpcy5zcGF3bkNhcHR1cmVCdXJzdChjYXJkLmJhc2VYLCBjYXJkLmJhc2VZLCB3aW5uZXIgPT09ICdwbGF5ZXInKTtcblxuICAgIC8vIEZseSBjYXJkIHRvd2FyZCB3aW5uZXIncyBzdGFjayBhZnRlciBoYW5kIHNsYXBzIGl0XG4gICAgY29uc3QgZGVzdCA9IHRoaXMuZ2V0UGFydGljaXBhbnRBbmNob3Iod2lubmVyKTtcbiAgICBjYXJkLnNwcml0ZS5zZXREZXB0aCgyNCk7XG4gICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKGNhcmQuc3ByaXRlKTtcbiAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgdGFyZ2V0czogY2FyZC5zcHJpdGUsXG4gICAgICB4OiBkZXN0LngsXG4gICAgICB5OiBkZXN0LnksXG4gICAgICBzY2FsZVg6IGNhcmQuYmFzZVNjYWxlICogMC40OCxcbiAgICAgIHNjYWxlWTogY2FyZC5iYXNlU2NhbGUgKiAwLjQ4LFxuICAgICAgYW5nbGU6IGNhcmQuYmFzZUFuZ2xlICsgUGhhc2VyLk1hdGguQmV0d2VlbigtMzUsIDM1KSxcbiAgICAgIGFscGhhOiAwLFxuICAgICAgZGVsYXk6IDE0MCxcbiAgICAgIGR1cmF0aW9uOiA0NjAsXG4gICAgICBlYXNlOiAnQ3ViaWMuZWFzZUluJyxcbiAgICAgIG9uQ29tcGxldGU6ICgpID0+IHtcbiAgICAgICAgY2FyZC5zcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gRmxvYXRpbmcgY2FwdHVyZSBsYWJlbCAocG9vbGVkKVxuICAgIHRoaXMuc2hvd0Zsb2F0aW5nQ2FsbG91dChcbiAgICAgIGNhcmQuYmFzZVgsXG4gICAgICBjYXJkLmJhc2VZIC0gMTIsXG4gICAgICB3aW5uZXIgPT09ICdwbGF5ZXInID8gJ1x1MzA0QVx1ODk4Qlx1NEU4Qlx1RkYwMScgOiBgJHtwYXJ0LnNob3J0TmFtZX1cdTczNzJcdTVGOTdcdUZGMDFgLFxuICAgICAgZmFsc2UsXG4gICAgKTtcblxuICAgIC8vIEV4cHJlc3NpdmUgQ1BVIHJlYWN0aW9ucyFcbiAgICBmb3IgKGNvbnN0IGlkIG9mIFsna2l0c3VuZScsICd0ZW5ndScsICduZWtvJ10gYXMgY29uc3QpIHtcbiAgICAgIGlmIChpZCA9PT0gd2lubmVyKSB7XG4gICAgICAgIHRoaXMuc2V0Q3B1RXhwcmVzc2lvbihpZCwgMSwgMS44NSk7XG4gICAgICAgIHRoaXMuc2hvd0NwdUJ1YmJsZShpZCwgUGhhc2VyLlV0aWxzLkFycmF5LkdldFJhbmRvbSh0aGlzLnBhcnRpY2lwYW50c1tpZF0ud2luTGluZXMpKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuc2V0Q3B1RXhwcmVzc2lvbihpZCwgMiwgMS41KTtcbiAgICAgICAgaWYgKHdpbm5lciA9PT0gJ3BsYXllcicgfHwgTWF0aC5yYW5kb20oKSA8IDAuNTUpIHtcbiAgICAgICAgICB0aGlzLnNob3dDcHVCdWJibGUoaWQsIFBoYXNlci5VdGlscy5BcnJheS5HZXRSYW5kb20odGhpcy5wYXJ0aWNpcGFudHNbaWRdLnNob2NrTGluZXMpKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgYW5pbWF0ZUhhbmRSZWFjaCh3aG86IFBhcnRpY2lwYW50SWQsIHRhcmdldFg6IG51bWJlciwgdGFyZ2V0WTogbnVtYmVyLCBpc0ZvdWw6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBjb25zdCBoYW5kID0gdGhpcy5oYW5kUG9vbFt3aG9dO1xuICAgIGlmICghaGFuZCkgcmV0dXJuO1xuXG4gICAgY29uc3Qgc3RhcnQgPSB0aGlzLmdldFBhcnRpY2lwYW50QW5jaG9yKHdobyk7XG4gICAgY29uc3QgYW5nbGVSYWQgPSBNYXRoLmF0YW4yKHRhcmdldFkgLSBzdGFydC55LCB0YXJnZXRYIC0gc3RhcnQueCk7XG4gICAgY29uc3Qgcm90YXRpb24gPSBhbmdsZVJhZCArIE1hdGguUEkgLyAyO1xuXG4gICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKGhhbmQpO1xuICAgIGhhbmRcbiAgICAgIC5zZXRQb3NpdGlvbihzdGFydC54LCBzdGFydC55KVxuICAgICAgLnNldFJvdGF0aW9uKHJvdGF0aW9uKVxuICAgICAgLnNldFNjYWxlKE1hdGgubWluKDAuNjIsIE1hdGgubWF4KDAuMzYsIHRoaXMuc2NhbGUuaGVpZ2h0IC8gMTM1MCkpKVxuICAgICAgLnNldEFscGhhKDEpXG4gICAgICAuc2V0VmlzaWJsZSh0cnVlKTtcblxuICAgIHRoaXMudHdlZW5zLmFkZCh7XG4gICAgICB0YXJnZXRzOiBoYW5kLFxuICAgICAgeDogdGFyZ2V0WCxcbiAgICAgIHk6IHRhcmdldFksXG4gICAgICBkdXJhdGlvbjogaXNGb3VsID8gMTE1IDogMTMwLFxuICAgICAgZWFzZTogJ0N1YmljLmVhc2VPdXQnLFxuICAgICAgb25Db21wbGV0ZTogKCkgPT4ge1xuICAgICAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgICAgIHRhcmdldHM6IGhhbmQsXG4gICAgICAgICAgeDogc3RhcnQueCxcbiAgICAgICAgICB5OiBzdGFydC55LFxuICAgICAgICAgIGFscGhhOiAwLjIsXG4gICAgICAgICAgZGVsYXk6IGlzRm91bCA/IDkwIDogMTcwLFxuICAgICAgICAgIGR1cmF0aW9uOiAyMTAsXG4gICAgICAgICAgZWFzZTogJ0N1YmljLmVhc2VJbicsXG4gICAgICAgICAgb25Db21wbGV0ZTogKCkgPT4ge1xuICAgICAgICAgICAgaGFuZC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgICAgICB9LFxuICAgICAgICB9KTtcbiAgICAgIH0sXG4gICAgfSk7XG4gIH1cblxuICBwcml2YXRlIHNwYXduQ2FwdHVyZUJ1cnN0KHg6IG51bWJlciwgeTogbnVtYmVyLCBpc1BsYXllcjogYm9vbGVhbik6IHZvaWQge1xuICAgIGNvbnN0IGNvdW50ID0gaXNQbGF5ZXIgPyA5IDogNTtcbiAgICBsZXQgc3Bhd25lZCA9IDA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmJ1cnN0UG9vbC5sZW5ndGggJiYgc3Bhd25lZCA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IGJwID0gdGhpcy5idXJzdFBvb2xbaV07XG4gICAgICBpZiAoYnAuYWN0aXZlKSBjb250aW51ZTtcblxuICAgICAgY29uc3QgYW5nID0gKE1hdGguUEkgKiAyICogc3Bhd25lZCkgLyBjb3VudCArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMC4yMiwgMC4yMik7XG4gICAgICBjb25zdCBzcGVlZCA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigxMjAsIDI2MCk7XG4gICAgICBicC5hY3RpdmUgPSB0cnVlO1xuICAgICAgYnAudnggPSBNYXRoLmNvcyhhbmcpICogc3BlZWQ7XG4gICAgICBicC52eSA9IE1hdGguc2luKGFuZykgKiBzcGVlZDtcbiAgICAgIGJwLnZSb3QgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTQuNSwgNC41KTtcbiAgICAgIGJwLmxpZmUgPSAwO1xuICAgICAgYnAubWF4TGlmZSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjQ1LCAwLjYyKTtcbiAgICAgIGJwLnN0YXJ0U2NhbGUgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC4wOCwgMC4xNCk7XG5cbiAgICAgIGJwLnNwcml0ZVxuICAgICAgICAuc2V0UG9zaXRpb24oeCwgeSlcbiAgICAgICAgLnNldFJvdGF0aW9uKFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLCBNYXRoLlBJICogMikpXG4gICAgICAgIC5zZXRBbHBoYSgxKVxuICAgICAgICAuc2V0U2NhbGUoYnAuc3RhcnRTY2FsZSlcbiAgICAgICAgLnNldFZpc2libGUodHJ1ZSk7XG5cbiAgICAgIHNwYXduZWQrKztcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHNldENwdUV4cHJlc3Npb24oaWQ6IEV4Y2x1ZGU8UGFydGljaXBhbnRJZCwgJ3BsYXllcic+LCBmcmFtZTogRXhwcmVzc2lvbkluZGV4LCBkdXJhdGlvblNlYzogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcGFydCA9IHRoaXMucGFydGljaXBhbnRzW2lkXTtcbiAgICBjb25zdCB3aWRnZXQgPSB0aGlzLmNwdVdpZGdldHNbaWRdO1xuICAgIGlmICghcGFydCB8fCAhd2lkZ2V0KSByZXR1cm47XG5cbiAgICBwYXJ0LmV4cHJlc3Npb24gPSBmcmFtZTtcbiAgICBwYXJ0LmV4cHJlc3Npb25UaW1lciA9IGR1cmF0aW9uU2VjO1xuICAgIHdpZGdldC5wb3J0cmFpdC5zZXRGcmFtZShmcmFtZSk7XG5cbiAgICBpZiAoZnJhbWUgPT09IDEpIHtcbiAgICAgIHRoaXMudHdlZW5zLmtpbGxUd2VlbnNPZih3aWRnZXQucG9ydHJhaXQpO1xuICAgICAgd2lkZ2V0LnBvcnRyYWl0LnkgPSAwO1xuICAgICAgdGhpcy50d2VlbnMuYWRkKHtcbiAgICAgICAgdGFyZ2V0czogd2lkZ2V0LnBvcnRyYWl0LFxuICAgICAgICB5OiAtOCxcbiAgICAgICAgZHVyYXRpb246IDEyMCxcbiAgICAgICAgeW95bzogdHJ1ZSxcbiAgICAgICAgcmVwZWF0OiAxLFxuICAgICAgICBlYXNlOiAnUXVhZC5lYXNlT3V0JyxcbiAgICAgIH0pO1xuICAgIH0gZWxzZSBpZiAoZnJhbWUgPT09IDIgfHwgZnJhbWUgPT09IDMpIHtcbiAgICAgIHRoaXMuc2hha2VPYmplY3Qod2lkZ2V0LmNvbnRhaW5lciwgd2lkZ2V0LmJhc2VYLCA2KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHNob3dDcHVCdWJibGUoaWQ6IEV4Y2x1ZGU8UGFydGljaXBhbnRJZCwgJ3BsYXllcic+LCB0ZXh0OiBzdHJpbmcpOiB2b2lkIHtcbiAgICBjb25zdCB3aWRnZXQgPSB0aGlzLmNwdVdpZGdldHNbaWRdO1xuICAgIGlmICghd2lkZ2V0KSByZXR1cm47XG5cbiAgICB3aWRnZXQuYnViYmxlVGV4dC5zZXRUZXh0KHRleHQpO1xuICAgIGNvbnN0IHBhZFggPSAxMjtcbiAgICBjb25zdCBwYWRZID0gNjtcbiAgICBjb25zdCBidyA9IE1hdGgubWF4KDcwLCB3aWRnZXQuYnViYmxlVGV4dC53aWR0aCArIHBhZFggKiAyKTtcbiAgICBjb25zdCBiaCA9IHdpZGdldC5idWJibGVUZXh0LmhlaWdodCArIHBhZFkgKiAyO1xuICAgIHdpZGdldC5idWJibGVCZy5zZXREaXNwbGF5U2l6ZShidywgYmgpO1xuXG4gICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKHdpZGdldC5idWJibGVDb250YWluZXIpO1xuICAgIHdpZGdldC5idWJibGVDb250YWluZXIuc2V0VmlzaWJsZSh0cnVlKS5zZXRBbHBoYSgxKS5zZXRTY2FsZSgwLjg1KTtcbiAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgdGFyZ2V0czogd2lkZ2V0LmJ1YmJsZUNvbnRhaW5lcixcbiAgICAgIHNjYWxlOiAxLFxuICAgICAgZHVyYXRpb246IDEyMCxcbiAgICAgIGVhc2U6ICdCYWNrLmVhc2VPdXQnLFxuICAgICAgb25Db21wbGV0ZTogKCkgPT4ge1xuICAgICAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgICAgIHRhcmdldHM6IHdpZGdldC5idWJibGVDb250YWluZXIsXG4gICAgICAgICAgYWxwaGE6IDAsXG4gICAgICAgICAgZGVsYXk6IDEyMDAsXG4gICAgICAgICAgZHVyYXRpb246IDI2MCxcbiAgICAgICAgICBvbkNvbXBsZXRlOiAoKSA9PiB7XG4gICAgICAgICAgICB3aWRnZXQuYnViYmxlQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgICAgIH0sXG4gICAgICAgIH0pO1xuICAgICAgfSxcbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgc2hha2VPYmplY3QoXG4gICAgdGFyZ2V0OiBQaGFzZXIuR2FtZU9iamVjdHMuQ29tcG9uZW50cy5UcmFuc2Zvcm0sXG4gICAgYmFzZVg6IG51bWJlcixcbiAgICBpbnRlbnNpdHk6IG51bWJlcixcbiAgKTogdm9pZCB7XG4gICAgdGhpcy50d2VlbnMua2lsbFR3ZWVuc09mKHRhcmdldCk7XG4gICAgdGFyZ2V0LnggPSBiYXNlWDtcbiAgICB0aGlzLnR3ZWVucy5hZGQoe1xuICAgICAgdGFyZ2V0czogdGFyZ2V0LFxuICAgICAgeDogYmFzZVggKyBpbnRlbnNpdHksXG4gICAgICBkdXJhdGlvbjogNDUsXG4gICAgICB5b3lvOiB0cnVlLFxuICAgICAgcmVwZWF0OiAzLFxuICAgICAgb25Db21wbGV0ZTogKCkgPT4ge1xuICAgICAgICB0YXJnZXQueCA9IGJhc2VYO1xuICAgICAgfSxcbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlU2NvcmVMYWJlbHMoKTogdm9pZCB7XG4gICAgdGhpcy5wbGF5ZXJTY29yZVRleHQ/LnNldFRleHQoYFx1MzA0Mlx1MzA2QVx1MzA1Rlx1RkYxQSR7dGhpcy5wYXJ0aWNpcGFudHMucGxheWVyLnNjb3JlfVx1Njc5QWApO1xuICAgIHRoaXMudXBkYXRlUGxheWVyU3RhdHVzTGFiZWwoKTtcblxuICAgIGZvciAoY29uc3QgaWQgb2YgWydraXRzdW5lJywgJ3Rlbmd1JywgJ25la28nXSBhcyBjb25zdCkge1xuICAgICAgY29uc3QgdyA9IHRoaXMuY3B1V2lkZ2V0c1tpZF07XG4gICAgICBpZiAodykge1xuICAgICAgICB3LnNjb3JlVGV4dC5zZXRUZXh0KGAke3RoaXMucGFydGljaXBhbnRzW2lkXS5zY29yZX1cdTY3OUFgKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVBsYXllclN0YXR1c0xhYmVsKCk6IHZvaWQge1xuICAgIGlmICghdGhpcy5wbGF5ZXJTdGF0dXNUZXh0KSByZXR1cm47XG4gICAgY29uc3QgY2QgPSB0aGlzLnBhcnRpY2lwYW50cy5wbGF5ZXIuY29vbGRvd25TZWM7XG4gICAgY29uc3QgbmV4dFRleHQgPVxuICAgICAgY2QgPiAwID8gYFx1MzA0QVx1NjI0Qlx1MzA2NFx1MzA0RFx1NEUyRFx1MjAyNiAoJHtjZC50b0ZpeGVkKDEpfVx1NzlEMilgIDogJ1x1NEUwQlx1MzA2RVx1NTNFNVx1MzA2RVx1NjcyRFx1MzA5Mlx1MzBCRlx1MzBDM1x1MzBEN1x1MzA1N1x1MzA2Nlx1NTNENlx1MzA4RFx1MzA0Nlx1RkYwMSc7XG4gICAgaWYgKG5leHRUZXh0ID09PSB0aGlzLmxhc3RQbGF5ZXJTdGF0dXNTdHIpIHJldHVybjtcblxuICAgIHRoaXMubGFzdFBsYXllclN0YXR1c1N0ciA9IG5leHRUZXh0O1xuICAgIHRoaXMucGxheWVyU3RhdHVzVGV4dC5zZXRUZXh0KG5leHRUZXh0KTtcbiAgICB0aGlzLnBsYXllclN0YXR1c1RleHQuc2V0Q29sb3IoY2QgPiAwID8gJyNmZjhhODAnIDogJyNmNmUyYTEnKTtcbiAgfVxuXG4gIHByaXZhdGUgZmluaXNoTWF0Y2goKTogdm9pZCB7XG4gICAgdGhpcy5yb3VuZFBoYXNlID0gJ2ZpbmlzaGVkJztcbiAgICB0aGlzLnNjcmVlbk1vZGUgPSAnZ2FtZW92ZXInO1xuICAgIHRoaXMuY3VycmVudFBvZW0gPSBudWxsO1xuICAgIHRoaXMuc3BlZWNoLmNhbmNlbCgpO1xuICAgIHRoaXMuYXVkaW8ucGxheUZhbmZhcmUoKTtcblxuICAgIC8vIExpZ2h0d2VpZ2h0IHBvb2xlZCBjZWxlYnJhdG9yeSBibG9zc29tIHNob3dlclxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgNjsgaSsrKSB7XG4gICAgICB0aGlzLnRpbWUuZGVsYXllZENhbGwoaSAqIDExMCwgKCkgPT4ge1xuICAgICAgICBpZiAodGhpcy5zY3JlZW5Nb2RlICE9PSAnZ2FtZW92ZXInKSByZXR1cm47XG4gICAgICAgIHRoaXMuc3Bhd25DYXB0dXJlQnVyc3QoXG4gICAgICAgICAgUGhhc2VyLk1hdGguQmV0d2Vlbig2MCwgTWF0aC5tYXgoMTIwLCB0aGlzLnNjYWxlLndpZHRoIC0gNjApKSxcbiAgICAgICAgICBQaGFzZXIuTWF0aC5CZXR3ZWVuKDgwLCBNYXRoLm1heCgxNDAsIHRoaXMuc2NhbGUuaGVpZ2h0IC0gODApKSxcbiAgICAgICAgICBmYWxzZSxcbiAgICAgICAgKTtcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIGNvbnN0IHJhbmtpbmdzID0gT2JqZWN0LnZhbHVlcyh0aGlzLnBhcnRpY2lwYW50cykuc29ydCgoYSwgYikgPT4ge1xuICAgICAgaWYgKGIuc2NvcmUgIT09IGEuc2NvcmUpIHJldHVybiBiLnNjb3JlIC0gYS5zY29yZTtcbiAgICAgIHJldHVybiBhLmZvdWxzIC0gYi5mb3VscztcbiAgICB9KTtcblxuICAgIHRoaXMudWlIb29rcy5vblNjcmVlbkNoYW5nZSgnZ2FtZW92ZXInKTtcbiAgICB0aGlzLnVpSG9va3Mub25NYXRjaEVuZChyYW5raW5ncywgdGhpcy5kaWZmaWN1bHR5KTtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0UGFydGljaXBhbnRBbmNob3Iod2hvOiBQYXJ0aWNpcGFudElkKTogeyB4OiBudW1iZXI7IHk6IG51bWJlciB9IHtcbiAgICBpZiAod2hvID09PSAncGxheWVyJykge1xuICAgICAgcmV0dXJuIHsgeDogdGhpcy5wbGF5ZXJBbmNob3IueCwgeTogdGhpcy5wbGF5ZXJBbmNob3IueSB9O1xuICAgIH1cbiAgICBjb25zdCB3ID0gdGhpcy5jcHVXaWRnZXRzW3dob107XG4gICAgcmV0dXJuIHcgPyB7IHg6IHcuYmFzZVgsIHk6IHcuYmFzZVkgfSA6IHsgeDogdGhpcy5zY2FsZS53aWR0aCAvIDIsIHk6IDAgfTtcbiAgfVxuXG4gIHByaXZhdGUgbGF5b3V0KHdpZHRoOiBudW1iZXIsIGhlaWdodDogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKCF0aGlzLmJnSW1hZ2UgfHwgd2lkdGggPD0gMCB8fCBoZWlnaHQgPD0gMCkgcmV0dXJuO1xuXG4gICAgLy8gQ292ZXItc2NhbGUgdGF0YW1pIGFyZW5hIGJhY2tncm91bmRcbiAgICBjb25zdCBiZ1NjYWxlID0gTWF0aC5tYXgod2lkdGggLyAyMDQ4LCBoZWlnaHQgLyAxMDI0KTtcbiAgICB0aGlzLmJnSW1hZ2Uuc2V0UG9zaXRpb24od2lkdGggLyAyLCBoZWlnaHQgLyAyKS5zZXRTY2FsZShiZ1NjYWxlKTtcblxuICAgIC8vIFBvc2l0aW9uIGRlY29yYXRpdmUgZmFubmVkIGNhcmRzIGZvciBUaXRsZSBzY3JlZW5cbiAgICBjb25zdCBkZWNvckNvdW50ID0gdGhpcy5kZWNvckNhcmRzLmxlbmd0aDtcbiAgICBjb25zdCBkZWNvclNjYWxlID0gTWF0aC5taW4od2lkdGgsIGhlaWdodCkgLyA5MzA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBkZWNvckNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IHQgPSBpIC8gTWF0aC5tYXgoMSwgZGVjb3JDb3VudCAtIDEpIC0gMC41O1xuICAgICAgY29uc3QgY3ggPSB3aWR0aCAvIDIgKyB0ICogTWF0aC5taW4od2lkdGggKiAwLjcyLCA2ODApO1xuICAgICAgY29uc3QgY3kgPSBoZWlnaHQgKiAwLjg0ICsgTWF0aC5hYnModCkgKiA0NDtcbiAgICAgIHRoaXMuZGVjb3JDYXJkc1tpXVxuICAgICAgICAuc2V0UG9zaXRpb24oY3gsIGN5KVxuICAgICAgICAuc2V0U2NhbGUoTWF0aC5tYXgoMC40MiwgZGVjb3JTY2FsZSkpXG4gICAgICAgIC5zZXRBbmdsZSh0ICogMjgpO1xuICAgIH1cblxuICAgIGNvbnN0IGlzUG9ydHJhaXQgPSBoZWlnaHQgPiB3aWR0aDtcbiAgICBjb25zdCBpc1Nob3J0TGFuZHNjYXBlID0gIWlzUG9ydHJhaXQgJiYgaGVpZ2h0IDwgNDgwO1xuXG4gICAgLy8gUG9zaXRpb24gQ1BVIHdpZGdldHMgJiBwbGF5ZXIgYmFkZ2UgYmFzZWQgb24gb3JpZW50YXRpb25cbiAgICBjb25zdCBwb3J0cmFpdFJhZGl1cyA9IGlzUG9ydHJhaXQgPyAzMCA6IGlzU2hvcnRMYW5kc2NhcGUgPyAyNyA6IDM4O1xuICAgIGNvbnN0IHBvcnRyYWl0U2NhbGUgPSAocG9ydHJhaXRSYWRpdXMgKiAyKSAvIDI1NjtcblxuICAgIGNvbnN0IGtpdHN1bmVXID0gdGhpcy5jcHVXaWRnZXRzLmtpdHN1bmU7XG4gICAgY29uc3QgdGVuZ3VXID0gdGhpcy5jcHVXaWRnZXRzLnRlbmd1O1xuICAgIGNvbnN0IG5la29XID0gdGhpcy5jcHVXaWRnZXRzLm5la287XG5cbiAgICBjb25zdCBzdHlsZVdpZGdldCA9ICh3OiBDcHVXaWRnZXQgfCB1bmRlZmluZWQsIHg6IG51bWJlciwgeTogbnVtYmVyLCBidWJibGVPZmZzZXRZOiBudW1iZXIpID0+IHtcbiAgICAgIGlmICghdykgcmV0dXJuO1xuICAgICAgdy5iYXNlWCA9IHg7XG4gICAgICB3LmJhc2VZID0geTtcbiAgICAgIHcuY29udGFpbmVyLnNldFBvc2l0aW9uKHgsIHkpO1xuICAgICAgdy5wb3J0cmFpdC5zZXRTY2FsZShwb3J0cmFpdFNjYWxlKTtcblxuICAgICAgY29uc3QgcmluZ0RpYW1ldGVyID0gKHBvcnRyYWl0UmFkaXVzICsgNCkgKiAyO1xuICAgICAgdy5yaW5nLnNldERpc3BsYXlTaXplKHJpbmdEaWFtZXRlciwgcmluZ0RpYW1ldGVyKTtcblxuICAgICAgY29uc3QgcGxhdGVXID0gaXNQb3J0cmFpdCA/IDg2IDogMTA4O1xuICAgICAgY29uc3QgcGxhdGVZID0gcG9ydHJhaXRSYWRpdXMgKyAxMztcbiAgICAgIHcubmFtZVBsYXRlLnNldFBvc2l0aW9uKDAsIHBsYXRlWSkuc2V0RGlzcGxheVNpemUocGxhdGVXLCAyMik7XG4gICAgICB3Lm5hbWVUZXh0LnNldFBvc2l0aW9uKDAsIHBsYXRlWSkuc2V0Rm9udFNpemUoaXNQb3J0cmFpdCA/ICcxMXB4JyA6ICcxMnB4Jyk7XG4gICAgICB3LnNjb3JlVGV4dC5zZXRQb3NpdGlvbihwb3J0cmFpdFJhZGl1cyAqIDAuODUsIC1wb3J0cmFpdFJhZGl1cyAqIDAuNzgpLnNldEZvbnRTaXplKGlzUG9ydHJhaXQgPyAnMTJweCcgOiAnMTRweCcpO1xuICAgICAgdy5idWJibGVDb250YWluZXIuc2V0UG9zaXRpb24oMCwgYnViYmxlT2Zmc2V0WSk7XG4gICAgfTtcblxuICAgIGxldCBncmlkTGVmdDogbnVtYmVyO1xuICAgIGxldCBncmlkUmlnaHQ6IG51bWJlcjtcbiAgICBsZXQgZ3JpZFRvcDogbnVtYmVyO1xuICAgIGxldCBncmlkQm90dG9tOiBudW1iZXI7XG4gICAgbGV0IGNvbHM6IG51bWJlcjtcbiAgICBsZXQgcm93czogbnVtYmVyO1xuXG4gICAgaWYgKGlzUG9ydHJhaXQpIHtcbiAgICAgIGNvbnN0IGNwdVkgPSAxNzI7XG4gICAgICBzdHlsZVdpZGdldChraXRzdW5lVywgd2lkdGggKiAwLjIsIGNwdVksIDU0KTtcbiAgICAgIHN0eWxlV2lkZ2V0KHRlbmd1Vywgd2lkdGggKiAwLjUsIGNwdVksIDU0KTtcbiAgICAgIHN0eWxlV2lkZ2V0KG5la29XLCB3aWR0aCAqIDAuOCwgY3B1WSwgNTQpO1xuXG4gICAgICB0aGlzLnBsYXllckFuY2hvciA9IHsgeDogd2lkdGggLyAyLCB5OiBoZWlnaHQgLSAzOCB9O1xuICAgICAgY29scyA9IDQ7XG4gICAgICByb3dzID0gNjtcbiAgICAgIGdyaWRMZWZ0ID0gMTQ7XG4gICAgICBncmlkUmlnaHQgPSB3aWR0aCAtIDE0O1xuICAgICAgZ3JpZFRvcCA9IDIzNjtcbiAgICAgIGdyaWRCb3R0b20gPSBoZWlnaHQgLSA3NDtcbiAgICB9IGVsc2UgaWYgKGlzU2hvcnRMYW5kc2NhcGUpIHtcbiAgICAgIHN0eWxlV2lkZ2V0KHRlbmd1VywgNjQsIDExNCwgLTQ2KTtcbiAgICAgIHN0eWxlV2lkZ2V0KGtpdHN1bmVXLCA2NCwgMjQ4LCAtNDYpO1xuICAgICAgc3R5bGVXaWRnZXQobmVrb1csIHdpZHRoIC0gNjQsIDE2OCwgLTQ2KTtcblxuICAgICAgdGhpcy5wbGF5ZXJBbmNob3IgPSB7IHg6IHdpZHRoIC8gMiwgeTogaGVpZ2h0IC0gMjQgfTtcbiAgICAgIGNvbHMgPSA2O1xuICAgICAgcm93cyA9IDQ7XG4gICAgICBncmlkTGVmdCA9IDEyODtcbiAgICAgIGdyaWRSaWdodCA9IHdpZHRoIC0gMTI4O1xuICAgICAgZ3JpZFRvcCA9IDY0O1xuICAgICAgZ3JpZEJvdHRvbSA9IGhlaWdodCAtIDUyO1xuICAgIH0gZWxzZSB7XG4gICAgICBjb25zdCBzaWRlWCA9IE1hdGgubWF4KDc2LCBNYXRoLm1pbigxMTgsIHdpZHRoICogMC4wODUpKTtcbiAgICAgIHN0eWxlV2lkZ2V0KGtpdHN1bmVXLCBzaWRlWCwgaGVpZ2h0ICogMC41MiwgLTYyKTtcbiAgICAgIHN0eWxlV2lkZ2V0KG5la29XLCB3aWR0aCAtIHNpZGVYLCBoZWlnaHQgKiAwLjUyLCAtNjIpO1xuICAgICAgc3R5bGVXaWRnZXQodGVuZ3VXLCBzaWRlWCwgTWF0aC5taW4oMTc2LCBoZWlnaHQgKiAwLjIyKSwgNjIpO1xuXG4gICAgICB0aGlzLnBsYXllckFuY2hvciA9IHsgeDogd2lkdGggLyAyLCB5OiBoZWlnaHQgLSAzNiB9O1xuICAgICAgY29scyA9IDY7XG4gICAgICByb3dzID0gNDtcbiAgICAgIGdyaWRMZWZ0ID0gc2lkZVggKyA3NjtcbiAgICAgIGdyaWRSaWdodCA9IHdpZHRoIC0gc2lkZVggLSA3NjtcbiAgICAgIGdyaWRUb3AgPSAxMDQ7XG4gICAgICBncmlkQm90dG9tID0gaGVpZ2h0IC0gNzQ7XG4gICAgfVxuXG4gICAgLy8gUG9zaXRpb24gJiBzaXplIGJha2VkIHBsYXllciBib3R0b20gYmFkZ2UgKDAgdmVjdG9yIHJlZHJhd3MpXG4gICAgY29uc3QgYmFkZ2VXID0gaXNTaG9ydExhbmRzY2FwZSA/IDIzMCA6IE1hdGgubWluKDMxMCwgd2lkdGggLSAzMik7XG4gICAgY29uc3QgYmFkZ2VIID0gaXNTaG9ydExhbmRzY2FwZSA/IDM4IDogNDg7XG4gICAgdGhpcy5wbGF5ZXJCYWRnZUNvbnRhaW5lci5zZXRQb3NpdGlvbih0aGlzLnBsYXllckFuY2hvci54LCB0aGlzLnBsYXllckFuY2hvci55KTtcbiAgICB0aGlzLnBsYXllckJhZGdlQmcuc2V0RGlzcGxheVNpemUoYmFkZ2VXLCBiYWRnZUgpO1xuXG4gICAgaWYgKGlzU2hvcnRMYW5kc2NhcGUpIHtcbiAgICAgIHRoaXMucGxheWVyU2NvcmVUZXh0LnNldFBvc2l0aW9uKDAsIDApLnNldEZvbnRTaXplKCcxNXB4Jyk7XG4gICAgICB0aGlzLnBsYXllclN0YXR1c1RleHQuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMucGxheWVyU2NvcmVUZXh0LnNldFBvc2l0aW9uKDAsIC04KS5zZXRGb250U2l6ZSgnMTdweCcpO1xuICAgICAgdGhpcy5wbGF5ZXJTdGF0dXNUZXh0LnNldFBvc2l0aW9uKDAsIDEyKS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cblxuICAgIC8vIFBvc2l0aW9uIGFjdGl2ZSB0b3JpZnVkYSBjYXJkcyBpbiB0aGUgY2VudHJhbCB0YXRhbWkgYXJlbmFcbiAgICBpZiAodGhpcy5jYXJkcy5sZW5ndGggPiAwKSB7XG4gICAgICBjb25zdCBhdmFpbFcgPSBNYXRoLm1heCgxMjAsIGdyaWRSaWdodCAtIGdyaWRMZWZ0KTtcbiAgICAgIGNvbnN0IGF2YWlsSCA9IE1hdGgubWF4KDEyMCwgZ3JpZEJvdHRvbSAtIGdyaWRUb3ApO1xuICAgICAgY29uc3QgZ2FwWCA9IGlzUG9ydHJhaXQgPyA4IDogaXNTaG9ydExhbmRzY2FwZSA/IDggOiAxNDtcbiAgICAgIGNvbnN0IGdhcFkgPSBpc1BvcnRyYWl0ID8gOCA6IGlzU2hvcnRMYW5kc2NhcGUgPyA2IDogMTI7XG5cbiAgICAgIGNvbnN0IGNlbGxXID0gKGF2YWlsVyAtIGdhcFggKiAoY29scyAtIDEpKSAvIGNvbHM7XG4gICAgICBjb25zdCBjZWxsSCA9IChhdmFpbEggLSBnYXBZICogKHJvd3MgLSAxKSkgLyByb3dzO1xuICAgICAgY29uc3Qgc2NhbGUgPSBNYXRoLm1pbihjZWxsVyAvIENFTExfVywgY2VsbEggLyBDRUxMX0gpO1xuXG4gICAgICBjb25zdCB0b3RhbEdyaWRXID0gY29scyAqIChDRUxMX1cgKiBzY2FsZSkgKyAoY29scyAtIDEpICogZ2FwWDtcbiAgICAgIGNvbnN0IHRvdGFsR3JpZEggPSByb3dzICogKENFTExfSCAqIHNjYWxlKSArIChyb3dzIC0gMSkgKiBnYXBZO1xuICAgICAgY29uc3Qgc3RhcnRYID0gZ3JpZExlZnQgKyAoYXZhaWxXIC0gdG90YWxHcmlkVykgLyAyICsgKENFTExfVyAqIHNjYWxlKSAvIDI7XG4gICAgICBjb25zdCBzdGFydFkgPSBncmlkVG9wICsgKGF2YWlsSCAtIHRvdGFsR3JpZEgpIC8gMiArIChDRUxMX0ggKiBzY2FsZSkgLyAyO1xuXG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY2FyZHMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgY29uc3QgY2FyZCA9IHRoaXMuY2FyZHNbaV07XG4gICAgICAgIGNvbnN0IGNvbCA9IGNhcmQuc2xvdEluZGV4ICUgY29scztcbiAgICAgICAgY29uc3Qgcm93ID0gTWF0aC5mbG9vcihjYXJkLnNsb3RJbmRleCAvIGNvbHMpO1xuICAgICAgICBjb25zdCBjeCA9IHN0YXJ0WCArIGNvbCAqIChDRUxMX1cgKiBzY2FsZSArIGdhcFgpO1xuICAgICAgICBjb25zdCBjeSA9IHN0YXJ0WSArIHJvdyAqIChDRUxMX0ggKiBzY2FsZSArIGdhcFkpO1xuXG4gICAgICAgIGNhcmQuYmFzZVggPSBjeDtcbiAgICAgICAgY2FyZC5iYXNlWSA9IGN5O1xuICAgICAgICBjYXJkLmJhc2VTY2FsZSA9IHNjYWxlO1xuXG4gICAgICAgIGlmICghY2FyZC50YWtlbikge1xuICAgICAgICAgIGNhcmQuc3ByaXRlLnNldFBvc2l0aW9uKGN4LCBjeSkuc2V0U2NhbGUoc2NhbGUpLnNldEFuZ2xlKGNhcmQuYmFzZUFuZ2xlKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxufVxuIiwgImltcG9ydCB0eXBlIHsgUG9lbSB9IGZyb20gJy4vdHlwZXMnO1xuXG4vKipcbiAqIEFsbCAxMDAgYXV0aGVudGljIE9ndXJhIEh5YWt1bmluIElzc2h1IChcdTVDMEZcdTUwMDlcdTc2N0VcdTRFQkFcdTRFMDBcdTk5OTYpIHBvZW1zIChOby4gMSAtIE5vLiAxMDApXG4gKiB3aXRoIHRyYWRpdGlvbmFsIGhpcmFnYW5hIHRvcmlmdWRhIDMtY29sdW1uIGxheW91dHMsIG9mZmljaWFsIGtpbWFyaS1qaSxcbiAqIGdvcm9hd2FzZSBtbmVtb25pYyBzaG9ydCBwaHJhc2VzLCBhbmQgdW5pcXVlIGFydEluZGV4ICgwLi45OSlcbiAqIG1hcHBpbmcgaW50byBhc3NldHMvc3ByaXRlcy95b21pZnVkYV9wb2V0c18xMHgxMC5wbmcuXG4gKi9cbmV4cG9ydCBjb25zdCBIWUFLVU5JTl9JU1NIVTogUG9lbVtdID0gW1xuICB7XG4gICAgaWQ6IDEsXG4gICAgcG9ldDogJ1x1NTkyOVx1NjY3QVx1NTkyOVx1NzY4NycsXG4gICAga2FtaTogJ1x1NzlDQlx1MzA2RVx1NzUzMFx1MzA2RSBcdTMwNEJcdTMwOEFcdTMwN0JcdTMwNkVcdTVFQjVcdTMwNkUgXHU4MkVCXHUzMDkyXHUzMDQyXHUzMDg5XHUzMDdGJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA0RFx1MzA2RVx1MzA1Rlx1MzA2RVx1MzA0Qlx1MzA4QVx1MzA3Qlx1MzA2RVx1MzA0NFx1MzA3Qlx1MzA2RVx1MzA2OFx1MzA3RVx1MzA5Mlx1MzA0Mlx1MzA4OVx1MzA3RicsXG4gICAgc2hpbW86ICdcdTMwOEZcdTMwNENcdTg4NjNcdTYyNEJcdTMwNkYgXHU5NzMyXHUzMDZCXHUzMDZDXHUzMDhDXHUzMDY0XHUzMDY0JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwOEZcdTMwNENcdTMwNTNcdTMwOERcdTMwODJcdTMwNjdcdTMwNkZcdTMwNjRcdTMwODZcdTMwNkJcdTMwNkNcdTMwOENcdTMwNjRcdTMwNjQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDhGXHUzMDRDXHUzMDUzXHUzMDhEXHUzMDgyJywgJ1x1MzA2N1x1MzA2Rlx1MzA2NFx1MzA4Nlx1MzA2QicsICdcdTMwNkNcdTMwOENcdTMwNjRcdTMwNjQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA0RFx1MzA2RScsXG4gICAgZ29ybzogJ1x1NzlDQlx1MzA2RVx1MzA4Rlx1MzA0Q1x1ODg2M1x1MzA2N1x1MzA2RicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNERcdTMwNkVcdTMwMDBcdTMwOEZcdTMwNENcdTMwNTNcdTMwOERcdTMwODJcdTMwNjdcdTMwNkYnLFxuICAgIGFydEluZGV4OiAwLFxuICB9LFxuICB7XG4gICAgaWQ6IDIsXG4gICAgcG9ldDogJ1x1NjMwMVx1N0Q3MVx1NTkyOVx1NzY4NycsXG4gICAga2FtaTogJ1x1NjYyNVx1MzA1OVx1MzA0RVx1MzA2NiBcdTU5MEZcdTY3NjVcdTMwNkJcdTMwNTFcdTMwODlcdTMwNTcgXHU3NjdEXHU1OTk5XHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2Rlx1MzA4Qlx1MzA1OVx1MzA0RVx1MzA2Nlx1MzA2QVx1MzA2NFx1MzA0RFx1MzA2Qlx1MzA1MVx1MzA4OVx1MzA1N1x1MzA1N1x1MzA4RFx1MzA1Rlx1MzA3OFx1MzA2RScsXG4gICAgc2hpbW86ICdcdTg4NjNcdTMwN0JcdTMwNTlcdTMwNjZcdTMwNzUgXHU1OTI5XHUzMDZFXHU5OTk5XHU1MTc3XHU1QzcxJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTNcdTMwOERcdTMwODJcdTMwN0JcdTMwNTlcdTMwNjZcdTMwNzVcdTMwNDJcdTMwN0VcdTMwNkVcdTMwNEJcdTMwNTBcdTMwODRcdTMwN0UnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDdCXHUzMDU5JywgJ1x1MzA2Nlx1MzA3NVx1MzA0Mlx1MzA3RVx1MzA2RScsICdcdTMwNEJcdTMwNTBcdTMwODRcdTMwN0UnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2Rlx1MzA4Qlx1MzA1OScsXG4gICAgZ29ybzogJ1x1NjYyNVx1OTA0RVx1MzA0RVx1MzAwMVx1ODg2M1x1NUU3Mlx1MzA1OScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkZcdTMwOEJcdTMwNTlcdTMwNEVcdTMwMDBcdTMwNTNcdTMwOERcdTMwODJcdTMwN0JcdTMwNTknLFxuICAgIGFydEluZGV4OiAxLFxuICB9LFxuICB7XG4gICAgaWQ6IDMsXG4gICAgcG9ldDogJ1x1NjdGRlx1NjcyQ1x1NEVCQVx1OUVCQlx1NTQ0MicsXG4gICAga2FtaTogJ1x1MzA0Mlx1MzA1N1x1MzA3M1x1MzA0RFx1MzA2RSBcdTVDNzFcdTlDRTVcdTMwNkVcdTVDM0VcdTMwNkUgXHUzMDU3XHUzMDYwXHUzMDhBXHU1QzNFXHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA1N1x1MzA3M1x1MzA0RFx1MzA2RVx1MzA4NFx1MzA3RVx1MzA2OVx1MzA4QVx1MzA2RVx1MzA0QVx1MzA2RVx1MzA1N1x1MzA2MFx1MzA4QVx1MzA0QVx1MzA2RScsXG4gICAgc2hpbW86ICdcdTMwNkFcdTMwNENcdTMwNkFcdTMwNENcdTMwNTdcdTU5MUNcdTMwOTIgXHUzMDcyXHUzMDY4XHUzMDhBXHUzMDRCXHUzMDgyXHU1QkREXHUzMDgwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNkFcdTMwNENcdTMwNkFcdTMwNENcdTMwNTdcdTMwODhcdTMwOTJcdTMwNzJcdTMwNjhcdTMwOEFcdTMwNEJcdTMwODJcdTMwNkRcdTMwODAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDZBXHUzMDRDXHUzMDZBXHUzMDRDXHUzMDU3JywgJ1x1MzA4OFx1MzA5Mlx1MzA3Mlx1MzA2OFx1MzA4QScsICdcdTMwNEJcdTMwODJcdTMwNkRcdTMwODAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA1NycsXG4gICAgZ29ybzogJ1x1OERCM1x1MzA2QVx1MzA0Q1x1MzA2QVx1MzA0QycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNTdcdTMwMDBcdTMwNkFcdTMwNENcdTMwNkFcdTMwNEMnLFxuICAgIGFydEluZGV4OiAyLFxuICB9LFxuICB7XG4gICAgaWQ6IDQsXG4gICAgcG9ldDogJ1x1NUM3MVx1OTBFOFx1OEQ2NFx1NEVCQScsXG4gICAga2FtaTogJ1x1NzUzMFx1NUI1MFx1MzA2RVx1NkQ2Nlx1MzA2QiBcdTMwNDZcdTMwNjFcdTUxRkFcdTMwNjdcdTMwNjZcdTMwN0ZcdTMwOENcdTMwNzAgXHU3NjdEXHU1OTk5XHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1Rlx1MzA1NFx1MzA2RVx1MzA0Nlx1MzA4OVx1MzA2Qlx1MzA0Nlx1MzA2MVx1MzA0NFx1MzA2N1x1MzA2Nlx1MzA3Rlx1MzA4Q1x1MzA3MFx1MzA1N1x1MzA4RFx1MzA1Rlx1MzA3OFx1MzA2RScsXG4gICAgc2hpbW86ICdcdTVCQ0NcdTU4RUJcdTMwNkVcdTlBRDhcdTVEQkFcdTMwNkIgXHU5NkVBXHUzMDZGXHU5NjREXHUzMDhBXHUzMDY0XHUzMDY0JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzVcdTMwNThcdTMwNkVcdTMwNUZcdTMwNEJcdTMwNkRcdTMwNkJcdTMwODZcdTMwNERcdTMwNkZcdTMwNzVcdTMwOEFcdTMwNjRcdTMwNjQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDc1XHUzMDU4XHUzMDZFXHUzMDVGXHUzMDRCJywgJ1x1MzA2RFx1MzA2Qlx1MzA4Nlx1MzA0RFx1MzA2RicsICdcdTMwNzVcdTMwOEFcdTMwNjRcdTMwNjQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1Rlx1MzA1NCcsXG4gICAgZ29ybzogJ1x1NzUzMFx1NUI1MFx1MzA2RVx1NUJDQ1x1NThFQicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNUZcdTMwNTRcdTMwNkVcdTMwMDBcdTMwNzVcdTMwNTgnLFxuICAgIGFydEluZGV4OiAzLFxuICB9LFxuICB7XG4gICAgaWQ6IDUsXG4gICAgcG9ldDogJ1x1NzMzRlx1NEUzOFx1NTkyN1x1NTkyQicsXG4gICAga2FtaTogJ1x1NTk2NVx1NUM3MVx1MzA2QiBcdTdEMDVcdTg0NDlcdTMwNzVcdTMwN0ZcdTMwOEZcdTMwNTEgXHU5Q0Y0XHUzMDRGXHU5RTdGXHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0QVx1MzA0Rlx1MzA4NFx1MzA3RVx1MzA2Qlx1MzA4Mlx1MzA3Rlx1MzA2Mlx1MzA3NVx1MzA3Rlx1MzA4Rlx1MzA1MVx1MzA2QVx1MzA0Rlx1MzA1N1x1MzA0Qlx1MzA2RScsXG4gICAgc2hpbW86ICdcdTU4RjBcdTMwNERcdTMwNEZcdTY2NDJcdTMwNUUgXHU3OUNCXHUzMDZGXHUzMDRCXHUzMDZBXHUzMDU3XHUzMDREJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTNcdTMwOTFcdTMwNERcdTMwNEZcdTMwNjhcdTMwNERcdTMwNUVcdTMwNDJcdTMwNERcdTMwNkZcdTMwNEJcdTMwNkFcdTMwNTdcdTMwNEQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDUzXHUzMDkxXHUzMDREXHUzMDRGXHUzMDY4JywgJ1x1MzA0RFx1MzA1RVx1MzA0Mlx1MzA0RFx1MzA2RicsICdcdTMwNEJcdTMwNkFcdTMwNTdcdTMwNEQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0QVx1MzA0RicsXG4gICAgZ29ybzogJ1x1N0Y2RVx1MzA0Rlx1NThGMCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNEFcdTMwNEZcdTMwMDBcdTMwNTNcdTMwNDgnLFxuICAgIGFydEluZGV4OiA0LFxuICB9LFxuICB7XG4gICAgaWQ6IDYsXG4gICAgcG9ldDogJ1x1NEUyRFx1N0QwRFx1OEEwMFx1NUJCNlx1NjMwMScsXG4gICAga2FtaTogJ1x1MzA0Qlx1MzA1NVx1MzA1NVx1MzA0RVx1MzA2RSBcdTZFMjFcdTMwNUJcdTMwOEJcdTZBNEJcdTMwNkIgXHUzMDRBXHUzMDRGXHU5NzFDXHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Qlx1MzA1NVx1MzA1NVx1MzA0RVx1MzA2RVx1MzA4Rlx1MzA1Rlx1MzA1Qlx1MzA4Qlx1MzA2Rlx1MzA1N1x1MzA2Qlx1MzA0QVx1MzA0Rlx1MzA1N1x1MzA4Mlx1MzA2RScsXG4gICAgc2hpbW86ICdcdTc2N0RcdTMwNERcdTMwOTJcdTMwN0ZcdTMwOENcdTMwNzAgXHU1OTFDXHUzMDVFXHUzMDc1XHUzMDUxXHUzMDZCXHUzMDUxXHUzMDhCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTdcdTMwOERcdTMwNERcdTMwOTJcdTMwN0ZcdTMwOENcdTMwNzBcdTMwODhcdTMwNUVcdTMwNzVcdTMwNTFcdTMwNkJcdTMwNTFcdTMwOEInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDU3XHUzMDhEXHUzMDREXHUzMDkyXHUzMDdGJywgJ1x1MzA4Q1x1MzA3MFx1MzA4OFx1MzA1RVx1MzA3NScsICdcdTMwNTFcdTMwNkJcdTMwNTFcdTMwOEInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Qlx1MzA1NScsXG4gICAgZ29ybzogJ1x1NTA5OFx1MzA2Rlx1NzY3RCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNEJcdTMwNTVcdTMwNkZcdTMwMDBcdTMwNTdcdTMwOEQnLFxuICAgIGFydEluZGV4OiA1LFxuICB9LFxuICB7XG4gICAgaWQ6IDcsXG4gICAgcG9ldDogJ1x1NUI4OVx1NTAwRFx1NEVGMlx1OUVCQlx1NTQ0MicsXG4gICAga2FtaTogJ1x1NTkyOVx1MzA2RVx1NTM5RiBcdTMwNzVcdTMwOEFcdTMwNTVcdTMwNTFcdTMwN0ZcdTMwOENcdTMwNzAgXHU2NjI1XHU2NUU1XHUzMDZBXHUzMDhCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA3RVx1MzA2RVx1MzA2Rlx1MzA4OVx1MzA3NVx1MzA4QVx1MzA1NVx1MzA1MVx1MzA3Rlx1MzA4Q1x1MzA3MFx1MzA0Qlx1MzA1OVx1MzA0Q1x1MzA2QVx1MzA4QicsXG4gICAgc2hpbW86ICdcdTRFMDlcdTdCMjBcdTMwNkVcdTVDNzFcdTMwNkIgXHU1MUZBXHUzMDY3XHUzMDU3XHU2NzA4XHUzMDRCXHUzMDgyJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwN0ZcdTMwNEJcdTMwNTVcdTMwNkVcdTMwODRcdTMwN0VcdTMwNkJcdTMwNDRcdTMwNjdcdTMwNTdcdTMwNjRcdTMwNERcdTMwNEJcdTMwODInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDdGXHUzMDRCXHUzMDU1XHUzMDZFXHUzMDg0JywgJ1x1MzA3RVx1MzA2Qlx1MzA0NFx1MzA2N1x1MzA1NycsICdcdTMwNjRcdTMwNERcdTMwNEJcdTMwODInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA3RVx1MzA2RScsXG4gICAgZ29ybzogJ1x1NTkyOVx1MzA2RVx1NUI5Rlx1MzA0Qlx1RkYxRicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwN0VcdTMwNkVcdTMwMDBcdTMwN0ZcdTMwNEJcdUZGMUYnLFxuICAgIGFydEluZGV4OiA2LFxuICB9LFxuICB7XG4gICAgaWQ6IDgsXG4gICAgcG9ldDogJ1x1NTU5Q1x1NjRCMFx1NkNENVx1NUUyQicsXG4gICAga2FtaTogJ1x1MzA4Rlx1MzA0Q1x1NUVCNVx1MzA2RiBcdTkwRkRcdTMwNkVcdTMwNUZcdTMwNjRcdTMwN0YgXHUzMDU3XHUzMDRCXHUzMDVFXHUzMDU5XHUzMDgwJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4Rlx1MzA0Q1x1MzA0NFx1MzA3Qlx1MzA2Rlx1MzA3Rlx1MzA4NFx1MzA1M1x1MzA2RVx1MzA1Rlx1MzA2NFx1MzA3Rlx1MzA1N1x1MzA0Qlx1MzA1RVx1MzA1OVx1MzA4MCcsXG4gICAgc2hpbW86ICdcdTRFMTZcdTMwOTJcdTMwNDZcdTMwNjJcdTVDNzFcdTMwNjggXHU0RUJBXHUzMDZGXHUzMDQ0XHUzMDc1XHUzMDZBXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODhcdTMwOTJcdTMwNDZcdTMwNjJcdTMwODRcdTMwN0VcdTMwNjhcdTMwNzJcdTMwNjhcdTMwNkZcdTMwNDRcdTMwNzVcdTMwNkFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDg4XHUzMDkyXHUzMDQ2XHUzMDYyXHUzMDg0JywgJ1x1MzA3RVx1MzA2OFx1MzA3Mlx1MzA2OFx1MzA2RicsICdcdTMwNDRcdTMwNzVcdTMwNkFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4Rlx1MzA0Q1x1MzA0NCcsXG4gICAgZ29ybzogJ1x1MzA4Rlx1MzA0Q1x1NjEwRlx1MzAwMVx1NEUxNlx1MzA5Mlx1NjE4Mlx1MzA1NycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwOEZcdTMwNENcdTMwNDRcdTMwMDBcdTMwODhcdTMwOTJcdTMwNDZcdTMwNTcnLFxuICAgIGFydEluZGV4OiA3LFxuICB9LFxuICB7XG4gICAgaWQ6IDksXG4gICAgcG9ldDogJ1x1NUMwRlx1OTFDRVx1NUMwRlx1NzUzQScsXG4gICAga2FtaTogJ1x1ODJCMVx1MzA2RVx1ODI3Mlx1MzA2RiBcdTMwNDZcdTMwNjRcdTMwOEFcdTMwNkJcdTMwNTFcdTMwOEFcdTMwNkEgXHUzMDQ0XHUzMDVGXHUzMDY1XHUzMDg5XHUzMDZCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2Rlx1MzA2QVx1MzA2RVx1MzA0NFx1MzA4RFx1MzA2Rlx1MzA0Nlx1MzA2NFx1MzA4QVx1MzA2Qlx1MzA1MVx1MzA4QVx1MzA2QVx1MzA0NFx1MzA1Rlx1MzA2NVx1MzA4OVx1MzA2QicsXG4gICAgc2hpbW86ICdcdTMwOEZcdTMwNENcdThFQUJcdTRFMTZcdTMwNkJcdTMwNzVcdTMwOEIgXHUzMDZBXHUzMDRDXHUzMDgxXHUzMDVCXHUzMDU3XHUzMDdFXHUzMDZCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwOEZcdTMwNENcdTMwN0ZcdTMwODhcdTMwNkJcdTMwNzVcdTMwOEJcdTMwNkFcdTMwNENcdTMwODFcdTMwNUJcdTMwNTdcdTMwN0VcdTMwNkInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDhGXHUzMDRDXHUzMDdGXHUzMDg4XHUzMDZCJywgJ1x1MzA3NVx1MzA4Qlx1MzA2QVx1MzA0Q1x1MzA4MScsICdcdTMwNUJcdTMwNTdcdTMwN0VcdTMwNkInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2Rlx1MzA2QVx1MzA2RScsXG4gICAgZ29ybzogJ1x1ODJCMVx1MzA2RVx1NjIxMVx1MzA0Q1x1OEVBQlx1MzA4OCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkZcdTMwNkFcdTMwNkVcdTMwMDBcdTMwOEZcdTMwNENcdTMwN0ZcdTMwODgnLFxuICAgIGFydEluZGV4OiA4LFxuICB9LFxuICB7XG4gICAgaWQ6IDEwLFxuICAgIHBvZXQ6ICdcdTg3NDlcdTRFMzgnLFxuICAgIGthbWk6ICdcdTMwNTNcdTMwOENcdTMwODRcdTMwNTNcdTMwNkUgXHU4ODRDXHUzMDRGXHUzMDgyXHU1RTMwXHUzMDhCXHUzMDgyIFx1NTIyNVx1MzA4Q1x1MzA2Nlx1MzA2RicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNTNcdTMwOENcdTMwODRcdTMwNTNcdTMwNkVcdTMwODZcdTMwNEZcdTMwODJcdTMwNEJcdTMwNzhcdTMwOEJcdTMwODJcdTMwOEZcdTMwNEJcdTMwOENcdTMwNjZcdTMwNkYnLFxuICAgIHNoaW1vOiAnXHU3N0U1XHUzMDhCXHUzMDgyXHU3N0U1XHUzMDg5XHUzMDZDXHUzMDgyIFx1OTAyMlx1NTc0Mlx1MzA2RVx1OTVBMicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDU3XHUzMDhCXHUzMDgyXHUzMDU3XHUzMDg5XHUzMDZDXHUzMDgyXHUzMDQyXHUzMDc1XHUzMDU1XHUzMDRCXHUzMDZFXHUzMDVCXHUzMDREJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1N1x1MzA4Qlx1MzA4Mlx1MzA1N1x1MzA4OScsICdcdTMwNkNcdTMwODJcdTMwNDJcdTMwNzVcdTMwNTUnLCAnXHUzMDRCXHUzMDZFXHUzMDVCXHUzMDREJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNTNcdTMwOEMnLFxuICAgIGdvcm86ICdcdTMwNTNcdTMwOENcdTc3RTVcdTMwOEInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDUzXHUzMDhDXHUzMDAwXHUzMDU3XHUzMDhCJyxcbiAgICBhcnRJbmRleDogOSxcbiAgfSxcbiAge1xuICAgIGlkOiAxMSxcbiAgICBwb2V0OiAnXHU1M0MyXHU4QjcwXHU3QkMxJyxcbiAgICBrYW1pOiAnXHUzMDhGXHUzMDVGXHUzMDZFXHU1MzlGIFx1NTE2Qlx1NTM0MVx1NUNGNlx1MzA0Qlx1MzA1MVx1MzA2NiBcdTZGMTVcdTMwNEVcdTUxRkFcdTMwNjdcdTMwNkNcdTMwNjgnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDhGXHUzMDVGXHUzMDZFXHUzMDZGXHUzMDg5XHUzMDg0XHUzMDVEXHUzMDU3XHUzMDdFXHUzMDRCXHUzMDUxXHUzMDY2XHUzMDUzXHUzMDRFXHUzMDQ0XHUzMDY3XHUzMDZDXHUzMDY4JyxcbiAgICBzaGltbzogJ1x1NEVCQVx1MzA2Qlx1MzA2Rlx1NTQ0QVx1MzA1Mlx1MzA4OCBcdTMwNDJcdTMwN0VcdTMwNkVcdTkxRTNcdTgyMUYnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA2Qlx1MzA2Rlx1MzA2NFx1MzA1Mlx1MzA4OFx1MzA0Mlx1MzA3RVx1MzA2RVx1MzA2NFx1MzA4QVx1MzA3Nlx1MzA2RCcsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwNkJcdTMwNkZcdTMwNjQnLCAnXHUzMDUyXHUzMDg4XHUzMDQyXHUzMDdFXHUzMDZFJywgJ1x1MzA2NFx1MzA4QVx1MzA3Nlx1MzA2RCddLFxuICAgIGtpbWFyaWppOiAnXHUzMDhGXHUzMDVGXHUzMDZFXHUzMDZGXHUzMDg5XHUzMDg0JyxcbiAgICBnb3JvOiAnXHUzMDhGXHUzMDVGXHUzMDZFXHU1MzlGXHUzMDg0XHUzMDAxXHU0RUJBXHUzMDZCXHUzMDZGXHU1NDRBXHUzMDUyXHUzMDg4JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4Rlx1MzA1Rlx1MzA2RVx1MzA2Rlx1MzA4OVx1MzA4NFx1MzAwMFx1MzA3Mlx1MzA2OFx1MzA2Qlx1MzA2Rlx1MzA2NFx1MzA1Mlx1MzA4OCcsXG4gICAgYXJ0SW5kZXg6IDEwLFxuICB9LFxuICB7XG4gICAgaWQ6IDEyLFxuICAgIHBvZXQ6ICdcdTUwRTdcdTZCNjNcdTkwNERcdTY2MkQnLFxuICAgIGthbWk6ICdcdTU5MjlcdTMwNjRcdTk4QTggXHU5NkYyXHUzMDZFXHU5MDFBXHUzMDcyXHU4REVGIFx1NTQzOVx1MzA0RFx1MzA2OFx1MzA2Mlx1MzA4OCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwN0VcdTMwNjRcdTMwNEJcdTMwNUNcdTMwNEZcdTMwODJcdTMwNkVcdTMwNEJcdTMwODhcdTMwNzJcdTMwNjJcdTMwNzVcdTMwNERcdTMwNjhcdTMwNjJcdTMwODgnLFxuICAgIHNoaW1vOiAnXHUzMDkyXHUzMDY4XHUzMDgxXHUzMDZFXHU1OUZGIFx1MzA1N1x1MzA3MFx1MzA1N1x1MzA2OFx1MzA2OVx1MzA4MVx1MzA4MCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDkyXHUzMDY4XHUzMDgxXHUzMDZFXHUzMDU5XHUzMDRDXHUzMDVGXHUzMDU3XHUzMDcwXHUzMDU3XHUzMDY4XHUzMDY5XHUzMDgxXHUzMDgwJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA5Mlx1MzA2OFx1MzA4MVx1MzA2RVx1MzA1OScsICdcdTMwNENcdTMwNUZcdTMwNTdcdTMwNzBcdTMwNTcnLCAnXHUzMDY4XHUzMDY5XHUzMDgxXHUzMDgwJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwN0VcdTMwNjQnLFxuICAgIGdvcm86ICdcdTU5MjlcdTZEMjVcdTRFNTlcdTU5NzMnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDdFXHUzMDY0XHUzMDAwXHUzMDRBXHUzMDY4XHUzMDgxJyxcbiAgICBhcnRJbmRleDogMTEsXG4gIH0sXG4gIHtcbiAgICBpZDogMTMsXG4gICAgcG9ldDogJ1x1OTY3RFx1NjIxMFx1OTY2MicsXG4gICAga2FtaTogJ1x1N0I1MVx1NkNFMlx1NURCQVx1MzA2RSBcdTVDRjBcdTMwODhcdTMwOEFcdTg0M0RcdTMwNjRcdTMwOEIgXHUzMDdGXHUzMDZBXHUzMDZFXHU1REREJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2NFx1MzA0Rlx1MzA3MFx1MzA2RFx1MzA2RVx1MzA3Rlx1MzA2RFx1MzA4OFx1MzA4QVx1MzA0QVx1MzA2NFx1MzA4Qlx1MzA3Rlx1MzA2QVx1MzA2RVx1MzA0Q1x1MzA2RicsXG4gICAgc2hpbW86ICdcdTYwNEJcdTMwNUVcdTMwNjRcdTMwODJcdTMwOEFcdTMwNjYgXHU2REY1XHUzMDY4XHUzMDZBXHUzMDhBXHUzMDZDXHUzMDhCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTNcdTMwNzJcdTMwNUVcdTMwNjRcdTMwODJcdTMwOEFcdTMwNjZcdTMwNzVcdTMwNjFcdTMwNjhcdTMwNkFcdTMwOEFcdTMwNkNcdTMwOEInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDUzXHUzMDcyXHUzMDVFXHUzMDY0XHUzMDgyJywgJ1x1MzA4QVx1MzA2Nlx1MzA3NVx1MzA2MVx1MzA2OCcsICdcdTMwNkFcdTMwOEFcdTMwNkNcdTMwOEInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2NFx1MzA0RicsXG4gICAgZ29ybzogJ1x1N0E4MVx1MzA0Rlx1OUJDOVx1MzA1RScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNjRcdTMwNEZcdTMwMDBcdTMwNTNcdTMwNDRcdTMwNUUnLFxuICAgIGFydEluZGV4OiAxMixcbiAgfSxcbiAge1xuICAgIGlkOiAxNCxcbiAgICBwb2V0OiAnXHU2Q0IzXHU1MzlGXHU1REU2XHU1OTI3XHU4MUUzJyxcbiAgICBrYW1pOiAnXHU5Njc4XHU1OTY1XHUzMDZFIFx1MzA1N1x1MzA2RVx1MzA3Nlx1MzA4Mlx1MzA2Mlx1MzA1QVx1MzA4QSBcdThBQjBcdTMwODZcdTMwOTFcdTMwNkInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDdGXHUzMDYxXHUzMDZFXHUzMDRGXHUzMDZFXHUzMDU3XHUzMDZFXHUzMDc2XHUzMDgyXHUzMDYyXHUzMDVBXHUzMDhBXHUzMDVGXHUzMDhDXHUzMDg2XHUzMDkxXHUzMDZCJyxcbiAgICBzaGltbzogJ1x1NEU3MVx1MzA4Q1x1MzA1RFx1MzA4MVx1MzA2Qlx1MzA1NyBcdTMwOEZcdTMwOENcdTMwNkFcdTMwODlcdTMwNkFcdTMwNEZcdTMwNkInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Rlx1MzA2MFx1MzA4Q1x1MzA1RFx1MzA4MVx1MzA2Qlx1MzA1N1x1MzA4Rlx1MzA4Q1x1MzA2QVx1MzA4OVx1MzA2QVx1MzA0Rlx1MzA2QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwN0ZcdTMwNjBcdTMwOENcdTMwNURcdTMwODEnLCAnXHUzMDZCXHUzMDU3XHUzMDhGXHUzMDhDXHUzMDZBJywgJ1x1MzA4OVx1MzA2QVx1MzA0Rlx1MzA2QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDdGXHUzMDYxJyxcbiAgICBnb3JvOiAnXHU5MDUzXHUzMDAxXHU0RTcxXHUzMDhDXHUzMDVEXHUzMDQ2JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA3Rlx1MzA2MVx1MzAwMFx1MzA3Rlx1MzA2MFx1MzA4Q1x1MzA1RFx1MzA0NicsXG4gICAgYXJ0SW5kZXg6IDEzLFxuICB9LFxuICB7XG4gICAgaWQ6IDE1LFxuICAgIHBvZXQ6ICdcdTUxNDlcdTVCNURcdTU5MjlcdTc2ODcnLFxuICAgIGthbWk6ICdcdTU0MUJcdTMwNENcdTMwNUZcdTMwODEgXHU2NjI1XHUzMDZFXHU5MUNFXHUzMDZCXHU1MUZBXHUzMDY3XHUzMDY2IFx1ODJFNVx1ODNEQ1x1MzA2NFx1MzA4MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNERcdTMwN0ZcdTMwNENcdTMwNUZcdTMwODFcdTMwNkZcdTMwOEJcdTMwNkVcdTMwNkVcdTMwNkJcdTMwNDRcdTMwNjdcdTMwNjZcdTMwOEZcdTMwNEJcdTMwNkFcdTMwNjRcdTMwODAnLFxuICAgIHNoaW1vOiAnXHUzMDhGXHUzMDRDXHU4ODYzXHU2MjRCXHUzMDZCIFx1OTZFQVx1MzA2Rlx1OTY0RFx1MzA4QVx1MzA2NFx1MzA2NCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDhGXHUzMDRDXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDY3XHUzMDZCXHUzMDg2XHUzMDREXHUzMDZGXHUzMDc1XHUzMDhBXHUzMDY0XHUzMDY0JyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA4Rlx1MzA0Q1x1MzA1M1x1MzA4RFx1MzA4MicsICdcdTMwNjdcdTMwNkJcdTMwODZcdTMwNERcdTMwNkYnLCAnXHUzMDc1XHUzMDhBXHUzMDY0XHUzMDY0J10sXG4gICAga2ltYXJpamk6ICdcdTMwNERcdTMwN0ZcdTMwNENcdTMwNUZcdTMwODFcdTMwNkYnLFxuICAgIGdvcm86ICdcdTU0MUJcdTMwNENcdTMwNUZcdTMwODFcdTMwNkZcdTMwMDFcdTYyMTFcdTMwNENcdTg4NjNcdTYyNEJcdTMwNkInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDREXHUzMDdGXHUzMDRDXHUzMDVGXHUzMDgxXHUzMDZGXHUzMDAwXHUzMDhGXHUzMDRDXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDY3XHUzMDZCJyxcbiAgICBhcnRJbmRleDogMTQsXG4gIH0sXG4gIHtcbiAgICBpZDogMTYsXG4gICAgcG9ldDogJ1x1NEUyRFx1N0QwRFx1OEEwMFx1ODg0Q1x1NUU3MycsXG4gICAga2FtaTogJ1x1N0FDQlx1MzA2MVx1NTIyNVx1MzA4QyBcdTMwNDRcdTMwNkFcdTMwNzBcdTMwNkVcdTVDNzFcdTMwNkUgXHU1Q0YwXHUzMDZCXHU3NTFGXHUzMDc1XHUzMDhCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1Rlx1MzA2MVx1MzA4Rlx1MzA0Qlx1MzA4Q1x1MzA0NFx1MzA2QVx1MzA3MFx1MzA2RVx1MzA4NFx1MzA3RVx1MzA2RVx1MzA3Rlx1MzA2RFx1MzA2Qlx1MzA0QVx1MzA3NVx1MzA4QicsXG4gICAgc2hpbW86ICdcdTMwN0VcdTMwNjRcdTMwNjhcdTMwNTdcdTgwNUVcdTMwNEJcdTMwNzAgXHU0RUNBXHU1RTMwXHUzMDhBXHU2NzY1XHUzMDgwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwN0VcdTMwNjRcdTMwNjhcdTMwNTdcdTMwNERcdTMwNEJcdTMwNzBcdTMwNDRcdTMwN0VcdTMwNEJcdTMwNzhcdTMwOEFcdTMwNTNcdTMwODAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDdFXHUzMDY0XHUzMDY4XHUzMDU3XHUzMDREJywgJ1x1MzA0Qlx1MzA3MFx1MzA0NFx1MzA3RVx1MzA0QicsICdcdTMwNzhcdTMwOEFcdTMwNTNcdTMwODAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1Rlx1MzA2MScsXG4gICAgZ29ybzogJ1x1N0FDQlx1MzA2MVx1NUY4NVx1MzA2NFx1MzA2OCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNUZcdTMwNjFcdTMwMDBcdTMwN0VcdTMwNjRcdTMwNjgnLFxuICAgIGFydEluZGV4OiAxNSxcbiAgfSxcbiAge1xuICAgIGlkOiAxNyxcbiAgICBwb2V0OiAnXHU1NzI4XHU1MzlGXHU2OTZEXHU1RTczXHU2NzFEXHU4MUUzJyxcbiAgICBrYW1pOiAnXHUzMDYxXHUzMDZGXHUzMDg0XHUzMDc2XHUzMDhCIFx1Nzk1RVx1NEVFM1x1MzA4Mlx1MzA0RFx1MzA0Qlx1MzA1QSBcdTdBRENcdTc1MzBcdTVEREQnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDYxXHUzMDZGXHUzMDg0XHUzMDc2XHUzMDhCXHUzMDRCXHUzMDdGXHUzMDg4XHUzMDgyXHUzMDREXHUzMDRCXHUzMDVBXHUzMDVGXHUzMDY0XHUzMDVGXHUzMDRDXHUzMDZGJyxcbiAgICBzaGltbzogJ1x1MzA0Qlx1MzA4OVx1MzA0Rlx1MzA4Q1x1MzA2QVx1MzA5MFx1MzA2QiBcdTZDMzRcdTMwNEZcdTMwNEZcdTMwOEJcdTMwNjhcdTMwNkYnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0Qlx1MzA4OVx1MzA0Rlx1MzA4Q1x1MzA2QVx1MzA5MFx1MzA2Qlx1MzA3Rlx1MzA2NVx1MzA0Rlx1MzA0Rlx1MzA4Qlx1MzA2OFx1MzA2RicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNEJcdTMwODlcdTMwNEZcdTMwOENcdTMwNkEnLCAnXHUzMDkwXHUzMDZCXHUzMDdGXHUzMDY1XHUzMDRGJywgJ1x1MzA0Rlx1MzA4Qlx1MzA2OFx1MzA2RiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDYxXHUzMDZGJyxcbiAgICBnb3JvOiAnXHU1MzQzXHU2NUU5XHUzMDRCXHUzMDg5JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA2MVx1MzA2Rlx1MzA4NFx1MzAwMFx1MzA0Qlx1MzA4OScsXG4gICAgYXJ0SW5kZXg6IDE2LFxuICB9LFxuICB7XG4gICAgaWQ6IDE4LFxuICAgIHBvZXQ6ICdcdTg1RTRcdTUzOUZcdTY1NEZcdTg4NENcdTY3MURcdTgxRTMnLFxuICAgIGthbWk6ICdcdTRGNEZcdTMwNkVcdTZDNUZcdTMwNkUgXHU1Q0I4XHUzMDZCXHUzMDg4XHUzMDhCXHU2Q0UyIFx1MzA4OFx1MzA4Qlx1MzA1NVx1MzA3OFx1MzA4NCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNTlcdTMwN0ZcdTMwNkVcdTMwNDhcdTMwNkVcdTMwNERcdTMwNTdcdTMwNkJcdTMwODhcdTMwOEJcdTMwNkFcdTMwN0ZcdTMwODhcdTMwOEJcdTMwNTVcdTMwNzhcdTMwODQnLFxuICAgIHNoaW1vOiAnXHU1OTIyXHUzMDZFXHU5MDFBXHUzMDcyXHU4REVGIFx1NEVCQVx1NzZFRVx1MzA4OFx1MzA0Rlx1MzA4OVx1MzA4MCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDg2XHUzMDgxXHUzMDZFXHUzMDRCXHUzMDg4XHUzMDcyXHUzMDYyXHUzMDcyXHUzMDY4XHUzMDgxXHUzMDg4XHUzMDRGXHUzMDg5XHUzMDgwJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA4Nlx1MzA4MVx1MzA2RVx1MzA0Qlx1MzA4OCcsICdcdTMwNzJcdTMwNjJcdTMwNzJcdTMwNjhcdTMwODEnLCAnXHUzMDg4XHUzMDRGXHUzMDg5XHUzMDgwJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNTknLFxuICAgIGdvcm86ICdcdTcwQURcdTMwNkVcdTU5MjInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDU5XHUzMDdGXHUzMDZFXHUzMDAwXHUzMDg2XHUzMDgxJyxcbiAgICBhcnRJbmRleDogMTcsXG4gIH0sXG4gIHtcbiAgICBpZDogMTksXG4gICAgcG9ldDogJ1x1NEYwQVx1NTJFMicsXG4gICAga2FtaTogJ1x1OTZFM1x1NkNFMlx1NkY1RiBcdTMwN0ZcdTMwNThcdTMwNEJcdTMwNERcdTg2MDZcdTMwNkUgXHUzMDc1XHUzMDU3XHUzMDZFXHU5NTkzXHUzMDgyJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2QVx1MzA2Qlx1MzA2Rlx1MzA0Q1x1MzA1Rlx1MzA3Rlx1MzA1OFx1MzA0Qlx1MzA0RFx1MzA0Mlx1MzA1N1x1MzA2RVx1MzA3NVx1MzA1N1x1MzA2RVx1MzA3RVx1MzA4MicsXG4gICAgc2hpbW86ICdcdTkwMjJcdTMwNkZcdTMwNjdcdTMwNTNcdTMwNkVcdTRFMTZcdTMwOTIgXHU5MDRFXHUzMDUwXHUzMDU3XHUzMDY2XHUzMDg4XHUzMDY4XHUzMDg0JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNDJcdTMwNkZcdTMwNjdcdTMwNTNcdTMwNkVcdTMwODhcdTMwOTJcdTMwNTlcdTMwNTBcdTMwNTdcdTMwNjZcdTMwODhcdTMwNjhcdTMwODQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDQyXHUzMDZGXHUzMDY3XHUzMDUzXHUzMDZFJywgJ1x1MzA4OFx1MzA5Mlx1MzA1OVx1MzA1MFx1MzA1NycsICdcdTMwNjZcdTMwODhcdTMwNjhcdTMwODQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2QVx1MzA2Qlx1MzA2Rlx1MzA0QycsXG4gICAgZ29ybzogJ1x1OTZFM1x1NkNFMlx1MzA0Q1x1NkNFMVx1MzA2NycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkFcdTMwNkJcdTMwOEZcdTMwNENcdTMwMDBcdTMwNDJcdTMwOEZcdTMwNjcnLFxuICAgIGFydEluZGV4OiAxOCxcbiAgfSxcbiAge1xuICAgIGlkOiAyMCxcbiAgICBwb2V0OiAnXHU1MTQzXHU4MjZGXHU4OUFBXHU3MzhCJyxcbiAgICBrYW1pOiAnXHUzMDhGXHUzMDczXHUzMDZDXHUzMDhDXHUzMDcwIFx1NEVDQVx1MzA2Rlx1MzA1Rlx1NTQwQ1x1MzA1OCBcdTk2RTNcdTZDRTJcdTMwNkFcdTMwOEInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDhGXHUzMDczXHUzMDZDXHUzMDhDXHUzMDcwXHUzMDQ0XHUzMDdFXHUzMDZGXHUzMDVGXHUzMDRBXHUzMDZBXHUzMDU4XHUzMDZBXHUzMDZCXHUzMDZGXHUzMDZBXHUzMDhCJyxcbiAgICBzaGltbzogJ1x1MzA3Rlx1MzA5Mlx1MzA2NFx1MzA0Rlx1MzA1N1x1MzA2Nlx1MzA4MiBcdTkwMjJcdTMwNkZcdTMwODBcdTMwNjhcdTMwNUVcdTYwMURcdTMwNzUnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Rlx1MzA5Mlx1MzA2NFx1MzA0Rlx1MzA1N1x1MzA2Nlx1MzA4Mlx1MzA0Mlx1MzA2Rlx1MzA4MFx1MzA2OFx1MzA1RVx1MzA0QVx1MzA4Mlx1MzA3NScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwN0ZcdTMwOTJcdTMwNjRcdTMwNEZcdTMwNTcnLCAnXHUzMDY2XHUzMDgyXHUzMDQyXHUzMDZGXHUzMDgwJywgJ1x1MzA2OFx1MzA1RVx1MzA0QVx1MzA4Mlx1MzA3NSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDhGXHUzMDczJyxcbiAgICBnb3JvOiAnXHU4QTZCXHUzMDczXHUzMDhCXHUzMDAxXHU4RUFCXHUzMDkyXHU1QzNEXHUzMDRGXHUzMDU3XHUzMDY2XHUzMDgyJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4Rlx1MzA3M1x1MzA4Qlx1MzAwMFx1MzA3Rlx1MzA5Mlx1MzA2NFx1MzA0Rlx1MzA1N1x1MzA2Nlx1MzA4MicsXG4gICAgYXJ0SW5kZXg6IDE5LFxuICB9LFxuICB7XG4gICAgaWQ6IDIxLFxuICAgIHBvZXQ6ICdcdTdEMjBcdTYwMjdcdTZDRDVcdTVFMkInLFxuICAgIGthbWk6ICdcdTRFQ0FcdTY3NjVcdTMwODBcdTMwNjggXHUzMDQ0XHUzMDcyXHUzMDU3XHUzMDcwXHUzMDRCXHUzMDhBXHUzMDZCIFx1OTU3N1x1NjcwOFx1MzA2RScsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDRcdTMwN0VcdTMwNTNcdTMwODBcdTMwNjhcdTMwNDRcdTMwNzJcdTMwNTdcdTMwNzBcdTMwNEJcdTMwOEFcdTMwNkJcdTMwNkFcdTMwNENcdTMwNjRcdTMwNERcdTMwNkUnLFxuICAgIHNoaW1vOiAnXHU2NzA5XHU2NjBFXHUzMDZFXHU2NzA4XHUzMDkyIFx1NUY4NVx1MzA2MVx1NTFGQVx1MzA2N1x1MzA2NFx1MzA4Qlx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQyXHUzMDhBXHUzMDQyXHUzMDUxXHUzMDZFXHUzMDY0XHUzMDREXHUzMDkyXHUzMDdFXHUzMDYxXHUzMDQ0XHUzMDY3XHUzMDY0XHUzMDhCXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Mlx1MzA4QVx1MzA0Mlx1MzA1MVx1MzA2RScsICdcdTMwNjRcdTMwNERcdTMwOTJcdTMwN0VcdTMwNjEnLCAnXHUzMDQ0XHUzMDY3XHUzMDY0XHUzMDhCXHUzMDRCXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDRcdTMwN0VcdTMwNTMnLFxuICAgIGdvcm86ICdcdTRFQ0FcdTVCNTBcdTg3RkInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQ0XHUzMDdFXHUzMDUzXHUzMDAwXHUzMDQyXHUzMDhBJyxcbiAgICBhcnRJbmRleDogMjAsXG4gIH0sXG4gIHtcbiAgICBpZDogMjIsXG4gICAgcG9ldDogJ1x1NjU4N1x1NUM0Qlx1NUVCN1x1NzlDMCcsXG4gICAga2FtaTogJ1x1NTQzOVx1MzA0Rlx1MzA0Qlx1MzA4OVx1MzA2QiBcdTc5Q0JcdTMwNkVcdTgzNDlcdTY3MjhcdTMwNkUgXHUzMDU3XHUzMDkyXHUzMDhCXHUzMDhDXHUzMDcwJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA3NVx1MzA0Rlx1MzA0Qlx1MzA4OVx1MzA2Qlx1MzA0Mlx1MzA0RFx1MzA2RVx1MzA0Rlx1MzA1NVx1MzA0RFx1MzA2RVx1MzA1N1x1MzA5Mlx1MzA4Qlx1MzA4Q1x1MzA3MCcsXG4gICAgc2hpbW86ICdcdTMwODBcdTMwNzlcdTVDNzFcdTk4QThcdTMwOTIgXHUzMDQyXHUzMDg5XHUzMDU3XHUzMDY4XHUzMDQ0XHUzMDc1XHUzMDg5XHUzMDgwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODBcdTMwNzlcdTMwODRcdTMwN0VcdTMwNEJcdTMwNUNcdTMwOTJcdTMwNDJcdTMwODlcdTMwNTdcdTMwNjhcdTMwNDRcdTMwNzVcdTMwODlcdTMwODAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDgwXHUzMDc5XHUzMDg0XHUzMDdFXHUzMDRCJywgJ1x1MzA1Q1x1MzA5Mlx1MzA0Mlx1MzA4OVx1MzA1NycsICdcdTMwNjhcdTMwNDRcdTMwNzVcdTMwODlcdTMwODAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA3NScsXG4gICAgZ29ybzogJ1x1OEUwRlx1MzA4MFx1MzA3OScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNzVcdTMwMDBcdTMwODBcdTMwNzknLFxuICAgIGFydEluZGV4OiAyMSxcbiAgfSxcbiAge1xuICAgIGlkOiAyMyxcbiAgICBwb2V0OiAnXHU1OTI3XHU2QzVGXHU1MzQzXHU5MUNDJyxcbiAgICBrYW1pOiAnXHU2NzA4XHUzMDdGXHUzMDhDXHUzMDcwIFx1NTM0M1x1MzAwNVx1MzA2Qlx1MzA4Mlx1MzA2RVx1MzA1M1x1MzA1RCBcdTMwNEJcdTMwNkFcdTMwNTdcdTMwNTFcdTMwOEMnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDY0XHUzMDREXHUzMDdGXHUzMDhDXHUzMDcwXHUzMDYxXHUzMDYyXHUzMDZCXHUzMDgyXHUzMDZFXHUzMDUzXHUzMDVEXHUzMDRCXHUzMDZBXHUzMDU3XHUzMDUxXHUzMDhDJyxcbiAgICBzaGltbzogJ1x1MzA4Rlx1MzA0Q1x1OEVBQlx1MzA3Mlx1MzA2OFx1MzA2NFx1MzA2RSBcdTc5Q0JcdTMwNkJcdTMwNkZcdTMwNDJcdTMwODlcdTMwNkRcdTMwNjknLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4Rlx1MzA0Q1x1MzA3Rlx1MzA3Mlx1MzA2OFx1MzA2NFx1MzA2RVx1MzA0Mlx1MzA0RFx1MzA2Qlx1MzA2Rlx1MzA0Mlx1MzA4OVx1MzA2RFx1MzA2OScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwOEZcdTMwNENcdTMwN0ZcdTMwNzJcdTMwNjgnLCAnXHUzMDY0XHUzMDZFXHUzMDQyXHUzMDREXHUzMDZCJywgJ1x1MzA2Rlx1MzA0Mlx1MzA4OVx1MzA2RFx1MzA2OSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDY0XHUzMDREJyxcbiAgICBnb3JvOiAnXHU2NzA4XHUzMDAxXHUzMDhGXHUzMDRDXHU4RUFCXHU0RTAwXHUzMDY0JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA2NFx1MzA0RFx1MzAwMFx1MzA4Rlx1MzA0Q1x1MzA3Rlx1MzA3Mlx1MzA2OFx1MzA2NCcsXG4gICAgYXJ0SW5kZXg6IDIyLFxuICB9LFxuICB7XG4gICAgaWQ6IDI0LFxuICAgIHBvZXQ6ICdcdTgzQzVcdTVCQjYnLFxuICAgIGthbWk6ICdcdTMwNTNcdTMwNkVcdTMwNUZcdTMwNzNcdTMwNkYgXHU1RTYzXHUzMDgyXHUzMDY4XHUzMDhBXHUzMDQyXHUzMDc4XHUzMDVBIFx1NjI0Qlx1NTQxMVx1NUM3MScsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNTNcdTMwNkVcdTMwNUZcdTMwNzNcdTMwNkZcdTMwNkNcdTMwNTVcdTMwODJcdTMwNjhcdTMwOEFcdTMwNDJcdTMwNzhcdTMwNUFcdTMwNUZcdTMwODBcdTMwNTFcdTMwODRcdTMwN0UnLFxuICAgIHNoaW1vOiAnXHU3RDA1XHU4NDQ5XHUzMDZFXHU5MzI2IFx1Nzk1RVx1MzA2RVx1MzA3RVx1MzA2Qlx1MzA3RVx1MzA2QicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDgyXHUzMDdGXHUzMDYyXHUzMDZFXHUzMDZCXHUzMDU3XHUzMDREXHUzMDRCXHUzMDdGXHUzMDZFXHUzMDdFXHUzMDZCXHUzMDdFXHUzMDZCJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA4Mlx1MzA3Rlx1MzA2Mlx1MzA2RVx1MzA2QicsICdcdTMwNTdcdTMwNERcdTMwNEJcdTMwN0ZcdTMwNkUnLCAnXHUzMDdFXHUzMDZCXHUzMDdFXHUzMDZCJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNTNcdTMwNkUnLFxuICAgIGdvcm86ICdcdTMwNTNcdTMwNkVcdTdEMDVcdTg0NDknLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDUzXHUzMDZFXHUzMDAwXHUzMDgyXHUzMDdGXHUzMDU4JyxcbiAgICBhcnRJbmRleDogMjMsXG4gIH0sXG4gIHtcbiAgICBpZDogMjUsXG4gICAgcG9ldDogJ1x1NEUwOVx1Njc2MVx1NTNGM1x1NTkyN1x1ODFFMycsXG4gICAga2FtaTogJ1x1NTQwRFx1MzA2Qlx1MzA1N1x1OENBMFx1MzA2Rlx1MzA3MCBcdTkwMjJcdTU3NDJcdTVDNzFcdTMwNkUgXHUzMDU1XHUzMDZEXHUzMDRCXHUzMDY1XHUzMDg5JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2QVx1MzA2Qlx1MzA1N1x1MzA0QVx1MzA2Rlx1MzA3MFx1MzA0Mlx1MzA3NVx1MzA1NVx1MzA0Qlx1MzA4NFx1MzA3RVx1MzA2RVx1MzA1NVx1MzA2RFx1MzA0Qlx1MzA2NVx1MzA4OScsXG4gICAgc2hpbW86ICdcdTRFQkFcdTMwNkJcdTc3RTVcdTMwODlcdTMwOENcdTMwNjcgXHU2NzY1XHUzMDhCXHUzMDg4XHUzMDU3XHUzMDgyXHUzMDRDXHUzMDZBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzJcdTMwNjhcdTMwNkJcdTMwNTdcdTMwODlcdTMwOENcdTMwNjdcdTMwNEZcdTMwOEJcdTMwODhcdTMwNTdcdTMwODJcdTMwNENcdTMwNkEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDcyXHUzMDY4XHUzMDZCXHUzMDU3XHUzMDg5JywgJ1x1MzA4Q1x1MzA2N1x1MzA0Rlx1MzA4Qlx1MzA4OCcsICdcdTMwNTdcdTMwODJcdTMwNENcdTMwNkEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2QVx1MzA2Qlx1MzA1NycsXG4gICAgZ29ybzogJ1x1NEY1NVx1MzA1N1x1MzAwMVx1NEVCQVx1MzA2Qlx1MzA1NycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkFcdTMwNkJcdTMwNTdcdTMwMDBcdTMwNzJcdTMwNjhcdTMwNkJcdTMwNTcnLFxuICAgIGFydEluZGV4OiAyNCxcbiAgfSxcbiAge1xuICAgIGlkOiAyNixcbiAgICBwb2V0OiAnXHU4QzlFXHU0RkUxXHU1MTZDJyxcbiAgICBrYW1pOiAnXHU1QzBGXHU1MDA5XHU1QzcxIFx1NUNGMFx1MzA2RVx1MzA4Mlx1MzA3Rlx1MzA2Mlx1ODQ0OSBcdTVGQzNcdTMwNDJcdTMwODlcdTMwNzAnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDRBXHUzMDUwXHUzMDg5XHUzMDg0XHUzMDdFXHUzMDdGXHUzMDZEXHUzMDZFXHUzMDgyXHUzMDdGXHUzMDYyXHUzMDcwXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDQyXHUzMDg5XHUzMDcwJyxcbiAgICBzaGltbzogJ1x1NEVDQVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RSBcdTMwN0ZcdTMwODZcdTMwNERcdTVGODVcdTMwNUZcdTMwNkFcdTMwODAnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0NFx1MzA3RVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RVx1MzA3Rlx1MzA4Nlx1MzA0RFx1MzA3RVx1MzA1Rlx1MzA2QVx1MzA4MCcsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNDRcdTMwN0VcdTMwNzJcdTMwNjhcdTMwNUYnLCAnXHUzMDczXHUzMDZFXHUzMDdGXHUzMDg2XHUzMDREJywgJ1x1MzA3RVx1MzA1Rlx1MzA2QVx1MzA4MCddLFxuICAgIGtpbWFyaWppOiAnXHUzMDRBXHUzMDUwJyxcbiAgICBnb3JvOiAnXHU1QzBGXHU1MDA5XHU1QzcxXHU0RUNBXHU0RTAwXHU1RUE2XHUzMDZFXHU2REYxXHU5NkVBJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0QVx1MzA1MFx1MzA4OVx1MzA4NFx1MzA3RVx1MzAwMFx1MzA0NFx1MzA3RVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RVx1MzA3Rlx1MzA4Nlx1MzA0RCcsXG4gICAgYXJ0SW5kZXg6IDI1LFxuICB9LFxuICB7XG4gICAgaWQ6IDI3LFxuICAgIHBvZXQ6ICdcdTRFMkRcdTdEMERcdThBMDBcdTUxN0NcdThGMTQnLFxuICAgIGthbWk6ICdcdTMwN0ZcdTMwNEJcdTMwNkVcdTUzOUYgXHUzMDhGXHUzMDREXHUzMDY2XHU2RDQxXHUzMDhCXHUzMDhCIFx1NkNDOVx1NURERCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwN0ZcdTMwNEJcdTMwNkVcdTMwNkZcdTMwODlcdTMwOEZcdTMwNERcdTMwNjZcdTMwNkFcdTMwNENcdTMwOEJcdTMwOEJcdTMwNDRcdTMwNjVcdTMwN0ZcdTMwNENcdTMwNkYnLFxuICAgIHNoaW1vOiAnXHUzMDQ0XHUzMDY0XHU4OThCXHUzMDREXHUzMDY4XHUzMDY2XHUzMDRCIFx1NjA0Qlx1MzA1N1x1MzA0Qlx1MzA4Qlx1MzA4OVx1MzA4MCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQ0XHUzMDY0XHUzMDdGXHUzMDREXHUzMDY4XHUzMDY2XHUzMDRCXHUzMDUzXHUzMDcyXHUzMDU3XHUzMDRCXHUzMDhCXHUzMDg5XHUzMDgwJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0NFx1MzA2NFx1MzA3Rlx1MzA0RFx1MzA2OCcsICdcdTMwNjZcdTMwNEJcdTMwNTNcdTMwNzJcdTMwNTcnLCAnXHUzMDRCXHUzMDhCXHUzMDg5XHUzMDgwJ10sXG4gICAga2ltYXJpamk6ICdcdTMwN0ZcdTMwNEJcdTMwNkUnLFxuICAgIGdvcm86ICdcdTMwN0ZcdTMwNEJcdTMwNkVcdTUzOUZcdTMwNDRcdTMwNjRcdTg5OEJcdTgwNUVcdTMwNERcdUZGMUYnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDdGXHUzMDRCXHUzMDZFXHUzMDZGXHUzMDg5XHUzMDAwXHUzMDQ0XHUzMDY0XHUzMDdGXHUzMDREXHUzMDREJyxcbiAgICBhcnRJbmRleDogMjYsXG4gIH0sXG4gIHtcbiAgICBpZDogMjgsXG4gICAgcG9ldDogJ1x1NkU5MFx1NUI5N1x1NEU4RVx1NjcxRFx1ODFFMycsXG4gICAga2FtaTogJ1x1NUM3MVx1OTFDQ1x1MzA2RiBcdTUxQUNcdTMwNUVcdTVCQzJcdTMwNTdcdTMwNTUgXHUzMDdFXHUzMDU1XHUzMDhBXHUzMDUxXHUzMDhCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4NFx1MzA3RVx1MzA1Nlx1MzA2OFx1MzA2Rlx1MzA3NVx1MzA4Nlx1MzA1RVx1MzA1NVx1MzA3M1x1MzA1N1x1MzA1NVx1MzA3RVx1MzA1NVx1MzA4QVx1MzA1MVx1MzA4QicsXG4gICAgc2hpbW86ICdcdTRFQkFcdTc2RUVcdTMwODJcdTgzNDlcdTMwODIgXHUzMDRCXHUzMDhDXHUzMDZDXHUzMDY4XHU2MDFEXHUzMDc4XHUzMDcwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzJcdTMwNjhcdTMwODFcdTMwODJcdTMwNEZcdTMwNTVcdTMwODJcdTMwNEJcdTMwOENcdTMwNkNcdTMwNjhcdTMwNEFcdTMwODJcdTMwNzhcdTMwNzAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDcyXHUzMDY4XHUzMDgxXHUzMDgyXHUzMDRGJywgJ1x1MzA1NVx1MzA4Mlx1MzA0Qlx1MzA4Q1x1MzA2QycsICdcdTMwNjhcdTMwNEFcdTMwODJcdTMwNzhcdTMwNzAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4NFx1MzA3RVx1MzA1NicsXG4gICAgZ29ybzogJ1x1NUM3MVx1OTFDQ1x1MzAwMVx1MzA3Mlx1MzA2OFx1NzZFRScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwODRcdTMwN0VcdTMwNTZcdTMwNjhcdTMwMDBcdTMwNzJcdTMwNjhcdTMwODEnLFxuICAgIGFydEluZGV4OiAyNyxcbiAgfSxcbiAge1xuICAgIGlkOiAyOSxcbiAgICBwb2V0OiAnXHU1MUUxXHU2Q0IzXHU1MTg1XHU4RUFDXHU2MDUyJyxcbiAgICBrYW1pOiAnXHU1RkMzXHUzMDQyXHUzMDY2XHUzMDZCIFx1NjI5OFx1MzA4OVx1MzA3MFx1MzA4NFx1NjI5OFx1MzA4OVx1MzA4MCBcdTUyMURcdTk3MUNcdTMwNkUnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDQyXHUzMDY2XHUzMDZCXHUzMDkyXHUzMDg5XHUzMDcwXHUzMDg0XHUzMDkyXHUzMDg5XHUzMDgwXHUzMDZGXHUzMDY0XHUzMDU3XHUzMDgyXHUzMDZFJyxcbiAgICBzaGltbzogJ1x1MzA0QVx1MzA0RFx1MzA3RVx1MzA2OVx1MzA2Rlx1MzA1Qlx1MzA4QiBcdTc2N0RcdTgzQ0FcdTMwNkVcdTgyQjEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0QVx1MzA0RFx1MzA3RVx1MzA2OVx1MzA2Rlx1MzA1Qlx1MzA4Qlx1MzA1N1x1MzA4OVx1MzA0RVx1MzA0Rlx1MzA2RVx1MzA2Rlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNEFcdTMwNERcdTMwN0VcdTMwNjlcdTMwNkYnLCAnXHUzMDVCXHUzMDhCXHUzMDU3XHUzMDg5XHUzMDRFJywgJ1x1MzA0Rlx1MzA2RVx1MzA2Rlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDQyJyxcbiAgICBnb3JvOiAnXHUzMDUzXHUzMDUzXHUzMDhEXHU5NzUyJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1M1x1MzA1M1x1MzA4RFx1MzAwMFx1MzA0Mlx1MzA0QScsXG4gICAgYXJ0SW5kZXg6IDI4LFxuICB9LFxuICB7XG4gICAgaWQ6IDMwLFxuICAgIHBvZXQ6ICdcdTU4RUNcdTc1MUZcdTVGRTBcdTVDOTEnLFxuICAgIGthbWk6ICdcdTY3MDlcdTY2MEVcdTMwNkUgXHUzMDY0XHUzMDhDXHUzMDZBXHUzMDRGXHU4OThCXHUzMDQ4XHUzMDU3IFx1NTIyNVx1MzA4Q1x1MzA4OFx1MzA4QScsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwOEFcdTMwNDJcdTMwNTFcdTMwNkVcdTMwNjRcdTMwOENcdTMwNkFcdTMwNEZcdTMwN0ZcdTMwNDhcdTMwNTdcdTMwOEZcdTMwNEJcdTMwOENcdTMwODhcdTMwOEEnLFxuICAgIHNoaW1vOiAnXHU2NjgxXHUzMDcwXHUzMDRCXHUzMDhBIFx1MzA0Nlx1MzA0RFx1MzA4Mlx1MzA2RVx1MzA2Rlx1MzA2QVx1MzA1NycsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQyXHUzMDRCXHUzMDY0XHUzMDREXHUzMDcwXHUzMDRCXHUzMDhBXHUzMDQ2XHUzMDREXHUzMDgyXHUzMDZFXHUzMDZGXHUzMDZBXHUzMDU3JyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Mlx1MzA0Qlx1MzA2NFx1MzA0RFx1MzA3MCcsICdcdTMwNEJcdTMwOEFcdTMwNDZcdTMwNERcdTMwODInLCAnXHUzMDZFXHUzMDZGXHUzMDZBXHUzMDU3J10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwOEFcdTMwNDInLFxuICAgIGdvcm86ICdcdTMwNDJcdTMwOEFcdTMwODNcdTMwMDFcdThENjQnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDhBXHUzMDgzXHUzMDAwXHUzMDQyXHUzMDRCJyxcbiAgICBhcnRJbmRleDogMjksXG4gIH0sXG4gIHtcbiAgICBpZDogMzEsXG4gICAgcG9ldDogJ1x1NTc0Mlx1NEUwQVx1NjYyRlx1NTI0NycsXG4gICAga2FtaTogJ1x1NjcxRFx1MzA3Q1x1MzA4OVx1MzA1MSBcdTY3MDlcdTY2MEVcdTMwNkVcdTY3MDhcdTMwNjggXHU4OThCXHUzMDhCXHUzMDdFXHUzMDY3XHUzMDZCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA1NVx1MzA3Q1x1MzA4OVx1MzA1MVx1MzA0Mlx1MzA4QVx1MzA0Mlx1MzA1MVx1MzA2RVx1MzA2NFx1MzA0RFx1MzA2OFx1MzA3Rlx1MzA4Qlx1MzA3RVx1MzA2N1x1MzA2QicsXG4gICAgc2hpbW86ICdcdTU0MDlcdTkxQ0VcdTMwNkVcdTkxQ0NcdTMwNkIgXHU5NjREXHUzMDhDXHUzMDhCXHU3NjdEXHU5NkVBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODhcdTMwNTdcdTMwNkVcdTMwNkVcdTMwNTVcdTMwNjhcdTMwNkJcdTMwNzVcdTMwOENcdTMwOEJcdTMwNTdcdTMwODlcdTMwODZcdTMwNEQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDg4XHUzMDU3XHUzMDZFXHUzMDZFXHUzMDU1JywgJ1x1MzA2OFx1MzA2Qlx1MzA3NVx1MzA4Q1x1MzA4QicsICdcdTMwNTdcdTMwODlcdTMwODZcdTMwNEQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA1NVx1MzA3Q1x1MzA4OVx1MzA1MVx1MzA0MicsXG4gICAgZ29ybzogJ1x1NjcxRFx1MzA3Q1x1MzA4OVx1MzA1MVx1NjcwOVx1NjYwRVx1MzA2RVx1NTQwOVx1OTFDRScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNTVcdTMwN0NcdTMwODlcdTMwNTFcdTMwNDJcdTMwOEFcdTMwNDJcdTMwNTFcdTMwNkVcdTMwMDBcdTMwODhcdTMwNTdcdTMwNkUnLFxuICAgIGFydEluZGV4OiAzMCxcbiAgfSxcbiAge1xuICAgIGlkOiAzMixcbiAgICBwb2V0OiAnXHU2NjI1XHU5MDUzXHU1MjE3XHU2QTM5JyxcbiAgICBrYW1pOiAnXHU1QzcxXHU1REREXHUzMDZCIFx1OThBOFx1MzA2RVx1MzA0Qlx1MzA1MVx1MzA1Rlx1MzA4QiBcdTMwNTdcdTMwNENcdTMwODlcdTMwN0ZcdTMwNkYnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg0XHUzMDdFXHUzMDRDXHUzMDZGXHUzMDZCXHUzMDRCXHUzMDVDXHUzMDZFXHUzMDRCXHUzMDUxXHUzMDVGXHUzMDhCXHUzMDU3XHUzMDRDXHUzMDg5XHUzMDdGXHUzMDZGJyxcbiAgICBzaGltbzogJ1x1NkQ0MVx1MzA4Q1x1MzA4Mlx1MzA0Mlx1MzA3OFx1MzA2QyBcdTdEMDVcdTg0NDlcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA2QVx1MzA0Q1x1MzA4Q1x1MzA4Mlx1MzA0Mlx1MzA3OFx1MzA2Q1x1MzA4Mlx1MzA3Rlx1MzA2Mlx1MzA2QVx1MzA4QVx1MzA1MVx1MzA4QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNkFcdTMwNENcdTMwOENcdTMwODJcdTMwNDInLCAnXHUzMDc4XHUzMDZDXHUzMDgyXHUzMDdGXHUzMDYyJywgJ1x1MzA2QVx1MzA4QVx1MzA1MVx1MzA4QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg0XHUzMDdFXHUzMDRDJyxcbiAgICBnb3JvOiAnXHU1QzcxXHUzMDRDXHU2RDQxXHUzMDhDXHUzMDhCJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4NFx1MzA3RVx1MzA0Q1x1MzAwMFx1MzA2QVx1MzA0Q1x1MzA4Q1x1MzA4QicsXG4gICAgYXJ0SW5kZXg6IDMxLFxuICB9LFxuICB7XG4gICAgaWQ6IDMzLFxuICAgIHBvZXQ6ICdcdTdEMDBcdTUzQ0JcdTUyNDcnLFxuICAgIGthbWk6ICdcdTMwNzJcdTMwNTVcdTMwNEJcdTMwNUZcdTMwNkUgXHU1MTQ5XHUzMDZFXHUzMDY5XHUzMDUxXHUzMDREIFx1NjYyNVx1MzA2RVx1NjVFNVx1MzA2QicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNzJcdTMwNTVcdTMwNEJcdTMwNUZcdTMwNkVcdTMwNzJcdTMwNEJcdTMwOEFcdTMwNkVcdTMwNjlcdTMwNTFcdTMwNERcdTMwNkZcdTMwOEJcdTMwNkVcdTMwNzJcdTMwNkInLFxuICAgIHNoaW1vOiAnXHU5NzU5XHU1RkMzXHUzMDZBXHUzMDRGIFx1ODJCMVx1MzA2RVx1NjU2M1x1MzA4Qlx1MzA4OVx1MzA4MCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDU3XHUzMDY1XHUzMDU0XHUzMDUzXHUzMDhEXHUzMDZBXHUzMDRGXHUzMDZGXHUzMDZBXHUzMDZFXHUzMDYxXHUzMDhCXHUzMDg5XHUzMDgwJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1N1x1MzA2NVx1MzA1NFx1MzA1M1x1MzA4RCcsICdcdTMwNkFcdTMwNEZcdTMwNkZcdTMwNkFcdTMwNkUnLCAnXHUzMDYxXHUzMDhCXHUzMDg5XHUzMDgwJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNzJcdTMwNTUnLFxuICAgIGdvcm86ICdcdTRFNDVcdTY1QjlcdTMwNkVcdTk3NTknLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDcyXHUzMDU1XHUzMDRCXHUzMDVGXHUzMDZFXHUzMDAwXHUzMDU3XHUzMDY1JyxcbiAgICBhcnRJbmRleDogMzIsXG4gIH0sXG4gIHtcbiAgICBpZDogMzQsXG4gICAgcG9ldDogJ1x1ODVFNFx1NTM5Rlx1ODIwOFx1OThBOCcsXG4gICAga2FtaTogJ1x1OEFCMFx1MzA5Mlx1MzA0Qlx1MzA4MiBcdTc3RTVcdTMwOEJcdTRFQkFcdTMwNkJcdTMwNUJcdTMwODAgXHU5QUQ4XHU3ODAyXHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1Rlx1MzA4Q1x1MzA5Mlx1MzA0Qlx1MzA4Mlx1MzA1N1x1MzA4Qlx1MzA3Mlx1MzA2OFx1MzA2Qlx1MzA1Qlx1MzA4MFx1MzA1Rlx1MzA0Qlx1MzA1NVx1MzA1NFx1MzA2RScsXG4gICAgc2hpbW86ICdcdTY3N0VcdTMwODJcdTY2MTRcdTMwNkUgXHU1M0NCXHUzMDZBXHUzMDg5XHUzMDZBXHUzMDRGXHUzMDZCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwN0VcdTMwNjRcdTMwODJcdTMwODBcdTMwNEJcdTMwNTdcdTMwNkVcdTMwNjhcdTMwODJcdTMwNkFcdTMwODlcdTMwNkFcdTMwNEZcdTMwNkInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDdFXHUzMDY0XHUzMDgyXHUzMDgwXHUzMDRCJywgJ1x1MzA1N1x1MzA2RVx1MzA2OFx1MzA4Mlx1MzA2QScsICdcdTMwODlcdTMwNkFcdTMwNEZcdTMwNkInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1Rlx1MzA4QycsXG4gICAgZ29ybzogJ1x1OEFCMFx1NUY4NVx1MzA2NFx1MzA4Mlx1NjYxNCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNUZcdTMwOENcdTMwN0VcdTMwNjRcdTMwODJcdTMwMDBcdTMwODBcdTMwNEJcdTMwNTcnLFxuICAgIGFydEluZGV4OiAzMyxcbiAgfSxcbiAge1xuICAgIGlkOiAzNSxcbiAgICBwb2V0OiAnXHU3RDAwXHU4Q0FCXHU0RTRCJyxcbiAgICBrYW1pOiAnXHU0RUJBXHUzMDZGXHUzMDQ0XHUzMDU1IFx1NUZDM1x1MzA4Mlx1NzdFNVx1MzA4OVx1MzA1QSBcdTMwNzVcdTMwOEJcdTMwNTVcdTMwNjhcdTMwNkYnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDcyXHUzMDY4XHUzMDZGXHUzMDQ0XHUzMDU1XHUzMDUzXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDU3XHUzMDg5XHUzMDVBXHUzMDc1XHUzMDhCXHUzMDU1XHUzMDY4XHUzMDZGJyxcbiAgICBzaGltbzogJ1x1ODJCMVx1MzA1RVx1NjYxNFx1MzA2RSBcdTk5OTlcdTMwNkJcdTMwNkJcdTMwN0JcdTMwNzJcdTMwNTFcdTMwOEInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA2Rlx1MzA2QVx1MzA1RVx1MzA4MFx1MzA0Qlx1MzA1N1x1MzA2RVx1MzA0Qlx1MzA2Qlx1MzA2Qlx1MzA3Qlx1MzA3Mlx1MzA1MVx1MzA4QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNkZcdTMwNkFcdTMwNUVcdTMwODBcdTMwNEInLCAnXHUzMDU3XHUzMDZFXHUzMDRCXHUzMDZCXHUzMDZCJywgJ1x1MzA3Qlx1MzA3Mlx1MzA1MVx1MzA4QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDcyXHUzMDY4XHUzMDZGJyxcbiAgICBnb3JvOiAnXHU0RUJBXHUzMDZGXHU4MkIxXHUzMDVFJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA2Rlx1MzAwMFx1MzA2Rlx1MzA2QVx1MzA1RScsXG4gICAgYXJ0SW5kZXg6IDM0LFxuICB9LFxuICB7XG4gICAgaWQ6IDM2LFxuICAgIHBvZXQ6ICdcdTZFMDVcdTUzOUZcdTZERjFcdTk5MEFcdTcyMzYnLFxuICAgIGthbWk6ICdcdTU5MEZcdTMwNkVcdTU5MUNcdTMwNkYgXHUzMDdFXHUzMDYwXHU1QkI1XHUzMDZBXHUzMDRDXHUzMDg5IFx1NjYwRVx1MzA1MVx1MzA2Q1x1MzA4Qlx1MzA5MicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNkFcdTMwNjRcdTMwNkVcdTMwODhcdTMwNkZcdTMwN0VcdTMwNjBcdTMwODhcdTMwNzJcdTMwNkFcdTMwNENcdTMwODlcdTMwNDJcdTMwNTFcdTMwNkNcdTMwOEJcdTMwOTInLFxuICAgIHNoaW1vOiAnXHU5NkYyXHUzMDZFXHUzMDQ0XHUzMDY1XHUzMDUzXHUzMDZCIFx1NjcwOFx1NUJCRlx1MzA4Qlx1MzA4OVx1MzA4MCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDRGXHUzMDgyXHUzMDZFXHUzMDQ0XHUzMDY1XHUzMDUzXHUzMDZCXHUzMDY0XHUzMDREXHUzMDg0XHUzMDY5XHUzMDhCXHUzMDg5XHUzMDgwJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Rlx1MzA4Mlx1MzA2RVx1MzA0NFx1MzA2NScsICdcdTMwNTNcdTMwNkJcdTMwNjRcdTMwNERcdTMwODQnLCAnXHUzMDY5XHUzMDhCXHUzMDg5XHUzMDgwJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNkFcdTMwNjQnLFxuICAgIGdvcm86ICdcdTYxRDBcdTMwNEZcdTMwODJcdTMwNkUnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDZBXHUzMDY0XHUzMDAwXHUzMDRGXHUzMDgyXHUzMDZFJyxcbiAgICBhcnRJbmRleDogMzUsXG4gIH0sXG4gIHtcbiAgICBpZDogMzcsXG4gICAgcG9ldDogJ1x1NjU4N1x1NUM0Qlx1NjcxRFx1NUVCNycsXG4gICAga2FtaTogJ1x1NzY3RFx1OTczMlx1MzA2QiBcdTk4QThcdTMwNkVcdTU0MzlcdTMwNERcdTMwNTdcdTMwNEYgXHU3OUNCXHUzMDZFXHU5MUNFXHUzMDZGJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1N1x1MzA4OVx1MzA2NFx1MzA4Nlx1MzA2Qlx1MzA0Qlx1MzA1Q1x1MzA2RVx1MzA3NVx1MzA0RFx1MzA1N1x1MzA0Rlx1MzA0Mlx1MzA0RFx1MzA2RVx1MzA2RVx1MzA2RicsXG4gICAgc2hpbW86ICdcdTMwNjRcdTMwODlcdTMwNkNcdTMwNERcdTMwNjhcdTMwODFcdTMwNkMgXHU3Mzg5XHUzMDVFXHU2NTYzXHUzMDhBXHUzMDUxXHUzMDhCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNjRcdTMwODlcdTMwNkNcdTMwNERcdTMwNjhcdTMwODFcdTMwNkNcdTMwNUZcdTMwN0VcdTMwNUVcdTMwNjFcdTMwOEFcdTMwNTFcdTMwOEInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDY0XHUzMDg5XHUzMDZDXHUzMDREXHUzMDY4JywgJ1x1MzA4MVx1MzA2Q1x1MzA1Rlx1MzA3RVx1MzA1RScsICdcdTMwNjFcdTMwOEFcdTMwNTFcdTMwOEInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1N1x1MzA4OScsXG4gICAgZ29ybzogJ1x1MzA1N1x1MzA4OVx1MzA2NFx1MzA4OScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNTdcdTMwODlcdTMwMDBcdTMwNjRcdTMwODknLFxuICAgIGFydEluZGV4OiAzNixcbiAgfSxcbiAge1xuICAgIGlkOiAzOCxcbiAgICBwb2V0OiAnXHU1M0YzXHU4RkQxJyxcbiAgICBrYW1pOiAnXHU1RkQ4XHUzMDg5XHUzMDhCXHUzMDhCIFx1OEVBQlx1MzA5Mlx1MzA3MFx1NjAxRFx1MzA2Rlx1MzA1QSBcdThBOTNcdTMwNzJcdTMwNjZcdTMwNTcnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDhGXHUzMDU5XHUzMDg5XHUzMDhCXHUzMDhCXHUzMDdGXHUzMDkyXHUzMDcwXHUzMDRBXHUzMDgyXHUzMDZGXHUzMDVBXHUzMDYxXHUzMDRCXHUzMDcyXHUzMDY2XHUzMDU3JyxcbiAgICBzaGltbzogJ1x1NEVCQVx1MzA2RVx1NTQ3RFx1MzA2RSBcdTYwRENcdTMwNTdcdTMwNEZcdTMwODJcdTMwNDJcdTMwOEJcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA2RVx1MzA0NFx1MzA2RVx1MzA2MVx1MzA2RVx1MzA5Mlx1MzA1N1x1MzA0Rlx1MzA4Mlx1MzA0Mlx1MzA4Qlx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwNkVcdTMwNDRcdTMwNkUnLCAnXHUzMDYxXHUzMDZFXHUzMDkyXHUzMDU3XHUzMDRGJywgJ1x1MzA4Mlx1MzA0Mlx1MzA4Qlx1MzA0Qlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDhGXHUzMDU5XHUzMDg5JyxcbiAgICBnb3JvOiAnXHU1RkQ4XHUzMDg5XHUzMDhCXHUzMDhCXHU0RUJBXHUzMDZFXHU1NDdEJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4Rlx1MzA1OVx1MzA4OVx1MzA4Qlx1MzA4Qlx1MzAwMFx1MzA3Mlx1MzA2OFx1MzA2RVx1MzA0NFx1MzA2RVx1MzA2MScsXG4gICAgYXJ0SW5kZXg6IDM3LFxuICB9LFxuICB7XG4gICAgaWQ6IDM5LFxuICAgIHBvZXQ6ICdcdTUzQzJcdThCNzBcdTdCNDknLFxuICAgIGthbWk6ICdcdTZENDVcdTgzMDVcdTc1MUZcdTMwNkUgXHU1QzBGXHU5MUNFXHUzMDZFXHU3QkUwXHU1MzlGIFx1MzA1N1x1MzA2RVx1MzA3Nlx1MzA4Q1x1MzA2OScsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwNTVcdTMwNjJcdTMwNzVcdTMwNkVcdTMwOTJcdTMwNkVcdTMwNkVcdTMwNTdcdTMwNkVcdTMwNkZcdTMwODlcdTMwNTdcdTMwNkVcdTMwNzZcdTMwOENcdTMwNjknLFxuICAgIHNoaW1vOiAnXHUzMDQyXHUzMDdFXHUzMDhBXHUzMDY2XHUzMDZBXHUzMDY5XHUzMDRCIFx1NEVCQVx1MzA2RVx1NjA0Qlx1MzA1N1x1MzA0RCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQyXHUzMDdFXHUzMDhBXHUzMDY2XHUzMDZBXHUzMDY5XHUzMDRCXHUzMDcyXHUzMDY4XHUzMDZFXHUzMDUzXHUzMDcyXHUzMDU3XHUzMDREJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Mlx1MzA3RVx1MzA4QVx1MzA2Nlx1MzA2QScsICdcdTMwNjlcdTMwNEJcdTMwNzJcdTMwNjhcdTMwNkUnLCAnXHUzMDUzXHUzMDcyXHUzMDU3XHUzMDREJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwNTVcdTMwNjInLFxuICAgIGdvcm86ICdcdTY3MURcdTMwMDFcdTUzNDFcdTMwNDJcdTMwN0VcdTMwOEEnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDU1XHUzMDAwXHUzMDU4XHUzMDg1XHUzMDQ2XHUzMDQyXHUzMDdFXHUzMDhBJyxcbiAgICBhcnRJbmRleDogMzgsXG4gIH0sXG4gIHtcbiAgICBpZDogNDAsXG4gICAgcG9ldDogJ1x1NUU3M1x1NTE3Q1x1NzZEQicsXG4gICAga2FtaTogJ1x1MzA1N1x1MzA2RVx1MzA3Nlx1MzA4Q1x1MzA2OSBcdTgyNzJcdTMwNkJcdTUxRkFcdTMwNjdcdTMwNkJcdTMwNTFcdTMwOEEgXHUzMDhGXHUzMDRDXHU2MDRCXHUzMDZGJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1N1x1MzA2RVx1MzA3Nlx1MzA4Q1x1MzA2OVx1MzA0NFx1MzA4RFx1MzA2Qlx1MzA0NFx1MzA2N1x1MzA2Qlx1MzA1MVx1MzA4QVx1MzA4Rlx1MzA0Q1x1MzA1M1x1MzA3Mlx1MzA2RicsXG4gICAgc2hpbW86ICdcdTMwODJcdTMwNkVcdTMwODRcdTYwMURcdTMwNzVcdTMwNjggXHU0RUJBXHUzMDZFXHU1NTRGXHUzMDc1XHUzMDdFXHUzMDY3JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODJcdTMwNkVcdTMwODRcdTMwNEFcdTMwODJcdTMwNzVcdTMwNjhcdTMwNzJcdTMwNjhcdTMwNkVcdTMwNjhcdTMwNzVcdTMwN0VcdTMwNjcnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDgyXHUzMDZFXHUzMDg0XHUzMDRBXHUzMDgyJywgJ1x1MzA3NVx1MzA2OFx1MzA3Mlx1MzA2OFx1MzA2RScsICdcdTMwNjhcdTMwNzVcdTMwN0VcdTMwNjcnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1N1x1MzA2RScsXG4gICAgZ29ybzogJ1x1MzA1N1x1MzA2RVx1MzA4Mlx1MzA2RScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNTdcdTMwNkVcdTMwMDBcdTMwODJcdTMwNkUnLFxuICAgIGFydEluZGV4OiAzOSxcbiAgfSxcbiAge1xuICAgIGlkOiA0MSxcbiAgICBwb2V0OiAnXHU1OEVDXHU3NTFGXHU1RkUwXHU4OThCJyxcbiAgICBrYW1pOiAnXHU2MDRCXHUzMDU5XHUzMDY2XHUzMDc1IFx1MzA4Rlx1MzA0Q1x1NTQwRFx1MzA2Rlx1MzA3RVx1MzA2MFx1MzA0RCBcdTdBQ0JcdTMwNjFcdTMwNkJcdTMwNTFcdTMwOEEnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDUzXHUzMDcyXHUzMDU5XHUzMDY2XHUzMDc1XHUzMDhGXHUzMDRDXHUzMDZBXHUzMDZGXHUzMDdFXHUzMDYwXHUzMDREXHUzMDVGXHUzMDYxXHUzMDZCXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltbzogJ1x1NEVCQVx1NzdFNVx1MzA4Q1x1MzA1QVx1MzA1M1x1MzA1RCBcdTYwMURcdTMwNzJcdTMwNURcdTMwODFcdTMwNTdcdTMwNEInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA1N1x1MzA4Q1x1MzA1QVx1MzA1M1x1MzA1RFx1MzA0QVx1MzA4Mlx1MzA3Mlx1MzA1RFx1MzA4MVx1MzA1N1x1MzA0QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwNTdcdTMwOENcdTMwNUEnLCAnXHUzMDUzXHUzMDVEXHUzMDRBXHUzMDgyXHUzMDcyJywgJ1x1MzA1RFx1MzA4MVx1MzA1N1x1MzA0QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDUzXHUzMDcyJyxcbiAgICBnb3JvOiAnXHU2NzY1XHUzMDQ0XHUzMDAxXHU0RUJBXHU3N0U1XHUzMDhDXHUzMDVBJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1M1x1MzA0NFx1MzAwMFx1MzA3Mlx1MzA2OFx1MzA1N1x1MzA4Q1x1MzA1QScsXG4gICAgYXJ0SW5kZXg6IDQwLFxuICB9LFxuICB7XG4gICAgaWQ6IDQyLFxuICAgIHBvZXQ6ICdcdTZFMDVcdTUzOUZcdTUxNDNcdThGMTQnLFxuICAgIGthbWk6ICdcdTU5NTFcdTMwOEFcdTMwNERcdTMwNkEgXHUzMDRCXHUzMDVGXHUzMDdGXHUzMDZCXHU4ODk2XHUzMDkyIFx1MzA1N1x1MzA3Q1x1MzA4QVx1MzA2NFx1MzA2NCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNjFcdTMwNEVcdTMwOEFcdTMwNERcdTMwNkFcdTMwNEJcdTMwNUZcdTMwN0ZcdTMwNkJcdTMwNURcdTMwNjdcdTMwOTJcdTMwNTdcdTMwN0NcdTMwOEFcdTMwNjRcdTMwNjQnLFxuICAgIHNoaW1vOiAnXHU2NzJCXHUzMDZFXHU2NzdFXHU1QzcxIFx1NkNFMlx1OEQ4QVx1MzA1NVx1MzA1OFx1MzA2OFx1MzA2RicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDU5XHUzMDkxXHUzMDZFXHUzMDdFXHUzMDY0XHUzMDg0XHUzMDdFXHUzMDZBXHUzMDdGXHUzMDUzXHUzMDU1XHUzMDU4XHUzMDY4XHUzMDZGJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1OVx1MzA5MVx1MzA2RVx1MzA3RVx1MzA2NCcsICdcdTMwODRcdTMwN0VcdTMwNkFcdTMwN0ZcdTMwNTMnLCAnXHUzMDU1XHUzMDU4XHUzMDY4XHUzMDZGJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNjFcdTMwNEVcdTMwOEFcdTMwNEQnLFxuICAgIGdvcm86ICdcdTMwNjFcdTMwNEVcdTMwOEFcdTMwNERcdTMwNkFcdTY3MkJcdTMwNkVcdTY3N0VcdTVDNzEnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDYxXHUzMDRFXHUzMDhBXHUzMDREXHUzMDZBXHUzMDAwXHUzMDU5XHUzMDQ4XHUzMDZFXHUzMDdFXHUzMDY0XHUzMDg0XHUzMDdFJyxcbiAgICBhcnRJbmRleDogNDEsXG4gIH0sXG4gIHtcbiAgICBpZDogNDMsXG4gICAgcG9ldDogJ1x1NkEyOVx1NEUyRFx1N0QwRFx1OEEwMFx1NjU2Nlx1NUZFMCcsXG4gICAga2FtaTogJ1x1OTAyMlx1MzA3Mlx1MzA3Rlx1MzA2Nlx1MzA2RSBcdTMwNkVcdTMwNjFcdTMwNkVcdTVGQzNcdTMwNkIgXHUzMDRGXHUzMDg5XHUzMDc2XHUzMDhDXHUzMDcwJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA3Mlx1MzA3Rlx1MzA2Nlx1MzA2RVx1MzA2RVx1MzA2MVx1MzA2RVx1MzA1M1x1MzA1M1x1MzA4RFx1MzA2Qlx1MzA0Rlx1MzA4OVx1MzA3Nlx1MzA4Q1x1MzA3MCcsXG4gICAgc2hpbW86ICdcdTY2MTRcdTMwNkZcdTMwODJcdTMwNkVcdTMwOTIgXHU2MDFEXHUzMDZGXHUzMDU2XHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODBcdTMwNEJcdTMwNTdcdTMwNkZcdTMwODJcdTMwNkVcdTMwOTJcdTMwNEFcdTMwODJcdTMwNkZcdTMwNTZcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDgwXHUzMDRCXHUzMDU3XHUzMDZGXHUzMDgyJywgJ1x1MzA2RVx1MzA5Mlx1MzA0QVx1MzA4Mlx1MzA2RicsICdcdTMwNTZcdTMwOEFcdTMwNTFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA3MicsXG4gICAgZ29ybzogJ1x1NjExQlx1MzAwMVx1NjYxNCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNDRcdTMwMDBcdTMwODBcdTMwNEJcdTMwNTcnLFxuICAgIGFydEluZGV4OiA0MixcbiAgfSxcbiAge1xuICAgIGlkOiA0NCxcbiAgICBwb2V0OiAnXHU0RTJEXHU3RDBEXHU4QTAwXHU2NzFEXHU1RkUwJyxcbiAgICBrYW1pOiAnXHU5MDIyXHUzMDc1XHUzMDUzXHUzMDY4XHUzMDZFIFx1N0Q3Nlx1MzA0OFx1MzA2Nlx1MzA1N1x1MzA2QVx1MzA0Rlx1MzA2RiBcdTMwNkFcdTMwNEJcdTMwNkFcdTMwNEJcdTMwNkInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDRBXHUzMDRBXHUzMDUzXHUzMDY4XHUzMDZFXHUzMDVGXHUzMDQ4XHUzMDY2XHUzMDU3XHUzMDZBXHUzMDRGXHUzMDZGXHUzMDZBXHUzMDRCXHUzMDZBXHUzMDRCXHUzMDZCJyxcbiAgICBzaGltbzogJ1x1NEVCQVx1MzA5Mlx1MzA4Mlx1OEVBQlx1MzA5Mlx1MzA4MiBcdTYwNjhcdTMwN0ZcdTMwNTZcdTMwODlcdTMwN0VcdTMwNTcnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA5Mlx1MzA4Mlx1MzA3Rlx1MzA5Mlx1MzA4Mlx1MzA0Nlx1MzA4OVx1MzA3Rlx1MzA1Nlx1MzA4OVx1MzA3RVx1MzA1NycsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwOTJcdTMwODJcdTMwN0YnLCAnXHUzMDkyXHUzMDgyXHUzMDQ2XHUzMDg5XHUzMDdGJywgJ1x1MzA1Nlx1MzA4OVx1MzA3RVx1MzA1NyddLFxuICAgIGtpbWFyaWppOiAnXHUzMDRBXHUzMDRBXHUzMDUzJyxcbiAgICBnb3JvOiAnXHU0RjFBXHUzMDQ2XHUzMDUzXHUzMDY4XHUzMDAxXHU0RUJBXHUzMDkyJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0Mlx1MzA0Nlx1MzA1M1x1MzA2OFx1MzAwMFx1MzA3Mlx1MzA2OFx1MzA5MicsXG4gICAgYXJ0SW5kZXg6IDQzLFxuICB9LFxuICB7XG4gICAgaWQ6IDQ1LFxuICAgIHBvZXQ6ICdcdThCMTlcdTVGQjNcdTUxNkMnLFxuICAgIGthbWk6ICdcdTMwNDJcdTMwNkZcdTMwOENcdTMwNjhcdTMwODIgXHUzMDQ0XHUzMDc1XHUzMDc5XHUzMDREXHU0RUJBXHUzMDZGIFx1NjAxRFx1MzA3Qlx1MzA0OFx1MzA2NycsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwNkZcdTMwOENcdTMwNjhcdTMwODJcdTMwNDRcdTMwNzVcdTMwNzlcdTMwNERcdTMwNzJcdTMwNjhcdTMwNkZcdTMwNEFcdTMwODJcdTMwN0JcdTMwNDhcdTMwNjcnLFxuICAgIHNoaW1vOiAnXHU4RUFCXHUzMDZFXHUzMDQ0XHUzMDVGXHUzMDY1XHUzMDg5XHUzMDZCIFx1MzA2QVx1MzA4QVx1MzA2Q1x1MzA3OVx1MzA0RFx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDdGXHUzMDZFXHUzMDQ0XHUzMDVGXHUzMDY1XHUzMDg5XHUzMDZCXHUzMDZBXHUzMDhBXHUzMDZDXHUzMDc5XHUzMDREXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA3Rlx1MzA2RVx1MzA0NFx1MzA1Rlx1MzA2NScsICdcdTMwODlcdTMwNkJcdTMwNkFcdTMwOEFcdTMwNkMnLCAnXHUzMDc5XHUzMDREXHUzMDRCXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwNkZcdTMwOEMnLFxuICAgIGdvcm86ICdcdTU0QzBcdTMwOENcdTMwN0ZcdTMwNkUnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDhGXHUzMDhDXHUzMDAwXHUzMDdGXHUzMDZFJyxcbiAgICBhcnRJbmRleDogNDQsXG4gIH0sXG4gIHtcbiAgICBpZDogNDYsXG4gICAgcG9ldDogJ1x1NjZGRVx1NzlCMFx1NTk3RFx1NUZFMCcsXG4gICAga2FtaTogJ1x1NzUzMVx1ODI2Rlx1MzA2RVx1OTU4MFx1MzA5MiBcdTZFMjFcdTMwOEJcdTgyMUZcdTRFQkEgXHUzMDRCXHUzMDYyXHUzMDkyXHU3RDc2XHUzMDQ4JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4Nlx1MzA4OVx1MzA2RVx1MzA2OFx1MzA5Mlx1MzA4Rlx1MzA1Rlx1MzA4Qlx1MzA3NVx1MzA2QVx1MzA3M1x1MzA2OFx1MzA0Qlx1MzA2Mlx1MzA5Mlx1MzA1Rlx1MzA0OCcsXG4gICAgc2hpbW86ICdcdTMwODZcdTMwNEZcdTMwNzhcdTMwODJcdTc3RTVcdTMwODlcdTMwNkMgXHU2MDRCXHUzMDZFXHU5MDUzXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODZcdTMwNEZcdTMwNzhcdTMwODJcdTMwNTdcdTMwODlcdTMwNkNcdTMwNTNcdTMwNzJcdTMwNkVcdTMwN0ZcdTMwNjFcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDg2XHUzMDRGXHUzMDc4XHUzMDgyXHUzMDU3JywgJ1x1MzA4OVx1MzA2Q1x1MzA1M1x1MzA3Mlx1MzA2RScsICdcdTMwN0ZcdTMwNjFcdTMwNEJcdTMwNkEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4Nlx1MzA4OScsXG4gICAgZ29ybzogJ1x1MzA4Nlx1MzA4OVx1MzA4Nlx1MzA0RicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwODZcdTMwODlcdTMwMDBcdTMwODZcdTMwNEYnLFxuICAgIGFydEluZGV4OiA0NSxcbiAgfSxcbiAge1xuICAgIGlkOiA0NyxcbiAgICBwb2V0OiAnXHU2MDc1XHU2MTc2XHU2Q0Q1XHU1RTJCJyxcbiAgICBrYW1pOiAnXHU1MTZCXHU5MUNEXHU4NDRFIFx1MzA1N1x1MzA1Mlx1MzA4Q1x1MzA4Qlx1NUJCRlx1MzA2RSBcdTMwNTVcdTMwNzNcdTMwNTdcdTMwNERcdTMwNkInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg0XHUzMDc4XHUzMDgwXHUzMDUwXHUzMDg5XHUzMDU3XHUzMDUyXHUzMDhDXHUzMDhCXHUzMDg0XHUzMDY5XHUzMDZFXHUzMDU1XHUzMDczXHUzMDU3XHUzMDREXHUzMDZCJyxcbiAgICBzaGltbzogJ1x1NEVCQVx1MzA1M1x1MzA1RFx1ODk4Qlx1MzA0OFx1MzA2RCBcdTc5Q0JcdTMwNkZcdTY3NjVcdTMwNkJcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA1M1x1MzA1RFx1MzA3Rlx1MzA0OFx1MzA2RFx1MzA0Mlx1MzA0RFx1MzA2Rlx1MzA0RFx1MzA2Qlx1MzA1MVx1MzA4QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwNTNcdTMwNURcdTMwN0YnLCAnXHUzMDQ4XHUzMDZEXHUzMDQyXHUzMDREXHUzMDZGJywgJ1x1MzA0RFx1MzA2Qlx1MzA1MVx1MzA4QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg0XHUzMDc4JyxcbiAgICBnb3JvOiAnXHU1MTZCXHU5MUNEXHUzMDY3XHU0RUJBXHUzMDUzXHUzMDVEXHU4OThCXHUzMDQ4XHUzMDZEXHUzMDQ3JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4NFx1MzA0OFx1MzA2N1x1MzAwMFx1MzA3Mlx1MzA2OFx1MzA1M1x1MzA1RFx1MzA3Rlx1MzA0OFx1MzA2RFx1MzA0NycsXG4gICAgYXJ0SW5kZXg6IDQ2LFxuICB9LFxuICB7XG4gICAgaWQ6IDQ4LFxuICAgIHBvZXQ6ICdcdTZFOTBcdTkxQ0RcdTRFNEInLFxuICAgIGthbWk6ICdcdTk4QThcdTMwOTJcdTMwNDRcdTMwNUZcdTMwN0YgXHU1Q0E5XHUzMDQ2XHUzMDY0XHU2Q0UyXHUzMDZFIFx1MzA0QVx1MzA2RVx1MzA4Q1x1MzA2RVx1MzA3RicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNEJcdTMwNUNcdTMwOTJcdTMwNDRcdTMwNUZcdTMwN0ZcdTMwNDRcdTMwNkZcdTMwNDZcdTMwNjRcdTMwNkFcdTMwN0ZcdTMwNkVcdTMwNEFcdTMwNkVcdTMwOENcdTMwNkVcdTMwN0YnLFxuICAgIHNoaW1vOiAnXHUzMDRGXHUzMDYwXHUzMDUxXHUzMDY2XHUzMDgyXHUzMDZFXHUzMDkyIFx1NjAxRFx1MzA3NVx1MzA1M1x1MzA4RFx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDRGXHUzMDYwXHUzMDUxXHUzMDY2XHUzMDgyXHUzMDZFXHUzMDkyXHUzMDRBXHUzMDgyXHUzMDc1XHUzMDUzXHUzMDhEXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Rlx1MzA2MFx1MzA1MVx1MzA2Nlx1MzA4MicsICdcdTMwNkVcdTMwOTJcdTMwNEFcdTMwODJcdTMwNzUnLCAnXHUzMDUzXHUzMDhEXHUzMDRCXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNEJcdTMwNUNcdTMwOTInLFxuICAgIGdvcm86ICdcdTk4QThcdTMwOTJcdTMwNEZcdTMwNjBcdTMwNTEnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDRCXHUzMDVDXHUzMDkyXHUzMDAwXHUzMDRGXHUzMDYwXHUzMDUxJyxcbiAgICBhcnRJbmRleDogNDcsXG4gIH0sXG4gIHtcbiAgICBpZDogNDksXG4gICAgcG9ldDogJ1x1NTkyN1x1NEUyRFx1ODFFM1x1ODBGRFx1NUJBM1x1NjcxRFx1ODFFMycsXG4gICAga2FtaTogJ1x1MzA3Rlx1MzA0Qlx1MzA0RFx1MzA4Mlx1MzA4QSBcdTg4NUJcdTU4RUJcdTMwNkVcdTMwNUZcdTMwNEZcdTcwNkJcdTMwNkUgXHU1OTFDXHUzMDZGXHU3MUMzXHUzMDQ4JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA3Rlx1MzA0Qlx1MzA0RFx1MzA4Mlx1MzA4QVx1MzA5MVx1MzA1OFx1MzA2RVx1MzA1Rlx1MzA0Rlx1MzA3Mlx1MzA2RVx1MzA4OFx1MzA4Qlx1MzA2Rlx1MzA4Mlx1MzA0OCcsXG4gICAgc2hpbW86ICdcdTY2M0NcdTMwNkZcdTZEODhcdTMwNDhcdTMwNjRcdTMwNjQgXHUzMDgyXHUzMDZFXHUzMDkyXHUzMDUzXHUzMDVEXHU2MDFEXHUzMDc4JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzJcdTMwOEJcdTMwNkZcdTMwNERcdTMwNDhcdTMwNjRcdTMwNjRcdTMwODJcdTMwNkVcdTMwOTJcdTMwNTNcdTMwNURcdTMwNEFcdTMwODJcdTMwNzgnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDcyXHUzMDhCXHUzMDZGXHUzMDREXHUzMDQ4JywgJ1x1MzA2NFx1MzA2NFx1MzA4Mlx1MzA2RVx1MzA5MicsICdcdTMwNTNcdTMwNURcdTMwNEFcdTMwODJcdTMwNzgnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA3Rlx1MzA0Qlx1MzA0RCcsXG4gICAgZ29ybzogJ1x1NzhFOFx1MzA0RFx1MzA4Mlx1NjYzQycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwN0ZcdTMwNENcdTMwNERcdTMwODJcdTMwMDBcdTMwNzJcdTMwOEInLFxuICAgIGFydEluZGV4OiA0OCxcbiAgfSxcbiAge1xuICAgIGlkOiA1MCxcbiAgICBwb2V0OiAnXHU4NUU0XHU1MzlGXHU3RkE5XHU1QjVEJyxcbiAgICBrYW1pOiAnXHU1NDFCXHUzMDRDXHUzMDVGXHUzMDgxIFx1NjBEQ1x1MzA1N1x1MzA0Qlx1MzA4OVx1MzA1Nlx1MzA4QVx1MzA1NyBcdTU0N0RcdTMwNTVcdTMwNzgnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDREXHUzMDdGXHUzMDRDXHUzMDVGXHUzMDgxXHUzMDkyXHUzMDU3XHUzMDRCXHUzMDg5XHUzMDU2XHUzMDhBXHUzMDU3XHUzMDQ0XHUzMDZFXHUzMDYxXHUzMDU1XHUzMDc4JyxcbiAgICBzaGltbzogJ1x1OTU3N1x1MzA0Rlx1MzA4Mlx1MzA0Q1x1MzA2QVx1MzA2OCBcdTYwMURcdTMwNzJcdTMwNTFcdTMwOEJcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA2QVx1MzA0Q1x1MzA0Rlx1MzA4Mlx1MzA0Q1x1MzA2QVx1MzA2OFx1MzA0QVx1MzA4Mlx1MzA3Mlx1MzA1MVx1MzA4Qlx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNkFcdTMwNENcdTMwNEZcdTMwODJcdTMwNEMnLCAnXHUzMDZBXHUzMDY4XHUzMDRBXHUzMDgyXHUzMDcyJywgJ1x1MzA1MVx1MzA4Qlx1MzA0Qlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDREXHUzMDdGXHUzMDRDXHUzMDVGXHUzMDgxXHUzMDkyJyxcbiAgICBnb3JvOiAnXHU1NDFCXHUzMDRDXHUzMDVGXHUzMDgxXHUzMDAxXHU1QzNFXHU5NTc3XHUzMDRGJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0RFx1MzA3Rlx1MzA0Q1x1MzA1Rlx1MzA4MVx1MzAwMVx1MzA0QVx1MzAwMFx1MzA2QVx1MzA0Q1x1MzA0RicsXG4gICAgYXJ0SW5kZXg6IDQ5LFxuICB9LFxuICB7XG4gICAgaWQ6IDUxLFxuICAgIHBvZXQ6ICdcdTg1RTRcdTUzOUZcdTVCOUZcdTY1QjlcdTY3MURcdTgxRTMnLFxuICAgIGthbWk6ICdcdTMwNEJcdTMwNEZcdTMwNjhcdTMwNjBcdTMwNkIgXHUzMDQ4XHUzMDg0XHUzMDZGXHUzMDQ0XHUzMDc2XHUzMDREXHUzMDZFIFx1MzA1NVx1MzA1N1x1MzA4Mlx1ODM0OScsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNEJcdTMwNEZcdTMwNjhcdTMwNjBcdTMwNkJcdTMwNDhcdTMwODRcdTMwNkZcdTMwNDRcdTMwNzZcdTMwNERcdTMwNkVcdTMwNTVcdTMwNTdcdTMwODJcdTMwNTBcdTMwNTUnLFxuICAgIHNoaW1vOiAnXHUzMDU1XHUzMDU3XHUzMDgyXHU3N0U1XHUzMDg5XHUzMDU4XHUzMDZBIFx1NzFDM1x1MzA4Nlx1MzA4Qlx1NjAxRFx1MzA3Mlx1MzA5MicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDU1XHUzMDU3XHUzMDgyXHUzMDU3XHUzMDg5XHUzMDU4XHUzMDZBXHUzMDgyXHUzMDg2XHUzMDhCXHUzMDRBXHUzMDgyXHUzMDcyXHUzMDkyJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1NVx1MzA1N1x1MzA4Mlx1MzA1N1x1MzA4OScsICdcdTMwNThcdTMwNkFcdTMwODJcdTMwODZcdTMwOEInLCAnXHUzMDRBXHUzMDgyXHUzMDcyXHUzMDkyJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNEJcdTMwNEYnLFxuICAgIGdvcm86ICdcdTY2RjhcdTMwNEZcdTMwNTUnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDRCXHUzMDRGXHUzMDAwXHUzMDU1JyxcbiAgICBhcnRJbmRleDogNTAsXG4gIH0sXG4gIHtcbiAgICBpZDogNTIsXG4gICAgcG9ldDogJ1x1ODVFNFx1NTM5Rlx1OTA1M1x1NEZFMVx1NjcxRFx1ODFFMycsXG4gICAga2FtaTogJ1x1NjYwRVx1MzA1MVx1MzA2Q1x1MzA4Q1x1MzA3MCBcdTY2QUVcdTMwOEJcdTMwOEJcdTMwODJcdTMwNkVcdTMwNjhcdTMwNkYgXHU3N0U1XHUzMDhBXHUzMDZBXHUzMDRDXHUzMDg5JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA1MVx1MzA2Q1x1MzA4Q1x1MzA3MFx1MzA0Rlx1MzA4Qlx1MzA4Qlx1MzA4Mlx1MzA2RVx1MzA2OFx1MzA2Rlx1MzA1N1x1MzA4QVx1MzA2QVx1MzA0Q1x1MzA4OScsXG4gICAgc2hpbW86ICdcdTMwNkFcdTMwN0JcdTYwNjhcdTMwODFcdTMwNTdcdTMwNEQgXHU2NzFEXHUzMDdDXHUzMDg5XHUzMDUxXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNkFcdTMwN0JcdTMwNDZcdTMwODlcdTMwODFcdTMwNTdcdTMwNERcdTMwNDJcdTMwNTVcdTMwN0NcdTMwODlcdTMwNTFcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDZBXHUzMDdCXHUzMDQ2XHUzMDg5XHUzMDgxJywgJ1x1MzA1N1x1MzA0RFx1MzA0Mlx1MzA1NVx1MzA3QycsICdcdTMwODlcdTMwNTFcdTMwNEJcdTMwNkEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA1MScsXG4gICAgZ29ybzogJ1x1OTU4Qlx1MzA1MVx1MzA2QVx1MzAwMVx1MzA3Qlx1MzA0OVx1MzA4OScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNTFcdTMwNkFcdTMwMDBcdTMwN0JcdTMwNDlcdTMwODknLFxuICAgIGFydEluZGV4OiA1MSxcbiAgfSxcbiAge1xuICAgIGlkOiA1MyxcbiAgICBwb2V0OiAnXHU1M0YzXHU1OTI3XHU1QzA2XHU5MDUzXHU3REIxXHU2QkNEJyxcbiAgICBrYW1pOiAnXHU1NjA2XHUzMDREXHUzMDY0XHUzMDY0IFx1MzA3Mlx1MzA2OFx1MzA4QVx1NUJERFx1MzA4Qlx1NTkxQ1x1MzA2RSBcdTY2MEVcdTMwNEZcdTMwOEJcdTk1OTNcdTMwNkYnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDZBXHUzMDUyXHUzMDREXHUzMDY0XHUzMDY0XHUzMDcyXHUzMDY4XHUzMDhBXHUzMDZDXHUzMDhCXHUzMDg4XHUzMDZFXHUzMDQyXHUzMDRGXHUzMDhCXHUzMDdFXHUzMDZGJyxcbiAgICBzaGltbzogJ1x1MzA0NFx1MzA0Qlx1MzA2Qlx1NEU0NVx1MzA1N1x1MzA0RCBcdTMwODJcdTMwNkVcdTMwNjhcdTMwNEJcdTMwNkZcdTc3RTVcdTMwOEInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0NFx1MzA0Qlx1MzA2Qlx1MzA3Mlx1MzA1NVx1MzA1N1x1MzA0RFx1MzA4Mlx1MzA2RVx1MzA2OFx1MzA0Qlx1MzA2Rlx1MzA1N1x1MzA4QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNDRcdTMwNEJcdTMwNkJcdTMwNzJcdTMwNTUnLCAnXHUzMDU3XHUzMDREXHUzMDgyXHUzMDZFXHUzMDY4JywgJ1x1MzA0Qlx1MzA2Rlx1MzA1N1x1MzA4QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDZBXHUzMDUyXHUzMDREJyxcbiAgICBnb3JvOiAnXHU1NjA2XHUzMDREXHUzMEE0XHUzMEFCJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA2QVx1MzA1Mlx1MzA0RFx1MzAwMFx1MzBBNFx1MzBBQicsXG4gICAgYXJ0SW5kZXg6IDUyLFxuICB9LFxuICB7XG4gICAgaWQ6IDU0LFxuICAgIHBvZXQ6ICdcdTUxMDBcdTU0MENcdTRFMDlcdTUzRjhcdTZCQ0QnLFxuICAgIGthbWk6ICdcdTVGRDhcdTMwOENcdTMwNThcdTMwNkUgXHU4ODRDXHUzMDRGXHU2NzJCXHUzMDdFXHUzMDY3XHUzMDZGIFx1MzA0Qlx1MzA1Rlx1MzA1MVx1MzA4Q1x1MzA3MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwOEZcdTMwNTlcdTMwOENcdTMwNThcdTMwNkVcdTMwODZcdTMwNEZcdTMwNTlcdTMwOTFcdTMwN0VcdTMwNjdcdTMwNkZcdTMwNEJcdTMwNUZcdTMwNTFcdTMwOENcdTMwNzAnLFxuICAgIHNoaW1vOiAnXHUzMDUxXHUzMDc1XHUzMDkyXHU5NjUwXHUzMDhBXHUzMDZFIFx1NTQ3RFx1MzA2OFx1MzA4Mlx1MzA0Q1x1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDUxXHUzMDc1XHUzMDkyXHUzMDRCXHUzMDRFXHUzMDhBXHUzMDZFXHUzMDQ0XHUzMDZFXHUzMDYxXHUzMDY4XHUzMDgyXHUzMDRDXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1MVx1MzA3NVx1MzA5Mlx1MzA0Qlx1MzA0RScsICdcdTMwOEFcdTMwNkVcdTMwNDRcdTMwNkVcdTMwNjEnLCAnXHUzMDY4XHUzMDgyXHUzMDRDXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwOEZcdTMwNTlcdTMwOEMnLFxuICAgIGdvcm86ICdcdTVGRDhcdTMwOENcdTMwNThcdTRFQ0FcdTY1RTVcdTMwOTInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDhGXHUzMDU5XHUzMDhDXHUzMDU4XHUzMDAwXHUzMDREXHUzMDg3XHUzMDQ2XHUzMDkyJyxcbiAgICBhcnRJbmRleDogNTMsXG4gIH0sXG4gIHtcbiAgICBpZDogNTUsXG4gICAgcG9ldDogJ1x1NTkyN1x1N0QwRFx1OEEwMFx1NTE2Q1x1NEVGQicsXG4gICAga2FtaTogJ1x1NkVERFx1MzA2RVx1OTdGM1x1MzA2RiBcdTdENzZcdTMwNDhcdTMwNjZcdTRFNDVcdTMwNTdcdTMwNEYgXHUzMDZBXHUzMDhBXHUzMDZDXHUzMDhDXHUzMDY5JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1Rlx1MzA0RFx1MzA2RVx1MzA0QVx1MzA2OFx1MzA2Rlx1MzA1Rlx1MzA0OFx1MzA2Nlx1MzA3Mlx1MzA1NVx1MzA1N1x1MzA0Rlx1MzA2QVx1MzA4QVx1MzA2Q1x1MzA4Q1x1MzA2OScsXG4gICAgc2hpbW86ICdcdTU0MERcdTMwNTNcdTMwNURcdTZENDFcdTMwOENcdTMwNjYgXHUzMDZBXHUzMDdCXHU4MDVFXHUzMDUzXHUzMDQ4XHUzMDUxXHUzMDhDJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNkFcdTMwNTNcdTMwNURcdTMwNkFcdTMwNENcdTMwOENcdTMwNjZcdTMwNkFcdTMwN0JcdTMwNERcdTMwNTNcdTMwNDhcdTMwNTFcdTMwOEMnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDZBXHUzMDUzXHUzMDVEXHUzMDZBXHUzMDRDJywgJ1x1MzA4Q1x1MzA2Nlx1MzA2QVx1MzA3Qlx1MzA0RCcsICdcdTMwNTNcdTMwNDhcdTMwNTFcdTMwOEMnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1Rlx1MzA0RCcsXG4gICAgZ29ybzogJ1x1NkVERFx1MzA2RVx1NTQwRFx1MzA1M1x1MzA1RCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNUZcdTMwNERcdTMwNkVcdTMwMDBcdTMwNkFcdTMwNTNcdTMwNUQnLFxuICAgIGFydEluZGV4OiA1NCxcbiAgfSxcbiAge1xuICAgIGlkOiA1NixcbiAgICBwb2V0OiAnXHU1NDhDXHU2Q0M5XHU1RjBGXHU5MEU4JyxcbiAgICBrYW1pOiAnXHUzMDQyXHUzMDg5XHUzMDU2XHUzMDg5XHUzMDgwIFx1MzA1M1x1MzA2RVx1NEUxNlx1MzA2RVx1MzA3Qlx1MzA0Qlx1MzA2RSBcdTYwMURcdTMwNzJcdTUxRkFcdTMwNkInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDQyXHUzMDg5XHUzMDU2XHUzMDg5XHUzMDgwXHUzMDUzXHUzMDZFXHUzMDg4XHUzMDZFXHUzMDdCXHUzMDRCXHUzMDZFXHUzMDRBXHUzMDgyXHUzMDcyXHUzMDY3XHUzMDZCJyxcbiAgICBzaGltbzogJ1x1MzA0NFx1MzA3RVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RSBcdTkwMjJcdTMwNzVcdTMwNTNcdTMwNjhcdTMwODJcdTMwNENcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0NFx1MzA3RVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RVx1MzA0Mlx1MzA3NVx1MzA1M1x1MzA2OFx1MzA4Mlx1MzA0Q1x1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNDRcdTMwN0VcdTMwNzJcdTMwNjhcdTMwNUYnLCAnXHUzMDczXHUzMDZFXHUzMDQyXHUzMDc1XHUzMDUzJywgJ1x1MzA2OFx1MzA4Mlx1MzA0Q1x1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDQyXHUzMDg5XHUzMDU2JyxcbiAgICBnb3JvOiAnXHUzMDQyXHUzMDg5XHUzMDU2XHUzMDg5XHUzMDkzXHU0RUNBXHU0RTAwXHU1RUE2XHUzMDZFXHU0RjFBXHUzMDQ2JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0Mlx1MzA4OVx1MzA1Nlx1MzA4OVx1MzA5M1x1MzAwMFx1MzA0NFx1MzA3RVx1MzA3Mlx1MzA2OFx1MzA1Rlx1MzA3M1x1MzA2RVx1MzA0Mlx1MzA0NicsXG4gICAgYXJ0SW5kZXg6IDU1LFxuICB9LFxuICB7XG4gICAgaWQ6IDU3LFxuICAgIHBvZXQ6ICdcdTdEMkJcdTVGMEZcdTkwRTgnLFxuICAgIGthbWk6ICdcdTMwODFcdTMwNTBcdTMwOEFcdTkwMjJcdTMwNzJcdTMwNjYgXHU4OThCXHUzMDU3XHUzMDg0XHUzMDVEXHUzMDhDXHUzMDY4XHUzMDgyIFx1MzA4Rlx1MzA0Qlx1MzA2Q1x1OTU5M1x1MzA2QicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwODFcdTMwNTBcdTMwOEFcdTMwNDJcdTMwNzJcdTMwNjZcdTMwN0ZcdTMwNTdcdTMwODRcdTMwNURcdTMwOENcdTMwNjhcdTMwODJcdTMwOEZcdTMwNEJcdTMwNkNcdTMwN0VcdTMwNkInLFxuICAgIHNoaW1vOiAnXHU5NkYyXHUzMDRDXHUzMDRGXHUzMDhDXHUzMDZCXHUzMDU3IFx1NTkxQ1x1NTM0QVx1MzA2RVx1NjcwOFx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDRGXHUzMDgyXHUzMDRDXHUzMDRGXHUzMDhDXHUzMDZCXHUzMDU3XHUzMDg4XHUzMDZGXHUzMDZFXHUzMDY0XHUzMDREXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Rlx1MzA4Mlx1MzA0Q1x1MzA0Rlx1MzA4QycsICdcdTMwNkJcdTMwNTdcdTMwODhcdTMwNkZcdTMwNkUnLCAnXHUzMDY0XHUzMDREXHUzMDRCXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwODEnLFxuICAgIGdvcm86ICdcdTMwRTFcdTMwQjBcdTMwMDFcdTk2RjJcdTk2QTBcdTMwOEMnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMEUxXHUzMEIwXHUzMDAwXHUzMDRGXHUzMDgyXHUzMDRDXHUzMDRGXHUzMDhDJyxcbiAgICBhcnRJbmRleDogNTYsXG4gIH0sXG4gIHtcbiAgICBpZDogNTgsXG4gICAgcG9ldDogJ1x1NTkyN1x1NUYxMFx1NEUwOVx1NEY0RCcsXG4gICAga2FtaTogJ1x1NjcwOVx1OTlBQ1x1NUM3MSBcdTczMkFcdTU0MERcdTMwNkVcdTdCMzlcdTUzOUYgXHU5OEE4XHU1NDM5XHUzMDUxXHUzMDcwJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA4QVx1MzA3RVx1MzA4NFx1MzA3RVx1MzA5MFx1MzA2QVx1MzA2RVx1MzA1NVx1MzA1NVx1MzA2Rlx1MzA4OVx1MzA0Qlx1MzA1Q1x1MzA3NVx1MzA1MVx1MzA3MCcsXG4gICAgc2hpbW86ICdcdTMwNDRcdTMwNjdcdTMwNURcdTMwODhcdTRFQkFcdTMwOTIgXHU1RkQ4XHUzMDhDXHUzMDg0XHUzMDZGXHUzMDU5XHUzMDhCJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNDRcdTMwNjdcdTMwNURcdTMwODhcdTMwNzJcdTMwNjhcdTMwOTJcdTMwOEZcdTMwNTlcdTMwOENcdTMwODRcdTMwNkZcdTMwNTlcdTMwOEInLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDQ0XHUzMDY3XHUzMDVEXHUzMDg4XHUzMDcyJywgJ1x1MzA2OFx1MzA5Mlx1MzA4Rlx1MzA1OVx1MzA4QycsICdcdTMwODRcdTMwNkZcdTMwNTlcdTMwOEInXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA4QVx1MzA3RScsXG4gICAgZ29ybzogJ1x1NjcwOVx1OTlBQ1x1MzAwMVx1MzA0NFx1MzBGQ1x1MzA2NycsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwOEFcdTMwN0VcdTMwMDBcdTMwNDRcdTMwRkNcdTMwNjcnLFxuICAgIGFydEluZGV4OiA1NyxcbiAgfSxcbiAge1xuICAgIGlkOiA1OSxcbiAgICBwb2V0OiAnXHU4RDY0XHU2N0QzXHU4ODVCXHU5NTgwJyxcbiAgICBrYW1pOiAnXHUzMDg0XHUzMDU5XHUzMDg5XHUzMDZGXHUzMDY3IFx1NUJERFx1MzA2QVx1MzA3RVx1MzA1N1x1MzA4Mlx1MzA2RVx1MzA5MiBcdTMwNTVcdTU5MUNcdTMwNzVcdTMwNTFcdTMwNjYnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg0XHUzMDU5XHUzMDg5XHUzMDZGXHUzMDY3XHUzMDZEXHUzMDZBXHUzMDdFXHUzMDU3XHUzMDgyXHUzMDZFXHUzMDkyXHUzMDU1XHUzMDg4XHUzMDc1XHUzMDUxXHUzMDY2JyxcbiAgICBzaGltbzogJ1x1MzA0Qlx1MzA1Rlx1MzA3Nlx1MzA0Rlx1MzA3RVx1MzA2N1x1MzA2RSBcdTY3MDhcdTMwOTJcdTg5OEJcdTMwNTdcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0Qlx1MzA1Rlx1MzA3Nlx1MzA0Rlx1MzA3RVx1MzA2N1x1MzA2RVx1MzA2NFx1MzA0RFx1MzA5Mlx1MzA3Rlx1MzA1N1x1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNEJcdTMwNUZcdTMwNzZcdTMwNEZcdTMwN0UnLCAnXHUzMDY3XHUzMDZFXHUzMDY0XHUzMDREXHUzMDkyJywgJ1x1MzA3Rlx1MzA1N1x1MzA0Qlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg0XHUzMDU5JyxcbiAgICBnb3JvOiAnXHU1Qjg5XHUzMDRCXHUzMDYzXHUzMDVGJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4NFx1MzA1OVx1MzAwMFx1MzA0Qlx1MzA2M1x1MzA1RicsXG4gICAgYXJ0SW5kZXg6IDU4LFxuICB9LFxuICB7XG4gICAgaWQ6IDYwLFxuICAgIHBvZXQ6ICdcdTVDMEZcdTVGMEZcdTkwRThcdTUxODVcdTRGOEQnLFxuICAgIGthbWk6ICdcdTU5MjdcdTZDNUZcdTVDNzEgXHUzMDQ0XHUzMDRGXHU5MUNFXHUzMDZFXHU5MDUzXHUzMDZFIFx1OTA2MFx1MzA1MVx1MzA4Q1x1MzA3MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNEFcdTMwNEFcdTMwNDhcdTMwODRcdTMwN0VcdTMwNDRcdTMwNEZcdTMwNkVcdTMwNkVcdTMwN0ZcdTMwNjFcdTMwNkVcdTMwNjhcdTMwN0JcdTMwNTFcdTMwOENcdTMwNzAnLFxuICAgIHNoaW1vOiAnXHUzMDdFXHUzMDYwXHUzMDc1XHUzMDdGXHUzMDgyXHUzMDdGXHUzMDVBIFx1NTkyOVx1MzA2RVx1NkE0Qlx1N0FDQicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDdFXHUzMDYwXHUzMDc1XHUzMDdGXHUzMDgyXHUzMDdGXHUzMDVBXHUzMDQyXHUzMDdFXHUzMDZFXHUzMDZGXHUzMDU3XHUzMDYwXHUzMDY2JyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA3RVx1MzA2MFx1MzA3NVx1MzA3Rlx1MzA4MicsICdcdTMwN0ZcdTMwNUFcdTMwNDJcdTMwN0VcdTMwNkUnLCAnXHUzMDZGXHUzMDU3XHUzMDYwXHUzMDY2J10sXG4gICAga2ltYXJpamk6ICdcdTMwNEFcdTMwNEFcdTMwNDgnLFxuICAgIGdvcm86ICdcdTU5MjdcdTZDNUZcdTMwMDFcdTMwN0VcdTMwNjBcdUZGMUYnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDRBXHUzMDRBXHUzMDQ4XHUzMDAwXHUzMDdFXHUzMDYwXHVGRjFGJyxcbiAgICBhcnRJbmRleDogNTksXG4gIH0sXG4gIHtcbiAgICBpZDogNjEsXG4gICAgcG9ldDogJ1x1NEYwQVx1NTJFMlx1NTkyN1x1OEYxNCcsXG4gICAga2FtaTogJ1x1MzA0NFx1MzA2Qlx1MzA1N1x1MzA3OFx1MzA2RSBcdTU5NDhcdTgyNkZcdTMwNkVcdTkwRkRcdTMwNkUgXHU1MTZCXHU5MUNEXHU2ODVDJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0NFx1MzA2Qlx1MzA1N1x1MzA3OFx1MzA2RVx1MzA2QVx1MzA4OVx1MzA2RVx1MzA3Rlx1MzA4NFx1MzA1M1x1MzA2RVx1MzA4NFx1MzA3OFx1MzA1Nlx1MzA0Rlx1MzA4OScsXG4gICAgc2hpbW86ICdcdTMwNTFcdTMwNzVcdTRFNURcdTkxQ0RcdTMwNkIgXHUzMDZCXHUzMDdCXHUzMDcyXHUzMDZDXHUzMDhCXHUzMDRCXHUzMDZBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTFcdTMwNzVcdTMwNTNcdTMwNTNcdTMwNkVcdTMwNzhcdTMwNkJcdTMwNkJcdTMwN0JcdTMwNzJcdTMwNkNcdTMwOEJcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDUxXHUzMDc1XHUzMDUzXHUzMDUzXHUzMDZFJywgJ1x1MzA3OFx1MzA2Qlx1MzA2Qlx1MzA3Qlx1MzA3MicsICdcdTMwNkNcdTMwOEJcdTMwNEJcdTMwNkEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0NFx1MzA2QicsXG4gICAgZ29ybzogJ1x1NTNFNFx1MzA2RVx1NEVBQ1x1NUI1MCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDRcdTMwNkJcdTMwNTdcdTMwNDhcdTMwNkVcdTMwMDBcdTMwNERcdTMwODdcdTMwNDZcdTMwNTMnLFxuICAgIGFydEluZGV4OiA2MCxcbiAgfSxcbiAge1xuICAgIGlkOiA2MixcbiAgICBwb2V0OiAnXHU2RTA1XHU1QzExXHU3RDBEXHU4QTAwJyxcbiAgICBrYW1pOiAnXHU1OTFDXHUzMDkyXHUzMDUzXHUzMDgxXHUzMDY2IFx1OUNFNVx1MzA2RVx1MzA1RFx1MzA4OVx1OTdGM1x1MzA2RiBcdTMwNkZcdTMwNEJcdTMwOEJcdTMwNjhcdTMwODInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg4XHUzMDkyXHUzMDUzXHUzMDgxXHUzMDY2XHUzMDY4XHUzMDhBXHUzMDZFXHUzMDVEXHUzMDg5XHUzMDZEXHUzMDZGXHUzMDZGXHUzMDRCXHUzMDhCXHUzMDY4XHUzMDgyJyxcbiAgICBzaGltbzogJ1x1MzA4OFx1MzA2Qlx1OTAyMlx1NTc0Mlx1MzA2RSBcdTk1QTJcdTMwNkZcdTMwODZcdTMwOEJcdTMwNTVcdTMwNTgnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4OFx1MzA2Qlx1MzA0Mlx1MzA3NVx1MzA1NVx1MzA0Qlx1MzA2RVx1MzA1Qlx1MzA0RFx1MzA2Rlx1MzA4Nlx1MzA4Qlx1MzA1NVx1MzA1OCcsXG4gICAgc2hpbW9MaW5lczogWydcdTMwODhcdTMwNkJcdTMwNDJcdTMwNzVcdTMwNTUnLCAnXHUzMDRCXHUzMDZFXHUzMDVCXHUzMDREXHUzMDZGJywgJ1x1MzA4Nlx1MzA4Qlx1MzA1NVx1MzA1OCddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg4XHUzMDkyJyxcbiAgICBnb3JvOiAnXHUzMDg4XHUzMDkyXHUzMDg4XHUzMDZCJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4OFx1MzA5Mlx1MzAwMFx1MzA4OFx1MzA2QicsXG4gICAgYXJ0SW5kZXg6IDYxLFxuICB9LFxuICB7XG4gICAgaWQ6IDYzLFxuICAgIHBvZXQ6ICdcdTVERTZcdTRFQUNcdTU5MjdcdTU5MkJcdTkwNTNcdTk2QzUnLFxuICAgIGthbWk6ICdcdTRFQ0FcdTMwNkZcdTMwNUZcdTMwNjAgXHU2MDFEXHUzMDcyXHU3RDc2XHUzMDQ4XHUzMDZBXHUzMDgwIFx1MzA2OFx1MzA3MFx1MzA0Qlx1MzA4QVx1MzA5MicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDRcdTMwN0VcdTMwNkZcdTMwNUZcdTMwNjBcdTMwNEFcdTMwODJcdTMwNzJcdTMwNUZcdTMwNDhcdTMwNkFcdTMwODBcdTMwNjhcdTMwNzBcdTMwNEJcdTMwOEFcdTMwOTInLFxuICAgIHNoaW1vOiAnXHU0RUJBXHUzMDY1XHUzMDY2XHUzMDZBXHUzMDg5XHUzMDY3IFx1MzA0NFx1MzA3NVx1MzA4OFx1MzA1N1x1MzA4Mlx1MzA0Q1x1MzA2QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDcyXHUzMDY4XHUzMDY1XHUzMDY2XHUzMDZBXHUzMDg5XHUzMDY3XHUzMDQ0XHUzMDc1XHUzMDg4XHUzMDU3XHUzMDgyXHUzMDRDXHUzMDZBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA3Mlx1MzA2OFx1MzA2NVx1MzA2Nlx1MzA2QScsICdcdTMwODlcdTMwNjdcdTMwNDRcdTMwNzVcdTMwODgnLCAnXHUzMDU3XHUzMDgyXHUzMDRDXHUzMDZBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDRcdTMwN0VcdTMwNkYnLFxuICAgIGdvcm86ICdcdTRFQ0FcdTMwNkZcdTRFMDBcdTMwNjQnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQ0XHUzMDdFXHUzMDZGXHUzMDAwXHUzMDcyXHUzMDY4XHUzMDY0JyxcbiAgICBhcnRJbmRleDogNjIsXG4gIH0sXG4gIHtcbiAgICBpZDogNjQsXG4gICAgcG9ldDogJ1x1NkEyOVx1NEUyRFx1N0QwRFx1OEEwMFx1NUI5QVx1OTgzQycsXG4gICAga2FtaTogJ1x1NjcxRFx1MzA3Q1x1MzA4OVx1MzA1MSBcdTVCODdcdTZDQkJcdTMwNkVcdTVERERcdTk3MjcgXHUzMDVGXHUzMDQ4XHUzMDYwXHUzMDQ4XHUzMDZCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA1NVx1MzA3Q1x1MzA4OVx1MzA1MVx1MzA0Nlx1MzA2Mlx1MzA2RVx1MzA0Qlx1MzA2Rlx1MzA0RVx1MzA4QVx1MzA1Rlx1MzA0OFx1MzA2MFx1MzA0OFx1MzA2QicsXG4gICAgc2hpbW86ICdcdTMwNDJcdTMwODlcdTMwNkZcdTMwOENcdTMwOEZcdTMwNUZcdTMwOEIgXHU3MDJDXHUzMDA1XHUzMDZFXHU3REIyXHU0RUUzXHU2NzI4JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNDJcdTMwODlcdTMwNkZcdTMwOENcdTMwOEZcdTMwNUZcdTMwOEJcdTMwNUJcdTMwNUNcdTMwNkVcdTMwNDJcdTMwNThcdTMwOERcdTMwNEUnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDQyXHUzMDg5XHUzMDZGXHUzMDhDXHUzMDhGJywgJ1x1MzA1Rlx1MzA4Qlx1MzA1Qlx1MzA1Q1x1MzA2RScsICdcdTMwNDJcdTMwNThcdTMwOERcdTMwNEUnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA1NVx1MzA3Q1x1MzA4OVx1MzA1MVx1MzA0NicsXG4gICAgZ29ybzogJ1x1NjcxRFx1MzA3Q1x1MzA4OVx1MzA1MVx1NUI4N1x1NkNCQlx1MzAwMVx1NzNGRVx1MzA4Q1x1MzA4QicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNTVcdTMwN0NcdTMwODlcdTMwNTFcdTMwNDZcdTMwNThcdTMwMDBcdTMwNDJcdTMwODlcdTMwOEZcdTMwOENcdTMwOEInLFxuICAgIGFydEluZGV4OiA2MyxcbiAgfSxcbiAge1xuICAgIGlkOiA2NSxcbiAgICBwb2V0OiAnXHU3NkY4XHU2QTIxJyxcbiAgICBrYW1pOiAnXHU2MDY4XHUzMDdGXHUzMDhGXHUzMDczIFx1MzA3Qlx1MzA1NVx1MzA2Q1x1ODg5Nlx1MzA2MFx1MzA2QiBcdTMwNDJcdTMwOEJcdTMwODJcdTMwNkVcdTMwOTInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDQ2XHUzMDg5XHUzMDdGXHUzMDhGXHUzMDczXHUzMDdCXHUzMDU1XHUzMDZDXHUzMDVEXHUzMDY3XHUzMDYwXHUzMDZCXHUzMDQyXHUzMDhCXHUzMDgyXHUzMDZFXHUzMDkyJyxcbiAgICBzaGltbzogJ1x1NjA0Qlx1MzA2Qlx1NjczRFx1MzA2MVx1MzA2QVx1MzA4MCBcdTU0MERcdTMwNTNcdTMwNURcdTYwRENcdTMwNTdcdTMwNTFcdTMwOEMnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA1M1x1MzA3Mlx1MzA2Qlx1MzA0Rlx1MzA2MVx1MzA2QVx1MzA4MFx1MzA2QVx1MzA1M1x1MzA1RFx1MzA5Mlx1MzA1N1x1MzA1MVx1MzA4QycsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNTNcdTMwNzJcdTMwNkJcdTMwNEZcdTMwNjEnLCAnXHUzMDZBXHUzMDgwXHUzMDZBXHUzMDUzXHUzMDVEJywgJ1x1MzA5Mlx1MzA1N1x1MzA1MVx1MzA4QyddLFxuICAgIGtpbWFyaWppOiAnXHUzMDQ2XHUzMDg5JyxcbiAgICBnb3JvOiAnXHU4OENGXHUzMDZFXHU5QkM5XHUzMDZCJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0Nlx1MzA4OVx1MzA2RVx1MzAwMFx1MzA1M1x1MzA0NFx1MzA2QicsXG4gICAgYXJ0SW5kZXg6IDY0LFxuICB9LFxuICB7XG4gICAgaWQ6IDY2LFxuICAgIHBvZXQ6ICdcdTUyNERcdTU5MjdcdTUwRTdcdTZCNjNcdTg4NENcdTVDMEEnLFxuICAgIGthbWk6ICdcdTMwODJcdTMwOERcdTMwNjhcdTMwODJcdTMwNkIgXHUzMDQyXHUzMDZGXHUzMDhDXHUzMDY4XHU2MDFEXHUzMDc4IFx1NUM3MVx1Njg1QycsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwODJcdTMwOERcdTMwNjhcdTMwODJcdTMwNkJcdTMwNDJcdTMwNkZcdTMwOENcdTMwNjhcdTMwNEFcdTMwODJcdTMwNzhcdTMwODRcdTMwN0VcdTMwNTZcdTMwNEZcdTMwODknLFxuICAgIHNoaW1vOiAnXHU4MkIxXHUzMDg4XHUzMDhBXHUzMDdCXHUzMDRCXHUzMDZCIFx1NzdFNVx1MzA4Qlx1NEVCQVx1MzA4Mlx1MzA2QVx1MzA1NycsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDZGXHUzMDZBXHUzMDg4XHUzMDhBXHUzMDdCXHUzMDRCXHUzMDZCXHUzMDU3XHUzMDhCXHUzMDcyXHUzMDY4XHUzMDgyXHUzMDZBXHUzMDU3JyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA2Rlx1MzA2QVx1MzA4OFx1MzA4QVx1MzA3QicsICdcdTMwNEJcdTMwNkJcdTMwNTdcdTMwOEJcdTMwNzInLCAnXHUzMDY4XHUzMDgyXHUzMDZBXHUzMDU3J10sXG4gICAga2ltYXJpamk6ICdcdTMwODJcdTMwOEQnLFxuICAgIGdvcm86ICdcdTMwODJcdTMwOERcdTMwNjhcdTMwODJcdTMwNkJcdTgyQjFcdTMwODgnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDgyXHUzMDhEXHUzMDY4XHUzMDgyXHUzMDZCXHUzMDAwXHUzMDZGXHUzMDZBXHUzMDg4JyxcbiAgICBhcnRJbmRleDogNjUsXG4gIH0sXG4gIHtcbiAgICBpZDogNjcsXG4gICAgcG9ldDogJ1x1NTQ2OFx1OTYzMlx1NTE4NVx1NEY4RCcsXG4gICAga2FtaTogJ1x1NjYyNVx1MzA2RVx1NTkxQ1x1MzA2RSBcdTU5MjJcdTMwNzBcdTMwNEJcdTMwOEFcdTMwNkFcdTMwOEIgXHU2MjRCXHU2Nzk1XHUzMDZCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2Rlx1MzA4Qlx1MzA2RVx1MzA4OFx1MzA2RVx1MzA4Nlx1MzA4MVx1MzA3MFx1MzA0Qlx1MzA4QVx1MzA2QVx1MzA4Qlx1MzA1Rlx1MzA3RVx1MzA0Rlx1MzA4OVx1MzA2QicsXG4gICAgc2hpbW86ICdcdTMwNEJcdTMwNzJcdTMwNkFcdTMwNEZcdTdBQ0JcdTMwNUZcdTMwODAgXHU1NDBEXHUzMDUzXHUzMDVEXHU2MERDXHUzMDU3XHUzMDUxXHUzMDhDJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNEJcdTMwNzJcdTMwNkFcdTMwNEZcdTMwNUZcdTMwNUZcdTMwODBcdTMwNkFcdTMwNTNcdTMwNURcdTMwOTJcdTMwNTdcdTMwNTFcdTMwOEMnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDRCXHUzMDcyXHUzMDZBXHUzMDRGXHUzMDVGJywgJ1x1MzA1Rlx1MzA4MFx1MzA2QVx1MzA1M1x1MzA1RCcsICdcdTMwOTJcdTMwNTdcdTMwNTFcdTMwOEMnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2Rlx1MzA4Qlx1MzA2RScsXG4gICAgZ29ybzogJ1x1NjYyNVx1MzA2RVx1OEM5RCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkZcdTMwOEJcdTMwNkVcdTMwMDBcdTMwNEJcdTMwNDQnLFxuICAgIGFydEluZGV4OiA2NixcbiAgfSxcbiAge1xuICAgIGlkOiA2OCxcbiAgICBwb2V0OiAnXHU0RTA5XHU2NzYxXHU5NjYyJyxcbiAgICBrYW1pOiAnXHU1RkMzXHUzMDZCXHUzMDgyIFx1MzA0Mlx1MzA4OVx1MzA2N1x1MzA0Nlx1MzA0RFx1NEUxNlx1MzA2QiBcdTMwNkFcdTMwNENcdTMwODlcdTMwNzhcdTMwNzAnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDZCXHUzMDgyXHUzMDQyXHUzMDg5XHUzMDY3XHUzMDQ2XHUzMDREXHUzMDg4XHUzMDZCXHUzMDZBXHUzMDRDXHUzMDg5XHUzMDc4XHUzMDcwJyxcbiAgICBzaGltbzogJ1x1NjA0Qlx1MzA1N1x1MzA0Qlx1MzA4Qlx1MzA3OVx1MzA0RCBcdTU5MUNcdTUzNEFcdTMwNkVcdTY3MDhcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA1M1x1MzA3Mlx1MzA1N1x1MzA0Qlx1MzA4Qlx1MzA3OVx1MzA0RFx1MzA4OFx1MzA2Rlx1MzA2RVx1MzA2NFx1MzA0RFx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNTNcdTMwNzJcdTMwNTdcdTMwNEJcdTMwOEInLCAnXHUzMDc5XHUzMDREXHUzMDg4XHUzMDZGXHUzMDZFJywgJ1x1MzA2NFx1MzA0RFx1MzA0Qlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDZCJyxcbiAgICBnb3JvOiAnXHU1RkMzXHUzMDZCXHU1QzBGXHU3N0YzJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1M1x1MzA1M1x1MzA4RFx1MzA2Qlx1MzAwMFx1MzA1M1x1MzA0NFx1MzA1NycsXG4gICAgYXJ0SW5kZXg6IDY3LFxuICB9LFxuICB7XG4gICAgaWQ6IDY5LFxuICAgIHBvZXQ6ICdcdTgwRkRcdTU2RTBcdTZDRDVcdTVFMkInLFxuICAgIGthbWk6ICdcdTVENTBcdTU0MzlcdTMwNEYgXHU0RTA5XHU1QkE0XHUzMDZFXHU1QzcxXHUzMDZFIFx1MzA4Mlx1MzA3Rlx1MzA2Mlx1ODQ0OVx1MzA2RicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwODlcdTMwNTdcdTMwNzVcdTMwNEZcdTMwN0ZcdTMwODBcdTMwOERcdTMwNkVcdTMwODRcdTMwN0VcdTMwNkVcdTMwODJcdTMwN0ZcdTMwNjJcdTMwNzBcdTMwNkYnLFxuICAgIHNoaW1vOiAnXHU3QURDXHU3NTMwXHUzMDZFXHU1REREXHUzMDZFIFx1OTMyNlx1MzA2QVx1MzA4QVx1MzA1MVx1MzA4QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDVGXHUzMDY0XHUzMDVGXHUzMDZFXHUzMDRCXHUzMDZGXHUzMDZFXHUzMDZCXHUzMDU3XHUzMDREXHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1Rlx1MzA2NFx1MzA1Rlx1MzA2RVx1MzA0QicsICdcdTMwNkZcdTMwNkVcdTMwNkJcdTMwNTdcdTMwNEQnLCAnXHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwODlcdTMwNTcnLFxuICAgIGdvcm86ICdcdTVENTBcdTMwNUZcdTMwNjQnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDg5XHUzMDU3XHUzMDAwXHUzMDVGXHUzMDY0JyxcbiAgICBhcnRJbmRleDogNjgsXG4gIH0sXG4gIHtcbiAgICBpZDogNzAsXG4gICAgcG9ldDogJ1x1ODI2Rlx1NjZCOVx1NkNENVx1NUUyQicsXG4gICAga2FtaTogJ1x1MzA1NVx1MzA3M1x1MzA1N1x1MzA1NVx1MzA2QiBcdTVCQkZcdTMwOTJcdTdBQ0JcdTMwNjFcdTUxRkFcdTMwNjdcdTMwNjYgXHUzMDZBXHUzMDRDXHUzMDgwXHUzMDhDXHUzMDcwJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1NVx1MzA3M1x1MzA1N1x1MzA1NVx1MzA2Qlx1MzA4NFx1MzA2OVx1MzA5Mlx1MzA1Rlx1MzA2MVx1MzA0NFx1MzA2N1x1MzA2Nlx1MzA2QVx1MzA0Q1x1MzA4MFx1MzA4Q1x1MzA3MCcsXG4gICAgc2hpbW86ICdcdTMwNDRcdTMwNjVcdTMwNTNcdTMwODJcdTU0MENcdTMwNTggXHU3OUNCXHUzMDZFXHU1OTE1XHUzMDUwXHUzMDhDJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNDRcdTMwNjVcdTMwNTNcdTMwODJcdTMwNEFcdTMwNkFcdTMwNThcdTMwNDJcdTMwNERcdTMwNkVcdTMwODZcdTMwNzVcdTMwNTBcdTMwOEMnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDQ0XHUzMDY1XHUzMDUzXHUzMDgyXHUzMDRBJywgJ1x1MzA2QVx1MzA1OFx1MzA0Mlx1MzA0RFx1MzA2RScsICdcdTMwODZcdTMwNzVcdTMwNTBcdTMwOEMnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1NScsXG4gICAgZ29ybzogJ1x1MzA1NVx1MzA0MVx1MzAwMVx1MzA0NFx1MzA2NVx1MzA1M1x1RkYxRicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNTVcdTMwNDFcdTMwMDBcdTMwNDRcdTMwNjVcdTMwNTNcdUZGMUYnLFxuICAgIGFydEluZGV4OiA2OSxcbiAgfSxcbiAge1xuICAgIGlkOiA3MSxcbiAgICBwb2V0OiAnXHU1OTI3XHU3RDBEXHU4QTAwXHU3RDRDXHU0RkUxJyxcbiAgICBrYW1pOiAnXHU1OTE1XHUzMDU1XHUzMDhDXHUzMDcwIFx1OTU4MFx1NzUzMFx1MzA2RVx1N0EzMlx1ODQ0OSBcdTMwNEFcdTMwNjhcdTMwNjVcdTMwOENcdTMwNjYnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg2XHUzMDc1XHUzMDU1XHUzMDhDXHUzMDcwXHUzMDRCXHUzMDY5XHUzMDVGXHUzMDZFXHUzMDQ0XHUzMDZBXHUzMDcwXHUzMDRBXHUzMDY4XHUzMDY1XHUzMDhDXHUzMDY2JyxcbiAgICBzaGltbzogJ1x1ODYwNlx1MzA2RVx1MzA3RVx1MzA4RFx1MzA4NFx1MzA2QiBcdTc5Q0JcdTk4QThcdTMwNUVcdTU0MzlcdTMwNEYnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0Mlx1MzA1N1x1MzA2RVx1MzA3RVx1MzA4RFx1MzA4NFx1MzA2Qlx1MzA0Mlx1MzA0RFx1MzA0Qlx1MzA1Q1x1MzA1RVx1MzA3NVx1MzA0RicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNDJcdTMwNTdcdTMwNkVcdTMwN0VcdTMwOEQnLCAnXHUzMDg0XHUzMDZCXHUzMDQyXHUzMDREXHUzMDRCJywgJ1x1MzA1Q1x1MzA1RVx1MzA3NVx1MzA0RiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg2XHUzMDc1JyxcbiAgICBnb3JvOiAnXHU4QTAwXHUzMDQ2XHU4REIzJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0NFx1MzA0Nlx1MzAwMFx1MzA0Mlx1MzA1NycsXG4gICAgYXJ0SW5kZXg6IDcwLFxuICB9LFxuICB7XG4gICAgaWQ6IDcyLFxuICAgIHBvZXQ6ICdcdTc5NTBcdTVCNTBcdTUxODVcdTg5QUFcdTczOEJcdTVCQjZcdTdEMDBcdTRGMEEnLFxuICAgIGthbWk6ICdcdTk3RjNcdTMwNkJcdTgwNUVcdTMwNEYgXHU5QUQ4XHU1RTJCXHUzMDZFXHU2RDVDXHUzMDZFIFx1MzA0Mlx1MzA2MFx1NkNFMlx1MzA2RicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNEFcdTMwNjhcdTMwNkJcdTMwNERcdTMwNEZcdTMwNUZcdTMwNEJcdTMwNTdcdTMwNkVcdTMwNkZcdTMwN0VcdTMwNkVcdTMwNDJcdTMwNjBcdTMwNkFcdTMwN0ZcdTMwNkYnLFxuICAgIHNoaW1vOiAnXHUzMDRCXHUzMDUxXHUzMDU4XHUzMDg0XHU4ODk2XHUzMDZFIFx1MzA2Q1x1MzA4Q1x1MzA4Mlx1MzA1M1x1MzA1RFx1MzA1OVx1MzA4QycsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDRCXHUzMDUxXHUzMDU4XHUzMDg0XHUzMDVEXHUzMDY3XHUzMDZFXHUzMDZDXHUzMDhDXHUzMDgyXHUzMDUzXHUzMDVEXHUzMDU5XHUzMDhDJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Qlx1MzA1MVx1MzA1OFx1MzA4NFx1MzA1RCcsICdcdTMwNjdcdTMwNkVcdTMwNkNcdTMwOENcdTMwODInLCAnXHUzMDUzXHUzMDVEXHUzMDU5XHUzMDhDJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNEFcdTMwNjgnLFxuICAgIGdvcm86ICdcdTk3RjNcdTMwOTJcdTMwNEJcdTMwNTFcdTMwOEInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDRBXHUzMDY4XHUzMDkyXHUzMDAwXHUzMDRCXHUzMDUxXHUzMDhCJyxcbiAgICBhcnRJbmRleDogNzEsXG4gIH0sXG4gIHtcbiAgICBpZDogNzMsXG4gICAgcG9ldDogJ1x1NTI0RFx1NkEyOVx1NEUyRFx1N0QwRFx1OEEwMFx1NTMyMVx1NjIzRicsXG4gICAga2FtaTogJ1x1OUFEOFx1NzgwMlx1MzA2RSBcdTVDM0VcdTMwNkVcdTRFMEFcdTMwNkVcdTY4NUMgXHU1NEIyXHUzMDREXHUzMDZCXHUzMDUxXHUzMDhBJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA1Rlx1MzA0Qlx1MzA1NVx1MzA1NFx1MzA2RVx1MzA5Mlx1MzA2RVx1MzA3OFx1MzA2RVx1MzA1NVx1MzA0Rlx1MzA4OVx1MzA1NVx1MzA0RFx1MzA2Qlx1MzA1MVx1MzA4QScsXG4gICAgc2hpbW86ICdcdTU5MTZcdTVDNzFcdTMwNkVcdTk3MUUgXHU3QUNCXHUzMDVGXHUzMDVBXHUzMDgyXHUzMDQyXHUzMDg5XHUzMDZBXHUzMDgwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNjhcdTMwODRcdTMwN0VcdTMwNkVcdTMwNEJcdTMwNTlcdTMwN0ZcdTMwNUZcdTMwNUZcdTMwNUFcdTMwODJcdTMwNDJcdTMwODlcdTMwNkFcdTMwODAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDY4XHUzMDg0XHUzMDdFXHUzMDZFXHUzMDRCJywgJ1x1MzA1OVx1MzA3Rlx1MzA1Rlx1MzA1Rlx1MzA1QScsICdcdTMwODJcdTMwNDJcdTMwODlcdTMwNkFcdTMwODAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA1Rlx1MzA0QicsXG4gICAgZ29ybzogJ1x1OURGOVx1MzA2OFx1NUM3MScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNUZcdTMwNEJcdTMwMDBcdTMwNjhcdTMwODRcdTMwN0UnLFxuICAgIGFydEluZGV4OiA3MixcbiAgfSxcbiAge1xuICAgIGlkOiA3NCxcbiAgICBwb2V0OiAnXHU2RTkwXHU0RkNBXHU5ODNDXHU2NzFEXHU4MUUzJyxcbiAgICBrYW1pOiAnXHU2MTgyXHUzMDRCXHUzMDhBXHUzMDUxXHUzMDhCIFx1NEVCQVx1MzA5Mlx1NTIxRFx1NzAyQ1x1MzA2RSBcdTVDNzFcdTMwNEFcdTMwOERcdTMwNTdcdTMwODgnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDQ2XHUzMDRCXHUzMDhBXHUzMDUxXHUzMDhCXHUzMDcyXHUzMDY4XHUzMDkyXHUzMDZGXHUzMDY0XHUzMDVCXHUzMDZFXHUzMDg0XHUzMDdFXHUzMDRBXHUzMDhEXHUzMDU3XHUzMDg4JyxcbiAgICBzaGltbzogJ1x1MzA2Rlx1MzA1Mlx1MzA1N1x1MzA0Qlx1MzA4Q1x1MzA2OFx1MzA2RiBcdTc5NDhcdTMwODlcdTMwNkNcdTMwODJcdTMwNkVcdTMwOTInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA2Rlx1MzA1Mlx1MzA1N1x1MzA0Qlx1MzA4Q1x1MzA2OFx1MzA2Rlx1MzA0NFx1MzA2RVx1MzA4OVx1MzA2Q1x1MzA4Mlx1MzA2RVx1MzA5MicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNkZcdTMwNTJcdTMwNTdcdTMwNEJcdTMwOEMnLCAnXHUzMDY4XHUzMDZGXHUzMDQ0XHUzMDZFXHUzMDg5JywgJ1x1MzA2Q1x1MzA4Mlx1MzA2RVx1MzA5MiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDQ2XHUzMDRCJyxcbiAgICBnb3JvOiAnXHUzMDQ2XHUzMDYzXHUzMDRCXHUzMDhBXHUzMENGXHUzMEIyJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA0Nlx1MzA2M1x1MzA0Qlx1MzA4QVx1MzAwMFx1MzBDRlx1MzBCMicsXG4gICAgYXJ0SW5kZXg6IDczLFxuICB9LFxuICB7XG4gICAgaWQ6IDc1LFxuICAgIHBvZXQ6ICdcdTg1RTRcdTUzOUZcdTU3RkFcdTRGQ0EnLFxuICAgIGthbWk6ICdcdTU5NTFcdTMwOEFcdTMwNEFcdTMwNERcdTMwNTcgXHUzMDU1XHUzMDVCXHUzMDgyXHUzMDRDXHU5NzMyXHUzMDkyIFx1NTQ3RFx1MzA2Qlx1MzA2NicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNjFcdTMwNEVcdTMwOEFcdTMwNEFcdTMwNERcdTMwNTdcdTMwNTVcdTMwNUJcdTMwODJcdTMwNENcdTMwNjRcdTMwODZcdTMwOTJcdTMwNDRcdTMwNkVcdTMwNjFcdTMwNkJcdTMwNjYnLFxuICAgIHNoaW1vOiAnXHUzMDQyXHUzMDZGXHUzMDhDXHU0RUNBXHU1RTc0XHUzMDZFIFx1NzlDQlx1MzA4Mlx1MzA0NFx1MzA2Q1x1MzA4MVx1MzA4QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQyXHUzMDZGXHUzMDhDXHUzMDUzXHUzMDY4XHUzMDU3XHUzMDZFXHUzMDQyXHUzMDREXHUzMDgyXHUzMDQ0XHUzMDZDXHUzMDgxXHUzMDhBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Mlx1MzA2Rlx1MzA4Q1x1MzA1M1x1MzA2OCcsICdcdTMwNTdcdTMwNkVcdTMwNDJcdTMwNERcdTMwODInLCAnXHUzMDQ0XHUzMDZDXHUzMDgxXHUzMDhBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNjFcdTMwNEVcdTMwOEFcdTMwNEEnLFxuICAgIGdvcm86ICdcdTUzNDNcdTUyMDdcdTMwOEFcdTVDM0VcdTMwMDFcdTU0QzBcdTMwOEMnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDYxXHUzMDRFXHUzMDhBXHUzMDRBXHUzMDAwXHUzMDQyXHUzMDhGXHUzMDhDJyxcbiAgICBhcnRJbmRleDogNzQsXG4gIH0sXG4gIHtcbiAgICBpZDogNzYsXG4gICAgcG9ldDogJ1x1NkNENVx1NjAyN1x1NUJGQVx1NTE2NVx1OTA1M1x1NTI0RFx1OTVBMlx1NzY3RFx1NTkyQVx1NjUzRlx1NTkyN1x1ODFFMycsXG4gICAga2FtaTogJ1x1MzA4Rlx1MzA1Rlx1MzA2RVx1NTM5RiBcdTZGMTVcdTMwNEVcdTUxRkFcdTMwNjdcdTMwNjZcdTMwN0ZcdTMwOENcdTMwNzAgXHU0RTQ1XHU2NUI5XHUzMDZFJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4Rlx1MzA1Rlx1MzA2RVx1MzA2Rlx1MzA4OVx1MzA1M1x1MzA0RVx1MzA0NFx1MzA2N1x1MzA2Nlx1MzA3Rlx1MzA4Q1x1MzA3MFx1MzA3Mlx1MzA1NVx1MzA0Qlx1MzA1Rlx1MzA2RScsXG4gICAgc2hpbW86ICdcdTk2RjJcdTMwOTBcdTMwNkJcdTMwN0VcdTMwNENcdTMwNzUgXHU2Qzk2XHUzMDY0XHU3NjdEXHU2Q0UyJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNEZcdTMwODJcdTMwOTBcdTMwNkJcdTMwN0VcdTMwNENcdTMwNzVcdTMwNEFcdTMwNERcdTMwNjRcdTMwNTdcdTMwODlcdTMwNkFcdTMwN0YnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDRGXHUzMDgyXHUzMDkwXHUzMDZCXHUzMDdFJywgJ1x1MzA0Q1x1MzA3NVx1MzA0QVx1MzA0RFx1MzA2NCcsICdcdTMwNTdcdTMwODlcdTMwNkFcdTMwN0YnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4Rlx1MzA1Rlx1MzA2RVx1MzA2Rlx1MzA4OVx1MzA1MycsXG4gICAgZ29ybzogJ1x1MzA4Rlx1MzA1Rlx1MzA2RVx1NTM5Rlx1MzAwMFx1NUI1MFx1ODcxOFx1ODZEQlx1MzA0NFx1MzA4QicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwOEZcdTMwNUZcdTMwNkVcdTMwNkZcdTMwODlcdTMwMDBcdTMwNTNcdTMwNTBcdTMwODJcdTMwNDRcdTMwOEInLFxuICAgIGFydEluZGV4OiA3NSxcbiAgfSxcbiAge1xuICAgIGlkOiA3NyxcbiAgICBwb2V0OiAnXHU1RDA3XHU1RkIzXHU5NjYyJyxcbiAgICBrYW1pOiAnXHU3MDJDXHUzMDkyXHUzMDZGXHUzMDg0XHUzMDdGIFx1NUNBOVx1MzA2Qlx1MzA1Qlx1MzA0Qlx1MzA4Qlx1MzA4QiBcdTZFRERcdTVERERcdTMwNkUnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDVCXHUzMDkyXHUzMDZGXHUzMDg0XHUzMDdGXHUzMDQ0XHUzMDhGXHUzMDZCXHUzMDVCXHUzMDRCXHUzMDhCXHUzMDhCXHUzMDVGXHUzMDREXHUzMDRDXHUzMDZGXHUzMDZFJyxcbiAgICBzaGltbzogJ1x1MzA4Rlx1MzA4Q1x1MzA2Nlx1MzA4Mlx1NjcyQlx1MzA2QiBcdTkwMjJcdTMwNkZcdTMwODBcdTMwNjhcdTMwNUVcdTYwMURcdTMwNzUnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4Rlx1MzA4Q1x1MzA2Nlx1MzA4Mlx1MzA1OVx1MzA5MVx1MzA2Qlx1MzA0Mlx1MzA2Rlx1MzA4MFx1MzA2OFx1MzA1RVx1MzA0QVx1MzA4Mlx1MzA3NScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwOEZcdTMwOENcdTMwNjZcdTMwODJcdTMwNTknLCAnXHUzMDkxXHUzMDZCXHUzMDQyXHUzMDZGXHUzMDgwJywgJ1x1MzA2OFx1MzA1RVx1MzA0QVx1MzA4Mlx1MzA3NSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDVCJyxcbiAgICBnb3JvOiAnXHU4MENDXHU1MjcyXHUzMDhDJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1Qlx1MzAwMFx1MzA4Rlx1MzA4QycsXG4gICAgYXJ0SW5kZXg6IDc2LFxuICB9LFxuICB7XG4gICAgaWQ6IDc4LFxuICAgIHBvZXQ6ICdcdTZFOTBcdTUxN0NcdTY2MEMnLFxuICAgIGthbWk6ICdcdTZERTFcdThERUZcdTVDRjYgXHU5MDFBXHUzMDc1XHU1MzQzXHU5Q0U1XHUzMDZFIFx1OUNGNFx1MzA0Rlx1NThGMFx1MzA2QicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNDJcdTMwNkZcdTMwNjJcdTMwNTdcdTMwN0VcdTMwNEJcdTMwODhcdTMwNzVcdTMwNjFcdTMwNjlcdTMwOEFcdTMwNkVcdTMwNkFcdTMwNEZcdTMwNTNcdTMwOTFcdTMwNkInLFxuICAgIHNoaW1vOiAnXHUzMDQ0XHUzMDRGXHU1OTFDXHU1QkREXHU4OTlBXHUzMDgxXHUzMDZDIFx1OTgwOFx1NzhFOFx1MzA2RVx1OTVBMlx1NUI4OCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQ0XHUzMDRGXHUzMDg4XHUzMDZEXHUzMDU2XHUzMDgxXHUzMDZDXHUzMDU5XHUzMDdFXHUzMDZFXHUzMDVCXHUzMDREXHUzMDgyXHUzMDhBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0NFx1MzA0Rlx1MzA4OFx1MzA2RFx1MzA1NicsICdcdTMwODFcdTMwNkNcdTMwNTlcdTMwN0VcdTMwNkUnLCAnXHUzMDVCXHUzMDREXHUzMDgyXHUzMDhBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNDJcdTMwNkZcdTMwNjInLFxuICAgIGdvcm86ICdcdTZERTFcdThERUZcdTVDRjZcdTg4NENcdTMwNEZcdTMwODgnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDQyXHUzMDhGXHUzMDU4XHUzMDU3XHUzMDdFXHUzMDAwXHUzMDQ0XHUzMDRGXHUzMDg4JyxcbiAgICBhcnRJbmRleDogNzcsXG4gIH0sXG4gIHtcbiAgICBpZDogNzksXG4gICAgcG9ldDogJ1x1NURFNlx1NEVBQ1x1NTkyN1x1NTkyQlx1OTg1NVx1OEYxNCcsXG4gICAga2FtaTogJ1x1NzlDQlx1OThBOFx1MzA2QiBcdTMwNUZcdTMwNkFcdTMwNzNcdTMwNEZcdTk2RjJcdTMwNkUgXHU3RDc2XHUzMDQ4XHU5NTkzXHUzMDg4XHUzMDhBJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0Mlx1MzA0RFx1MzA0Qlx1MzA1Q1x1MzA2Qlx1MzA1Rlx1MzA2QVx1MzA3M1x1MzA0Rlx1MzA0Rlx1MzA4Mlx1MzA2RVx1MzA1Rlx1MzA0OFx1MzA3RVx1MzA4OFx1MzA4QScsXG4gICAgc2hpbW86ICdcdTMwODJcdTMwOENcdTUxRkFcdTMwNjVcdTMwOEJcdTY3MDhcdTMwNkUgXHU1RjcxXHUzMDZFXHUzMDU1XHUzMDg0XHUzMDUxXHUzMDU1JyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODJcdTMwOENcdTMwNDRcdTMwNjVcdTMwOEJcdTMwNjRcdTMwNERcdTMwNkVcdTMwNEJcdTMwNTJcdTMwNkVcdTMwNTVcdTMwODRcdTMwNTFcdTMwNTUnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDgyXHUzMDhDXHUzMDQ0XHUzMDY1XHUzMDhCJywgJ1x1MzA2NFx1MzA0RFx1MzA2RVx1MzA0Qlx1MzA1MicsICdcdTMwNkVcdTMwNTVcdTMwODRcdTMwNTFcdTMwNTUnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0Mlx1MzA0RFx1MzA0QicsXG4gICAgZ29ybzogJ1x1NzlDQlx1OThBOFx1MzAwMVx1MzA4Mlx1MzA4Q1x1NTFGQVx1MzA2NVx1MzA4QicsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNDJcdTMwNERcdTMwNEJcdTMwNUNcdTMwMDBcdTMwODJcdTMwOENcdTMwNDRcdTMwNjVcdTMwOEInLFxuICAgIGFydEluZGV4OiA3OCxcbiAgfSxcbiAge1xuICAgIGlkOiA4MCxcbiAgICBwb2V0OiAnXHU1Rjg1XHU4Q0UyXHU5NTgwXHU5NjYyXHU1ODAwXHU2Q0IzJyxcbiAgICBrYW1pOiAnXHU5NTc3XHUzMDRCXHUzMDg5XHUzMDgwIFx1NUZDM1x1MzA4Mlx1NzdFNVx1MzA4OVx1MzA1QSBcdTlFRDJcdTlBRUFcdTMwNkUnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDZBXHUzMDRDXHUzMDRCXHUzMDg5XHUzMDgwXHUzMDUzXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDU3XHUzMDg5XHUzMDVBXHUzMDRGXHUzMDhEXHUzMDRCXHUzMDdGXHUzMDZFJyxcbiAgICBzaGltbzogJ1x1NEU3MVx1MzA4Q1x1MzA2Nlx1MzA1MVx1MzA1NVx1MzA2RiBcdTMwODJcdTMwNkVcdTMwOTJcdTMwNTNcdTMwNURcdTYwMURcdTMwNzgnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Rlx1MzA2MFx1MzA4Q1x1MzA2Nlx1MzA1MVx1MzA1NVx1MzA2Rlx1MzA4Mlx1MzA2RVx1MzA5Mlx1MzA1M1x1MzA1RFx1MzA0QVx1MzA4Mlx1MzA3OCcsXG4gICAgc2hpbW9MaW5lczogWydcdTMwN0ZcdTMwNjBcdTMwOENcdTMwNjZcdTMwNTEnLCAnXHUzMDU1XHUzMDZGXHUzMDgyXHUzMDZFXHUzMDkyJywgJ1x1MzA1M1x1MzA1RFx1MzA0QVx1MzA4Mlx1MzA3OCddLFxuICAgIGtpbWFyaWppOiAnXHUzMDZBXHUzMDRDXHUzMDRCJyxcbiAgICBnb3JvOiAnXHU5NTc3XHUzMDRCXHUzMDg5XHUzMDAxXHU0RTcxXHUzMDhDXHUzMDY2JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA2QVx1MzA0Q1x1MzA0Qlx1MzA4OVx1MzAwMFx1MzA3Rlx1MzA2MFx1MzA4Q1x1MzA2NicsXG4gICAgYXJ0SW5kZXg6IDc5LFxuICB9LFxuICB7XG4gICAgaWQ6IDgxLFxuICAgIHBvZXQ6ICdcdTVGOENcdTVGQjNcdTU5MjdcdTVCRkFcdTVERTZcdTU5MjdcdTgxRTMnLFxuICAgIGthbWk6ICdcdTMwN0JcdTMwNjhcdTMwNjhcdTMwNEVcdTMwNTkgXHU5Q0Y0XHUzMDREXHUzMDY0XHUzMDhCXHU2NUI5XHUzMDkyIFx1MzA2QVx1MzA0Q1x1MzA4MFx1MzA4Q1x1MzA3MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwN0JcdTMwNjhcdTMwNjhcdTMwNEVcdTMwNTlcdTMwNkFcdTMwNERcdTMwNjRcdTMwOEJcdTMwNEJcdTMwNUZcdTMwOTJcdTMwNkFcdTMwNENcdTMwODBcdTMwOENcdTMwNzAnLFxuICAgIHNoaW1vOiAnXHUzMDVGXHUzMDYwXHU2NzA5XHU2NjBFXHUzMDZFIFx1NjcwOFx1MzA1RVx1NkI4Qlx1MzA4Q1x1MzA4QicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDVGXHUzMDYwXHUzMDQyXHUzMDhBXHUzMDQyXHUzMDUxXHUzMDZFXHUzMDY0XHUzMDREXHUzMDVFXHUzMDZFXHUzMDUzXHUzMDhDXHUzMDhCJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA1Rlx1MzA2MFx1MzA0Mlx1MzA4QVx1MzA0MicsICdcdTMwNTFcdTMwNkVcdTMwNjRcdTMwNERcdTMwNUUnLCAnXHUzMDZFXHUzMDUzXHUzMDhDXHUzMDhCJ10sXG4gICAga2ltYXJpamk6ICdcdTMwN0InLFxuICAgIGdvcm86ICdcdTMwN0JcdTMwNjhcdTMwNjhcdTMwNEVcdTMwNTlcdTMwNkZcdTMwQkZcdTMwQzAnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDdCXHUzMDY4XHUzMDY4XHUzMDRFXHUzMDU5XHUzMDZGXHUzMDAwXHUzMDVGXHUzMDYwJyxcbiAgICBhcnRJbmRleDogODAsXG4gIH0sXG4gIHtcbiAgICBpZDogODIsXG4gICAgcG9ldDogJ1x1OTA1M1x1NTZFMFx1NkNENVx1NUUyQicsXG4gICAga2FtaTogJ1x1NjAxRFx1MzA3Mlx1MzA4Rlx1MzA3MyBcdTMwNTVcdTMwNjZcdTMwODJcdTU0N0RcdTMwNkYgXHUzMDQyXHUzMDhCXHUzMDgyXHUzMDZFXHUzMDkyJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0QVx1MzA4Mlx1MzA3Mlx1MzA4Rlx1MzA3M1x1MzA1NVx1MzA2Nlx1MzA4Mlx1MzA0NFx1MzA2RVx1MzA2MVx1MzA2Rlx1MzA0Mlx1MzA4Qlx1MzA4Mlx1MzA2RVx1MzA5MicsXG4gICAgc2hpbW86ICdcdTYxODJcdTMwNERcdTMwNkJcdTMwNUZcdTMwNzhcdTMwNkNcdTMwNkYgXHU2RDk5XHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNDZcdTMwNERcdTMwNkJcdTMwNUZcdTMwNzhcdTMwNkNcdTMwNkZcdTMwNkFcdTMwN0ZcdTMwNjBcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDQ2XHUzMDREXHUzMDZCXHUzMDVGXHUzMDc4JywgJ1x1MzA2Q1x1MzA2Rlx1MzA2QVx1MzA3Rlx1MzA2MCcsICdcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0QVx1MzA4MicsXG4gICAgZ29ybzogJ1x1OTFDRFx1MzA0NFx1NkQ2RVx1MzA0RFx1OEYyQScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNEFcdTMwODJcdTMwNDRcdTMwMDBcdTMwNDZcdTMwNERcdTMwOEYnLFxuICAgIGFydEluZGV4OiA4MSxcbiAgfSxcbiAge1xuICAgIGlkOiA4MyxcbiAgICBwb2V0OiAnXHU3Njg3XHU1OTJBXHU1NDBFXHU1QkFFXHU1OTI3XHU1OTJCXHU0RkNBXHU2MjEwJyxcbiAgICBrYW1pOiAnXHU0RTE2XHUzMDZFXHU0RTJEXHUzMDg4IFx1OTA1M1x1MzA1M1x1MzA1RFx1MzA2QVx1MzA1MVx1MzA4QyBcdTYwMURcdTMwNzJcdTUxNjVcdTMwOEInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDg4XHUzMDZFXHUzMDZBXHUzMDRCXHUzMDg4XHUzMDdGXHUzMDYxXHUzMDUzXHUzMDVEXHUzMDZBXHUzMDUxXHUzMDhDXHUzMDRBXHUzMDgyXHUzMDcyXHUzMDQ0XHUzMDhCJyxcbiAgICBzaGltbzogJ1x1NUM3MVx1MzA2RVx1NTk2NVx1MzA2Qlx1MzA4MiBcdTlFN0ZcdTMwNUVcdTlDRjRcdTMwNEZcdTMwNkFcdTMwOEInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4NFx1MzA3RVx1MzA2RVx1MzA0QVx1MzA0Rlx1MzA2Qlx1MzA4Mlx1MzA1N1x1MzA0Qlx1MzA1RVx1MzA2QVx1MzA0Rlx1MzA2QVx1MzA4QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwODRcdTMwN0VcdTMwNkVcdTMwNEFcdTMwNEYnLCAnXHUzMDZCXHUzMDgyXHUzMDU3XHUzMDRCXHUzMDVFJywgJ1x1MzA2QVx1MzA0Rlx1MzA2QVx1MzA4QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDg4XHUzMDZFXHUzMDZBXHUzMDRCXHUzMDg4JyxcbiAgICBnb3JvOiAnXHU0RTE2XHUzMDZFXHU0RTJEXHUzMDg4XHUzMDAxXHU1QzcxXHUzMDZFXHU1OTY1JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4OFx1MzA2RVx1MzA2QVx1MzA0Qlx1MzA4OFx1MzAwMFx1MzA4NFx1MzA3RVx1MzA2RVx1MzA0QVx1MzA0RicsXG4gICAgYXJ0SW5kZXg6IDgyLFxuICB9LFxuICB7XG4gICAgaWQ6IDg0LFxuICAgIHBvZXQ6ICdcdTg1RTRcdTUzOUZcdTZFMDVcdThGMTRcdTY3MURcdTgxRTMnLFxuICAgIGthbWk6ICdcdTMwNkFcdTMwNENcdTMwODlcdTMwNzhcdTMwNzAgXHUzMDdFXHUzMDVGXHUzMDUzXHUzMDZFXHUzMDU0XHUzMDhEXHUzMDg0IFx1MzA1N1x1MzA2RVx1MzA3MFx1MzA4Q1x1MzA4MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNkFcdTMwNENcdTMwODlcdTMwNzhcdTMwNzBcdTMwN0VcdTMwNUZcdTMwNTNcdTMwNkVcdTMwNTRcdTMwOERcdTMwODRcdTMwNTdcdTMwNkVcdTMwNzBcdTMwOENcdTMwODAnLFxuICAgIHNoaW1vOiAnXHU2MTgyXHUzMDU3XHUzMDY4XHU4OThCXHUzMDU3XHU0RTE2XHUzMDVFIFx1NEVDQVx1MzA2Rlx1NjA0Qlx1MzA1N1x1MzA0RCcsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQ2XHUzMDU3XHUzMDY4XHUzMDdGXHUzMDU3XHUzMDg4XHUzMDVFXHUzMDQ0XHUzMDdFXHUzMDZGXHUzMDUzXHUzMDcyXHUzMDU3XHUzMDREJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Nlx1MzA1N1x1MzA2OFx1MzA3Rlx1MzA1NycsICdcdTMwODhcdTMwNUVcdTMwNDRcdTMwN0VcdTMwNkYnLCAnXHUzMDUzXHUzMDcyXHUzMDU3XHUzMDREJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNkFcdTMwNENcdTMwODknLFxuICAgIGdvcm86ICdcdTMwNkFcdTMwNENcdTMwODlcdTcyNUInLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDZBXHUzMDRDXHUzMDg5XHUzMDAwXHUzMDQ2XHUzMDU3JyxcbiAgICBhcnRJbmRleDogODMsXG4gIH0sXG4gIHtcbiAgICBpZDogODUsXG4gICAgcG9ldDogJ1x1NEZDQVx1NjA3NVx1NkNENVx1NUUyQicsXG4gICAga2FtaTogJ1x1NTkxQ1x1MzA4Mlx1MzA1OVx1MzA0Q1x1MzA4OSBcdTMwODJcdTMwNkVcdTYwMURcdTMwNzVcdTMwNTNcdTMwOERcdTMwNkYgXHU2NjBFXHUzMDUxXHUzMDg0XHUzMDg5XHUzMDY3JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4OFx1MzA4Mlx1MzA1OVx1MzA0Q1x1MzA4OVx1MzA4Mlx1MzA2RVx1MzA0QVx1MzA4Mlx1MzA3NVx1MzA1M1x1MzA4RFx1MzA2Rlx1MzA0Mlx1MzA1MVx1MzA4NFx1MzA4OVx1MzA2NycsXG4gICAgc2hpbW86ICdcdTk1QThcdTMwNkVcdTMwNzJcdTMwN0VcdTMwNTVcdTMwNzggXHUzMDY0XHUzMDhDXHUzMDZBXHUzMDRCXHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNkRcdTMwODRcdTMwNkVcdTMwNzJcdTMwN0VcdTMwNTVcdTMwNzhcdTMwNjRcdTMwOENcdTMwNkFcdTMwNEJcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDZEXHUzMDg0XHUzMDZFXHUzMDcyXHUzMDdFJywgJ1x1MzA1NVx1MzA3OFx1MzA2NFx1MzA4Q1x1MzA2QScsICdcdTMwNEJcdTMwOEFcdTMwNTFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4OFx1MzA4MicsXG4gICAgZ29ybzogJ1x1NzUyOFx1MzA4Mlx1MzA2RFx1MzA0N1x1MzA4NCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwODhcdTMwNDZcdTMwODJcdTMwMDBcdTMwNkRcdTMwNDdcdTMwODQnLFxuICAgIGFydEluZGV4OiA4NCxcbiAgfSxcbiAge1xuICAgIGlkOiA4NixcbiAgICBwb2V0OiAnXHU4OTdGXHU4ODRDXHU2Q0Q1XHU1RTJCJyxcbiAgICBrYW1pOiAnXHU1NjA2XHUzMDUxXHUzMDY4XHUzMDY2IFx1NjcwOFx1MzA4NFx1MzA2Rlx1MzA4Mlx1MzA2RVx1MzA5MiBcdTYwMURcdTMwNkZcdTMwNTlcdTMwOEInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDZBXHUzMDUyXHUzMDUxXHUzMDY4XHUzMDY2XHUzMDY0XHUzMDREXHUzMDg0XHUzMDZGXHUzMDgyXHUzMDZFXHUzMDkyXHUzMDRBXHUzMDgyXHUzMDZGXHUzMDU5XHUzMDhCJyxcbiAgICBzaGltbzogJ1x1MzA0Qlx1MzA1M1x1MzA2MVx1OTg1NFx1MzA2QVx1MzA4QiBcdTMwOEZcdTMwNENcdTZEOTlcdTMwNEJcdTMwNkEnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA0Qlx1MzA1M1x1MzA2MVx1MzA0Q1x1MzA3Qlx1MzA2QVx1MzA4Qlx1MzA4Rlx1MzA0Q1x1MzA2QVx1MzA3Rlx1MzA2MFx1MzA0Qlx1MzA2QScsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNEJcdTMwNTNcdTMwNjFcdTMwNENcdTMwN0InLCAnXHUzMDZBXHUzMDhCXHUzMDhGXHUzMDRDXHUzMDZBJywgJ1x1MzA3Rlx1MzA2MFx1MzA0Qlx1MzA2QSddLFxuICAgIGtpbWFyaWppOiAnXHUzMDZBXHUzMDUyXHUzMDUxJyxcbiAgICBnb3JvOiAnXHU1NjA2XHUzMDUxXHU5MDRFXHU1M0JCJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA2QVx1MzA1Mlx1MzA1MVx1MzAwMFx1MzA0Qlx1MzA1MycsXG4gICAgYXJ0SW5kZXg6IDg1LFxuICB9LFxuICB7XG4gICAgaWQ6IDg3LFxuICAgIHBvZXQ6ICdcdTVCQzJcdTg0RUVcdTZDRDVcdTVFMkInLFxuICAgIGthbWk6ICdcdTY3NTFcdTk2RThcdTMwNkUgXHU5NzMyXHUzMDgyXHUzMDdFXHUzMDYwXHUzMDcyXHUzMDZDIFx1MzA3RVx1MzA0RFx1MzA2RVx1ODQ0OVx1MzA2QicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwODBcdTMwODlcdTMwNTVcdTMwODFcdTMwNkVcdTMwNjRcdTMwODZcdTMwODJcdTMwN0VcdTMwNjBcdTMwNzJcdTMwNkNcdTMwN0VcdTMwNERcdTMwNkVcdTMwNkZcdTMwNkInLFxuICAgIHNoaW1vOiAnXHU5NzI3XHU3QUNCXHUzMDYxXHUzMDZFXHUzMDdDXHUzMDhCIFx1NzlDQlx1MzA2RVx1NTkxNVx1MzA1MFx1MzA4QycsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDREXHUzMDhBXHUzMDVGXHUzMDYxXHUzMDZFXHUzMDdDXHUzMDhCXHUzMDQyXHUzMDREXHUzMDZFXHUzMDg2XHUzMDc1XHUzMDUwXHUzMDhDJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0RFx1MzA4QVx1MzA1Rlx1MzA2MVx1MzA2RScsICdcdTMwN0NcdTMwOEJcdTMwNDJcdTMwNERcdTMwNkUnLCAnXHUzMDg2XHUzMDc1XHUzMDUwXHUzMDhDJ10sXG4gICAga2ltYXJpamk6ICdcdTMwODAnLFxuICAgIGdvcm86ICdcdTMwRTBcdTMwQURcdUZGNUUnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDgwXHUzMDAwXHUzMDREXHVGRjVFJyxcbiAgICBhcnRJbmRleDogODYsXG4gIH0sXG4gIHtcbiAgICBpZDogODgsXG4gICAgcG9ldDogJ1x1NzY4N1x1NTYwOVx1OTU4MFx1OTY2Mlx1NTIyNVx1NUY1MycsXG4gICAga2FtaTogJ1x1OTZFM1x1NkNFMlx1NkM1Rlx1MzA2RSBcdTg2MDZcdTMwNkVcdTMwNEJcdTMwOEFcdTMwNkRcdTMwNkUgXHUzMDcyXHUzMDY4XHUzMDg4XHUzMDg2XHUzMDkxJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2QVx1MzA2Qlx1MzA2Rlx1MzA0OFx1MzA2RVx1MzA0Mlx1MzA1N1x1MzA2RVx1MzA0Qlx1MzA4QVx1MzA2RFx1MzA2RVx1MzA3Mlx1MzA2OFx1MzA4OFx1MzA4Nlx1MzA5MScsXG4gICAgc2hpbW86ICdcdTMwN0ZcdTMwOTJcdTMwNjRcdTMwNEZcdTMwNTdcdTMwNjZcdTMwODQgXHU2MDRCXHUzMDcyXHUzMDhGXHUzMDVGXHUzMDhCXHUzMDc5XHUzMDREJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwN0ZcdTMwOTJcdTMwNjRcdTMwNEZcdTMwNTdcdTMwNjZcdTMwODRcdTMwNTNcdTMwNzJcdTMwOEZcdTMwNUZcdTMwOEJcdTMwNzlcdTMwNEQnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDdGXHUzMDkyXHUzMDY0XHUzMDRGXHUzMDU3JywgJ1x1MzA2Nlx1MzA4NFx1MzA1M1x1MzA3Mlx1MzA4RicsICdcdTMwNUZcdTMwOEJcdTMwNzlcdTMwNEQnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2QVx1MzA2Qlx1MzA2Rlx1MzA0OCcsXG4gICAgZ29ybzogJ1x1OTZFM1x1NkNFMlx1NkM1Rlx1MzA2RVx1NkZBQVx1NkExOVx1MzA4NFx1MzA0MScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkFcdTMwNkJcdTMwOEZcdTMwNDhcdTMwNkVcdTMwMDBcdTMwN0ZcdTMwNEFcdTMwNjRcdTMwNEZcdTMwNTdcdTMwODRcdTMwNDEnLFxuICAgIGFydEluZGV4OiA4NyxcbiAgfSxcbiAge1xuICAgIGlkOiA4OSxcbiAgICBwb2V0OiAnXHU1RjBGXHU1QjUwXHU1MTg1XHU4OUFBXHU3MzhCJyxcbiAgICBrYW1pOiAnXHU3Mzg5XHUzMDZFXHU3REQyXHUzMDg4IFx1N0Q3Nlx1MzA0OFx1MzA2QVx1MzA3MFx1N0Q3Nlx1MzA0OFx1MzA2RCBcdTMwNkFcdTMwNENcdTMwODlcdTMwNzhcdTMwNzAnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDVGXHUzMDdFXHUzMDZFXHUzMDkyXHUzMDg4XHUzMDVGXHUzMDQ4XHUzMDZBXHUzMDcwXHUzMDVGXHUzMDQ4XHUzMDZEXHUzMDZBXHUzMDRDXHUzMDg5XHUzMDc4XHUzMDcwJyxcbiAgICBzaGltbzogJ1x1NUZDRFx1MzA3Nlx1MzA4Qlx1MzA1M1x1MzA2OFx1MzA2RSBcdTVGMzFcdTMwOEFcdTMwODJcdTMwNUVcdTMwNTlcdTMwOEInLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA1N1x1MzA2RVx1MzA3Nlx1MzA4Qlx1MzA1M1x1MzA2OFx1MzA2RVx1MzA4OFx1MzA4Rlx1MzA4QVx1MzA4Mlx1MzA1RVx1MzA1OVx1MzA4QicsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNTdcdTMwNkVcdTMwNzZcdTMwOEJcdTMwNTMnLCAnXHUzMDY4XHUzMDZFXHUzMDg4XHUzMDhGXHUzMDhBJywgJ1x1MzA4Mlx1MzA1RVx1MzA1OVx1MzA4QiddLFxuICAgIGtpbWFyaWppOiAnXHUzMDVGXHUzMDdFJyxcbiAgICBnb3JvOiAnXHU3Mzg5XHU1RkNEXHUzMDc2JyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1Rlx1MzA3RVx1MzAwMFx1MzA1N1x1MzA2RVx1MzA3NicsXG4gICAgYXJ0SW5kZXg6IDg4LFxuICB9LFxuICB7XG4gICAgaWQ6IDkwLFxuICAgIHBvZXQ6ICdcdTZCQjdcdTVCQ0NcdTk1ODBcdTk2NjJcdTU5MjdcdThGMTQnLFxuICAgIGthbWk6ICdcdTg5OEJcdTMwNUJcdTMwNzBcdTMwODRcdTMwNkEgXHU5NkM0XHU1Q0Y2XHUzMDZFXHUzMDQyXHUzMDdFXHUzMDZFIFx1ODg5Nlx1MzA2MFx1MzA2Qlx1MzA4MicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwN0ZcdTMwNUJcdTMwNzBcdTMwODRcdTMwNkFcdTMwOTJcdTMwNThcdTMwN0VcdTMwNkVcdTMwNDJcdTMwN0VcdTMwNkVcdTMwNURcdTMwNjdcdTMwNjBcdTMwNkJcdTMwODInLFxuICAgIHNoaW1vOiAnXHU2RkUxXHUzMDhDXHUzMDZCXHUzMDVFXHU2RkUxXHUzMDhDXHUzMDU3IFx1ODI3Mlx1MzA2Rlx1NTkwOVx1MzA2Rlx1MzA4OVx1MzA1QScsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDZDXHUzMDhDXHUzMDZCXHUzMDVFXHUzMDZDXHUzMDhDXHUzMDU3XHUzMDQ0XHUzMDhEXHUzMDZGXHUzMDRCXHUzMDZGXHUzMDg5XHUzMDVBJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA2Q1x1MzA4Q1x1MzA2Qlx1MzA1RVx1MzA2QycsICdcdTMwOENcdTMwNTdcdTMwNDRcdTMwOERcdTMwNkYnLCAnXHUzMDRCXHUzMDZGXHUzMDg5XHUzMDVBJ10sXG4gICAga2ltYXJpamk6ICdcdTMwN0ZcdTMwNUInLFxuICAgIGdvcm86ICdcdTg5OEJcdTMwNUJcdTMwNkMnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDdGXHUzMDVCXHUzMDAwXHUzMDZDJyxcbiAgICBhcnRJbmRleDogODksXG4gIH0sXG4gIHtcbiAgICBpZDogOTEsXG4gICAgcG9ldDogJ1x1NUY4Q1x1NEVBQ1x1Njk3NVx1NjQ0Mlx1NjUzRlx1NTI0RFx1NTkyQVx1NjUzRlx1NTkyN1x1ODFFMycsXG4gICAga2FtaTogJ1x1MzA0RFx1MzA4QVx1MzA0RVx1MzA4QVx1MzA1OSBcdTlDRjRcdTMwNEZcdTMwODRcdTk3MUNcdTU5MUNcdTMwNkUgXHUzMDU1XHUzMDgwXHUzMDU3XHUzMDhEXHUzMDZCJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA0RFx1MzA4QVx1MzA0RVx1MzA4QVx1MzA1OVx1MzA2QVx1MzA0Rlx1MzA4NFx1MzA1N1x1MzA4Mlx1MzA4OFx1MzA2RVx1MzA1NVx1MzA4MFx1MzA1N1x1MzA4RFx1MzA2QicsXG4gICAgc2hpbW86ICdcdTg4NjNcdTMwNEJcdTMwNUZcdTMwNTdcdTMwNEQgXHUzMDcyXHUzMDY4XHUzMDhBXHUzMDRCXHUzMDgyXHU1QkREXHUzMDgwJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNTNcdTMwOERcdTMwODJcdTMwNEJcdTMwNUZcdTMwNTdcdTMwNERcdTMwNzJcdTMwNjhcdTMwOEFcdTMwNEJcdTMwODJcdTMwNkRcdTMwODAnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDUzXHUzMDhEXHUzMDgyXHUzMDRCXHUzMDVGJywgJ1x1MzA1N1x1MzA0RFx1MzA3Mlx1MzA2OFx1MzA4QScsICdcdTMwNEJcdTMwODJcdTMwNkRcdTMwODAnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA0RFx1MzA4QScsXG4gICAgZ29ybzogJ1x1MzA0RFx1MzA4QVx1MzA0RVx1MzA4QVx1MzA1OVx1MzA2RVx1ODg2M1x1MzA2Rlx1NTZGQVx1MzA0NCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNERcdTMwOEFcdTMwNEVcdTMwOEFcdTMwNTlcdTMwNkVcdTMwMDBcdTMwNTNcdTMwOERcdTMwODJcdTMwNkZcdTMwNEJcdTMwNUZcdTMwNDQnLFxuICAgIGFydEluZGV4OiA5MCxcbiAgfSxcbiAge1xuICAgIGlkOiA5MixcbiAgICBwb2V0OiAnXHU0RThDXHU2NzYxXHU5NjYyXHU4QjgzXHU1QzkwJyxcbiAgICBrYW1pOiAnXHUzMDhGXHUzMDRDXHU4ODk2XHUzMDZGIFx1NkY2RVx1NUU3Mlx1MzA2Qlx1ODk4Qlx1MzA0OFx1MzA2QyBcdTZDOTZcdTMwNkVcdTc3RjNcdTMwNkUnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDhGXHUzMDRDXHUzMDVEXHUzMDY3XHUzMDZGXHUzMDU3XHUzMDdCXHUzMDcyXHUzMDZCXHUzMDdGXHUzMDQ4XHUzMDZDXHUzMDRBXHUzMDREXHUzMDZFXHUzMDQ0XHUzMDU3XHUzMDZFJyxcbiAgICBzaGltbzogJ1x1NEVCQVx1MzA1M1x1MzA1RFx1NzdFNVx1MzA4OVx1MzA2RCBcdTRFN0VcdTMwNEZcdTk1OTNcdTMwODJcdTMwNkFcdTMwNTcnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA1M1x1MzA1RFx1MzA1N1x1MzA4OVx1MzA2RFx1MzA0Qlx1MzA4Rlx1MzA0Rlx1MzA3RVx1MzA4Mlx1MzA2QVx1MzA1NycsXG4gICAgc2hpbW9MaW5lczogWydcdTMwNzJcdTMwNjhcdTMwNTNcdTMwNURcdTMwNTcnLCAnXHUzMDg5XHUzMDZEXHUzMDRCXHUzMDhGXHUzMDRGJywgJ1x1MzA3RVx1MzA4Mlx1MzA2QVx1MzA1NyddLFxuICAgIGtpbWFyaWppOiAnXHUzMDhGXHUzMDRDXHUzMDVEJyxcbiAgICBnb3JvOiAnXHU2MjExXHUzMDRDXHU4ODk2XHUzMDZGXHU0RUJBXHUzMDUzXHUzMDVEXHU3N0U1XHUzMDg5XHUzMDZEJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA4Rlx1MzA0Q1x1MzA1RFx1MzA2N1x1MzA2Rlx1MzAwMFx1MzA3Mlx1MzA2OFx1MzA1M1x1MzA1RFx1MzA1N1x1MzA4OVx1MzA2RCcsXG4gICAgYXJ0SW5kZXg6IDkxLFxuICB9LFxuICB7XG4gICAgaWQ6IDkzLFxuICAgIHBvZXQ6ICdcdTkzOENcdTUwMDlcdTUzRjNcdTU5MjdcdTgxRTMnLFxuICAgIGthbWk6ICdcdTRFMTZcdTMwNkVcdTRFMkRcdTMwNkYgXHU1RTM4XHUzMDZCXHUzMDgyXHUzMDRDXHUzMDgyXHUzMDZBIFx1NkUxQVx1MzA1M1x1MzA1MCcsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwODhcdTMwNkVcdTMwNkFcdTMwNEJcdTMwNkZcdTMwNjRcdTMwNkRcdTMwNkJcdTMwODJcdTMwNENcdTMwODJcdTMwNkFcdTMwNkFcdTMwNEVcdTMwNTVcdTMwNTNcdTMwNTAnLFxuICAgIHNoaW1vOiAnXHUzMDQyXHUzMDdFXHUzMDZFXHU1QzBGXHU4MjFGXHUzMDZFIFx1N0RCMVx1NjI0Qlx1MzA0Qlx1MzA2QVx1MzA1N1x1MzA4MicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDQyXHUzMDdFXHUzMDZFXHUzMDkyXHUzMDc2XHUzMDZEXHUzMDZFXHUzMDY0XHUzMDZBXHUzMDY3XHUzMDRCXHUzMDZBXHUzMDU3XHUzMDgyJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA0Mlx1MzA3RVx1MzA2RVx1MzA5Mlx1MzA3NicsICdcdTMwNkRcdTMwNkVcdTMwNjRcdTMwNkFcdTMwNjcnLCAnXHUzMDRCXHUzMDZBXHUzMDU3XHUzMDgyJ10sXG4gICAga2ltYXJpamk6ICdcdTMwODhcdTMwNkVcdTMwNkFcdTMwNEJcdTMwNkYnLFxuICAgIGdvcm86ICdcdTRFMTZcdTMwNkVcdTRFMkRcdTMwNkZcdTZENzdcdTU5NzNcdTMwNkVcdTVDM0UnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDg4XHUzMDZFXHUzMDZBXHUzMDRCXHUzMDZGXHUzMDAwXHUzMDQyXHUzMDdFXHUzMDZFXHUzMDRBJyxcbiAgICBhcnRJbmRleDogOTIsXG4gIH0sXG4gIHtcbiAgICBpZDogOTQsXG4gICAgcG9ldDogJ1x1NTNDMlx1OEI3MFx1OTZDNVx1N0Q0QycsXG4gICAga2FtaTogJ1x1MzA3Rlx1NTQwOVx1OTFDRVx1MzA2RSBcdTVDNzFcdTMwNkVcdTc5Q0JcdTk4QTggXHUzMDU1XHU1OTFDXHUzMDc1XHUzMDUxXHUzMDY2JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA3Rlx1MzA4OFx1MzA1N1x1MzA2RVx1MzA2RVx1MzA4NFx1MzA3RVx1MzA2RVx1MzA0Mlx1MzA0RFx1MzA0Qlx1MzA1Q1x1MzA1NVx1MzA4OFx1MzA3NVx1MzA1MVx1MzA2NicsXG4gICAgc2hpbW86ICdcdTMwNzVcdTMwOEJcdTMwNTVcdTMwNjhcdTVCRDJcdTMwNEYgXHU4ODYzXHUzMDQ2XHUzMDY0XHUzMDZBXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzVcdTMwOEJcdTMwNTVcdTMwNjhcdTMwNTVcdTMwODBcdTMwNEZcdTMwNTNcdTMwOERcdTMwODJcdTMwNDZcdTMwNjRcdTMwNkFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDc1XHUzMDhCXHUzMDU1XHUzMDY4XHUzMDU1JywgJ1x1MzA4MFx1MzA0Rlx1MzA1M1x1MzA4RFx1MzA4MicsICdcdTMwNDZcdTMwNjRcdTMwNkFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA3Rlx1MzA4OCcsXG4gICAgZ29ybzogJ1x1ODk4Qlx1MzA4OFx1MzAwMVx1MzA3NVx1MzA4Qlx1MzA1NVx1MzA2OCcsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwN0ZcdTMwODhcdTMwMDBcdTMwNzVcdTMwOEJcdTMwNTVcdTMwNjgnLFxuICAgIGFydEluZGV4OiA5MyxcbiAgfSxcbiAge1xuICAgIGlkOiA5NSxcbiAgICBwb2V0OiAnXHU1MjREXHU1OTI3XHU1MEU3XHU2QjYzXHU2MTQ4XHU1MTg2JyxcbiAgICBrYW1pOiAnXHUzMDRBXHUzMDdCXHUzMDUxXHUzMDZBXHUzMDRGIFx1MzA0Nlx1MzA0RFx1NEUxNlx1MzA2RVx1NkMxMVx1MzA2QiBcdTMwNEFcdTMwN0JcdTMwNzVcdTMwNEJcdTMwNkEnLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDRBXHUzMDRBXHUzMDUxXHUzMDZBXHUzMDRGXHUzMDQ2XHUzMDREXHUzMDg4XHUzMDZFXHUzMDVGXHUzMDdGXHUzMDZCXHUzMDRBXHUzMDdCXHUzMDc1XHUzMDRCXHUzMDZBJyxcbiAgICBzaGltbzogJ1x1MzA4Rlx1MzA0Q1x1N0FDQlx1MzA2NFx1Njc2M1x1MzA2QiBcdTU4QThcdTY3RDNcdTMwNkVcdTg4OTYnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4Rlx1MzA0Q1x1MzA1Rlx1MzA2NFx1MzA1RFx1MzA3RVx1MzA2Qlx1MzA1OVx1MzA3Rlx1MzA1RVx1MzA4MVx1MzA2RVx1MzA1RFx1MzA2NycsXG4gICAgc2hpbW9MaW5lczogWydcdTMwOEZcdTMwNENcdTMwNUZcdTMwNjRcdTMwNUQnLCAnXHUzMDdFXHUzMDZCXHUzMDU5XHUzMDdGXHUzMDVFJywgJ1x1MzA4MVx1MzA2RVx1MzA1RFx1MzA2NyddLFxuICAgIGtpbWFyaWppOiAnXHUzMDRBXHUzMDRBXHUzMDUxJyxcbiAgICBnb3JvOiAnT0tcdTMwOEZcdTMwNEJcdTMwNjNcdTMwNUYnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMEFBXHUzMEZDXHUzMEIxXHUzMEZDXHUzMDAwXHUzMDhGXHUzMDRCXHUzMDYzXHUzMDVGJyxcbiAgICBhcnRJbmRleDogOTQsXG4gIH0sXG4gIHtcbiAgICBpZDogOTYsXG4gICAgcG9ldDogJ1x1NTE2NVx1OTA1M1x1NTI0RFx1NTkyQVx1NjUzRlx1NTkyN1x1ODFFMycsXG4gICAga2FtaTogJ1x1ODJCMVx1MzA1NVx1MzA1RFx1MzA3NSBcdTVENTBcdTMwNkVcdTVFQURcdTMwNkUgXHU5NkVBXHUzMDZBXHUzMDg5XHUzMDY3JyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA2Rlx1MzA2QVx1MzA1NVx1MzA1RFx1MzA3NVx1MzA0Mlx1MzA4OVx1MzA1N1x1MzA2RVx1MzA2Qlx1MzA2Rlx1MzA2RVx1MzA4Nlx1MzA0RFx1MzA2QVx1MzA4OVx1MzA2NycsXG4gICAgc2hpbW86ICdcdTMwNzVcdTMwOEFcdTMwODZcdTMwNEZcdTMwODJcdTMwNkVcdTMwNkYgXHUzMDhGXHUzMDRDXHU4RUFCXHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNzVcdTMwOEFcdTMwODZcdTMwNEZcdTMwODJcdTMwNkVcdTMwNkZcdTMwOEZcdTMwNENcdTMwN0ZcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDc1XHUzMDhBXHUzMDg2XHUzMDRGXHUzMDgyJywgJ1x1MzA2RVx1MzA2Rlx1MzA4Rlx1MzA0Q1x1MzA3RicsICdcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA2Rlx1MzA2QVx1MzA1NScsXG4gICAgZ29ybzogJ1x1ODJCMVx1OEE5OFx1MzA0Nlx1MzA3NVx1MzA4QScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNkZcdTMwNkFcdTMwMDBcdTMwNTVcdTMwNURcdTMwNDZcdTMwNzVcdTMwOEEnLFxuICAgIGFydEluZGV4OiA5NSxcbiAgfSxcbiAge1xuICAgIGlkOiA5NyxcbiAgICBwb2V0OiAnXHU2QTI5XHU0RTJEXHU3RDBEXHU4QTAwXHU1QjlBXHU1QkI2JyxcbiAgICBrYW1pOiAnXHU2NzY1XHUzMDZDXHU0RUJBXHUzMDkyIFx1MzA3RVx1MzA2NFx1MzA3Qlx1MzA2RVx1NkQ2Nlx1MzA2RSBcdTU5MTVcdTMwNkFcdTMwNEVcdTMwNkInLFxuICAgIGthbWlSZWFkaW5nOiAnXHUzMDUzXHUzMDZDXHUzMDcyXHUzMDY4XHUzMDkyXHUzMDdFXHUzMDY0XHUzMDdCXHUzMDZFXHUzMDQ2XHUzMDg5XHUzMDZFXHUzMDg2XHUzMDc1XHUzMDZBXHUzMDRFXHUzMDZCJyxcbiAgICBzaGltbzogJ1x1NzEzQ1x1MzA0Rlx1MzA4NFx1ODVGQlx1NTg2OVx1MzA2RSBcdThFQUJcdTMwODJcdTMwNTNcdTMwNENcdTMwOENcdTMwNjRcdTMwNjQnLFxuICAgIHNoaW1vUmVhZGluZzogJ1x1MzA4NFx1MzA0Rlx1MzA4NFx1MzA4Mlx1MzA1N1x1MzA3Qlx1MzA2RVx1MzA3Rlx1MzA4Mlx1MzA1M1x1MzA0Q1x1MzA4Q1x1MzA2NFx1MzA2NCcsXG4gICAgc2hpbW9MaW5lczogWydcdTMwODRcdTMwNEZcdTMwODRcdTMwODJcdTMwNTcnLCAnXHUzMDdCXHUzMDZFXHUzMDdGXHUzMDgyXHUzMDUzJywgJ1x1MzA0Q1x1MzA4Q1x1MzA2NFx1MzA2NCddLFxuICAgIGtpbWFyaWppOiAnXHUzMDUzXHUzMDZDJyxcbiAgICBnb3JvOiAnXHU2NzY1XHUzMDZDXHU0RUJBXHUzMDkyXHU3MTNDXHUzMDRGJyxcbiAgICBnb3JvUmVhZGluZzogJ1x1MzA1M1x1MzA2Q1x1MzA3Mlx1MzA2OFx1MzA5Mlx1MzAwMFx1MzA4NFx1MzA0RicsXG4gICAgYXJ0SW5kZXg6IDk2LFxuICB9LFxuICB7XG4gICAgaWQ6IDk4LFxuICAgIHBvZXQ6ICdcdTVGOTNcdTRFOENcdTRGNERcdTVCQjZcdTk2ODYnLFxuICAgIGthbWk6ICdcdTk4QThcdTMwNURcdTMwODhcdTMwNTAgXHUzMDZBXHUzMDg5XHUzMDZFXHU1QzBGXHU1REREXHUzMDZFIFx1NTkxNVx1MzA1MFx1MzA4Q1x1MzA2RicsXG4gICAga2FtaVJlYWRpbmc6ICdcdTMwNEJcdTMwNUNcdTMwNURcdTMwODhcdTMwNTBcdTMwNkFcdTMwODlcdTMwNkVcdTMwOTJcdTMwNENcdTMwNkZcdTMwNkVcdTMwODZcdTMwNzVcdTMwNTBcdTMwOENcdTMwNkYnLFxuICAgIHNoaW1vOiAnXHUzMDdGXHUzMDVEXHUzMDRFXHUzMDVFXHU1OTBGXHUzMDZFIFx1MzA1N1x1MzA4Qlx1MzA1N1x1MzA2QVx1MzA4QVx1MzA1MVx1MzA4QicsXG4gICAgc2hpbW9SZWFkaW5nOiAnXHUzMDdGXHUzMDVEXHUzMDRFXHUzMDVFXHUzMDZBXHUzMDY0XHUzMDZFXHUzMDU3XHUzMDhCXHUzMDU3XHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhCJyxcbiAgICBzaGltb0xpbmVzOiBbJ1x1MzA3Rlx1MzA1RFx1MzA0RVx1MzA1RVx1MzA2QScsICdcdTMwNjRcdTMwNkVcdTMwNTdcdTMwOEJcdTMwNTcnLCAnXHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhCJ10sXG4gICAga2ltYXJpamk6ICdcdTMwNEJcdTMwNUNcdTMwNUQnLFxuICAgIGdvcm86ICdcdTk4QThcdTMwNURcdTMwODhcdTMwNTBcdTU0NzNcdTU2NEMnLFxuICAgIGdvcm9SZWFkaW5nOiAnXHUzMDRCXHUzMDVDXHUzMDVEXHUzMDg4XHUzMDUwXHUzMDAwXHUzMDdGXHUzMDVEJyxcbiAgICBhcnRJbmRleDogOTcsXG4gIH0sXG4gIHtcbiAgICBpZDogOTksXG4gICAgcG9ldDogJ1x1NUY4Q1x1OUNFNVx1N0ZCRFx1OTY2MicsXG4gICAga2FtaTogJ1x1NEVCQVx1MzA4Mlx1MzA5Mlx1MzA1NyBcdTRFQkFcdTMwODJcdTYwNjhcdTMwODFcdTMwNTcgXHUzMDQyXHUzMDYyXHUzMDREXHUzMDZBXHUzMDRGJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA3Mlx1MzA2OFx1MzA4Mlx1MzA5Mlx1MzA1N1x1MzA3Mlx1MzA2OFx1MzA4Mlx1MzA0Nlx1MzA4OVx1MzA4MVx1MzA1N1x1MzA0Mlx1MzA2Mlx1MzA0RFx1MzA2QVx1MzA0RicsXG4gICAgc2hpbW86ICdcdTRFMTZcdTMwOTJcdTYwMURcdTMwNzVcdTMwODZcdTMwOTFcdTMwNkIgXHUzMDgyXHUzMDZFXHU2MDFEXHUzMDc1XHU4RUFCXHUzMDZGJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwODhcdTMwOTJcdTMwNEFcdTMwODJcdTMwNzVcdTMwODZcdTMwOTFcdTMwNkJcdTMwODJcdTMwNkVcdTMwNEFcdTMwODJcdTMwNzVcdTMwN0ZcdTMwNkYnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDg4XHUzMDkyXHUzMDRBXHUzMDgyXHUzMDc1JywgJ1x1MzA4Nlx1MzA5MVx1MzA2Qlx1MzA4Mlx1MzA2RScsICdcdTMwNEFcdTMwODJcdTMwNzVcdTMwN0ZcdTMwNkYnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA3Mlx1MzA2OFx1MzA4MicsXG4gICAgZ29ybzogJ1x1NEVCQVx1MzA4Mlx1MzA4OFx1MzA0QVx1MzA0OVx1RkY1RScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwNzJcdTMwNjhcdTMwODJcdTMwMDBcdTMwODhcdTMwNEFcdTMwNDlcdUZGNUUnLFxuICAgIGFydEluZGV4OiA5OCxcbiAgfSxcbiAge1xuICAgIGlkOiAxMDAsXG4gICAgcG9ldDogJ1x1OTgwNlx1NUZCM1x1OTY2MicsXG4gICAga2FtaTogJ1x1MzA4Mlx1MzA4Mlx1MzA1N1x1MzA0RFx1MzA4NCBcdTUzRTRcdTMwNERcdThFRDJcdTdBRUZcdTMwNkUgXHUzMDU3XHUzMDZFXHUzMDc2XHUzMDZCXHUzMDgyJyxcbiAgICBrYW1pUmVhZGluZzogJ1x1MzA4Mlx1MzA4Mlx1MzA1N1x1MzA0RFx1MzA4NFx1MzA3NVx1MzA4Qlx1MzA0RFx1MzA2RVx1MzA0RFx1MzA3MFx1MzA2RVx1MzA1N1x1MzA2RVx1MzA3Nlx1MzA2Qlx1MzA4MicsXG4gICAgc2hpbW86ICdcdTMwNkFcdTMwN0JcdTMwNDJcdTMwN0VcdTMwOEFcdTMwNDJcdTMwOEIgXHU2NjE0XHUzMDZBXHUzMDhBXHUzMDUxXHUzMDhBJyxcbiAgICBzaGltb1JlYWRpbmc6ICdcdTMwNkFcdTMwN0JcdTMwNDJcdTMwN0VcdTMwOEFcdTMwNDJcdTMwOEJcdTMwODBcdTMwNEJcdTMwNTdcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnLFxuICAgIHNoaW1vTGluZXM6IFsnXHUzMDZBXHUzMDdCXHUzMDQyXHUzMDdFXHUzMDhBJywgJ1x1MzA0Mlx1MzA4Qlx1MzA4MFx1MzA0Qlx1MzA1NycsICdcdTMwNkFcdTMwOEFcdTMwNTFcdTMwOEEnXSxcbiAgICBraW1hcmlqaTogJ1x1MzA4Mlx1MzA4MicsXG4gICAgZ29ybzogJ1x1Njg0M1x1MzAwMVx1MzA2QVx1MzA0QVx1NEY1OVx1MzA4QScsXG4gICAgZ29yb1JlYWRpbmc6ICdcdTMwODJcdTMwODJcdTMwMDBcdTMwNkFcdTMwNEFcdTMwNDJcdTMwN0VcdTMwOEEnLFxuICAgIGFydEluZGV4OiA5OSxcbiAgfSxcbl07XG5cbi8qKlxuICogQ29tcHV0ZSB0aGUgZHluYW1pYyBraW1hcmktamkgbGVuZ3RoIGZvciBgdGFyZ2V0YCBnaXZlbiB0aGUgcmVtYWluaW5nIGFjdGl2ZSBwb2VtcyBvbiB0aGUgdGF0YW1pLlxuICogSGFyZCBDUFUgdXNlcyB0aGlzIGV4YWN0IGNvbXBldGl0aXZlIGthcnV0YSBydWxlIHRvIGFudGljaXBhdGUgY2FyZHMgYXMgc29vbiBhcyB0aGUgcHJlZml4IGlzIHVuaXF1ZSFcbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNvbXB1dGVEeW5hbWljS2ltYXJpamlMZW4odGFyZ2V0OiBQb2VtLCBhY3RpdmVQb2VtczogUG9lbVtdKTogbnVtYmVyIHtcbiAgY29uc3QgdGFyZ2V0U3RyID0gdGFyZ2V0LmthbWlSZWFkaW5nO1xuICBsZXQgbGVuID0gMTtcbiAgd2hpbGUgKGxlbiA8IHRhcmdldFN0ci5sZW5ndGgpIHtcbiAgICBjb25zdCBwcmVmaXggPSB0YXJnZXRTdHIuc2xpY2UoMCwgbGVuKTtcbiAgICBsZXQgY29sbGlzaW9uID0gZmFsc2U7XG4gICAgZm9yIChjb25zdCBwIG9mIGFjdGl2ZVBvZW1zKSB7XG4gICAgICBpZiAocC5pZCA9PT0gdGFyZ2V0LmlkKSBjb250aW51ZTtcbiAgICAgIGlmIChwLmthbWlSZWFkaW5nLnN0YXJ0c1dpdGgocHJlZml4KSkge1xuICAgICAgICBjb2xsaXNpb24gPSB0cnVlO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKCFjb2xsaXNpb24pIHJldHVybiBsZW47XG4gICAgbGVuKys7XG4gIH1cbiAgcmV0dXJuIHRhcmdldFN0ci5sZW5ndGg7XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBO0FBQUE7QUFBQSxhQUFPLFVBQVUsV0FBVztBQUFBO0FBQUE7OztBQ0E1QixNQUFBQSxpQkFBbUI7OztBQzREbkIsTUFBTSwwQkFBMEI7QUFHaEMsTUFBTSxtQkFBbUIsb0JBQUksUUFBMkI7QUFFeEQsV0FBUyxnQkFBOEM7QUFDckQsV0FBUSxXQUErQztBQUFBLEVBQ3pEO0FBRUEsV0FBUyxnQkFDUCxTQUNBLElBQ1k7QUFDWixRQUFJLGlCQUFpQixJQUFJLE9BQU8sR0FBRztBQUNqQyxhQUFPLFFBQVEsT0FBTyxJQUFJLE1BQU0sd0JBQXdCLENBQUM7QUFBQSxJQUMzRDtBQUNBLFdBQU8sSUFBSSxRQUFXLENBQUMsU0FBUyxXQUFXO0FBQ3pDLFVBQUksVUFBVTtBQUNkLFlBQU0sUUFBUSxXQUFXLE1BQU07QUFDN0IsWUFBSSxRQUFTO0FBQ2Isa0JBQVU7QUFDVix5QkFBaUIsSUFBSSxPQUFPO0FBQzVCLGdCQUFRO0FBQUEsVUFDTjtBQUFBLFFBQ0Y7QUFDQSxlQUFPLElBQUksTUFBTSx3QkFBd0IsQ0FBQztBQUFBLE1BQzVDLEdBQUcsdUJBQXVCO0FBRTFCLGNBQVEsUUFBUSxFQUNiLEtBQUssRUFBRSxFQUNQO0FBQUEsUUFDQyxDQUFDLFVBQVU7QUFDVCx1QkFBYSxLQUFLO0FBQ2xCLGNBQUksQ0FBQyxTQUFTO0FBQ1osc0JBQVU7QUFDVixvQkFBUSxLQUFLO0FBQUEsVUFDZjtBQUFBLFFBQ0Y7QUFBQSxRQUNBLENBQUMsUUFBUTtBQUNQLHVCQUFhLEtBQUs7QUFDbEIsY0FBSSxDQUFDLFNBQVM7QUFDWixzQkFBVTtBQUNWLG1CQUFPLEdBQUc7QUFBQSxVQUNaO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFBQSxJQUNKLENBQUM7QUFBQSxFQUNIO0FBRUEsV0FBUyxpQkFBb0IsS0FBYSxjQUFvQjtBQUM1RCxRQUFJO0FBQ0YsWUFBTSxNQUFNLFdBQVcsY0FBYyxRQUFRLEdBQUc7QUFDaEQsVUFBSSxRQUFRLFFBQVEsUUFBUSxPQUFXLFFBQU87QUFDOUMsYUFBTyxLQUFLLE1BQU0sR0FBRztBQUFBLElBQ3ZCLFFBQVE7QUFDTixhQUFPO0FBQUEsSUFDVDtBQUFBLEVBQ0Y7QUFFQSxXQUFTLGtCQUFrQixLQUFhLE9BQXNCO0FBQzVELFFBQUk7QUFDRixVQUFJLFVBQVUsUUFBVztBQUN2QixtQkFBVyxjQUFjLFdBQVcsR0FBRztBQUN2QztBQUFBLE1BQ0Y7QUFDQSxZQUFNLGFBQWEsS0FBSyxVQUFVLEtBQUs7QUFDdkMsVUFBSSxlQUFlLFFBQVc7QUFDNUIsbUJBQVcsY0FBYyxRQUFRLEtBQUssVUFBVTtBQUFBLE1BQ2xEO0FBQUEsSUFDRixRQUFRO0FBQUEsSUFFUjtBQUFBLEVBQ0Y7QUFNQSxpQkFBc0IsVUFBYSxLQUFhLGNBQTZCO0FBQzNFLFVBQU0sVUFBVSxjQUFjLEdBQUc7QUFDakMsUUFBSSxTQUFTLEtBQUs7QUFDaEIsVUFBSTtBQUNGLGNBQU0sUUFBUSxNQUFNO0FBQUEsVUFBZ0I7QUFBQSxVQUFTLE1BQzNDLFFBQVEsSUFBTyxLQUFLLFlBQVk7QUFBQSxRQUNsQztBQUNBLGVBQU8sVUFBVSxRQUFRLFVBQVUsU0FBWSxlQUFlO0FBQUEsTUFDaEUsUUFBUTtBQUFBLE1BRVI7QUFBQSxJQUNGO0FBQ0EsV0FBTyxpQkFBaUIsS0FBSyxZQUFZO0FBQUEsRUFDM0M7QUFNQSxpQkFBc0IsVUFBYSxLQUFhLE9BQXNCO0FBQ3BFLFVBQU0sVUFBVSxjQUFjLEdBQUc7QUFDakMsUUFBSSxTQUFTLEtBQUs7QUFDaEIsVUFBSTtBQUNGLGVBQU8sTUFBTSxnQkFBZ0IsU0FBUyxNQUFNLFFBQVEsSUFBSSxLQUFLLEtBQUssQ0FBQztBQUFBLE1BQ3JFLFFBQVE7QUFBQSxNQUVSO0FBQUEsSUFDRjtBQUNBLHNCQUFrQixLQUFLLEtBQUs7QUFDNUIsV0FBTztBQUFBLEVBQ1Q7OztBQ3hGQSxXQUFTLFFBQVEsR0FBbUI7QUFDbEMsV0FBTyxPQUFPLFNBQVMsQ0FBQyxJQUFJLEtBQUssSUFBSSxHQUFHLEtBQUssSUFBSSxHQUFHLENBQUMsQ0FBQyxJQUFJO0FBQUEsRUFDNUQ7QUFFQSxpQkFBZSxjQUFjLEtBQXNDO0FBQ2pFLFVBQU0sTUFBTSxNQUFNLFVBQTBCLEtBQUssSUFBSTtBQUNyRCxXQUFPLE9BQU8sUUFBUSxZQUFZLE1BQU07QUFBQSxFQUMxQztBQUVBLFdBQVMsZUFBZSxLQUFhLE9BQXNCO0FBQ3pELFNBQUssVUFBVSxLQUFLLEtBQUs7QUFBQSxFQUMzQjtBQUdPLFdBQVMsWUFBWSxVQUF3QixDQUFDLEdBQWlCO0FBQ3BFLFFBQUksWUFBWSxRQUFRLFFBQVEsYUFBYSxHQUFHO0FBQ2hELFFBQUksWUFBWSxRQUFRLFFBQVEsYUFBYSxHQUFHO0FBQ2hELFFBQUksUUFBUSxRQUFRLFFBQVEsU0FBUyxLQUFLO0FBQzFDLFVBQU0saUJBQWlCLFFBQVE7QUFDL0IsVUFBTSxxQkFBcUIsS0FBSyxJQUFJLEdBQUcsUUFBUSxzQkFBc0IsRUFBRTtBQUN2RSxVQUFNLE1BQU0sUUFBUSxRQUFRLE1BQU0sWUFBWSxJQUFJO0FBRWxELFFBQUksTUFBMkI7QUFDL0IsUUFBSSxhQUE4QjtBQUNsQyxRQUFJLFVBQTJCO0FBQy9CLFFBQUksVUFBMkI7QUFDL0IsUUFBSSxXQUFXO0FBQ2YsUUFBSSxvQkFBb0I7QUFFeEIsVUFBTSxXQUFXLG9CQUFJLElBQXlCO0FBQzlDLFVBQU0sVUFBVSxvQkFBSSxJQUF5QjtBQUM3QyxVQUFNLGVBQWUsb0JBQUksSUFBMkI7QUFDcEQsVUFBTSxpQkFBaUIsb0JBQUksSUFBWTtBQUN2QyxVQUFNLGlCQUFpQixvQkFBSSxJQUF5QztBQUNwRSxVQUFNLFlBQVksb0JBQUksSUFBb0I7QUFFMUMsUUFBSSxhQUlPO0FBQ1gsUUFBSSxhQUF5RDtBQUM3RCxRQUFJLGdCQUErQjtBQUNuQyxRQUFJLGdCQUFnQjtBQUVwQixRQUFJLGdCQUFnQjtBQUNsQixXQUFLLGNBQWMsY0FBYyxFQUFFLEtBQUssQ0FBQyxVQUFVO0FBQ2pELFlBQUksQ0FBQyxZQUFZLENBQUMscUJBQXFCLFVBQVUsTUFBTTtBQUNyRCxrQkFBUTtBQUNSLG9CQUFVO0FBQUEsUUFDWjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFFQSxhQUFTLFlBQWtCO0FBQ3pCLFVBQUksV0FBWSxZQUFXLEtBQUssUUFBUSxRQUFRLElBQUk7QUFDcEQsVUFBSSxRQUFTLFNBQVEsS0FBSyxRQUFRO0FBQ2xDLFVBQUksUUFBUyxTQUFRLEtBQUssUUFBUTtBQUFBLElBQ3BDO0FBRUEsYUFBUyxnQkFBcUM7QUFDNUMsVUFBSSxTQUFVLFFBQU87QUFDckIsVUFBSSxJQUFLLFFBQU87QUFDaEIsWUFBTSxPQUNKLFFBQVEsa0JBQ1AsTUFBTTtBQUNMLGNBQU0sV0FDSixXQUFXLGdCQUNWLFdBQ0U7QUFDTCxZQUFJLENBQUMsU0FBVSxPQUFNLElBQUksTUFBTSwwQkFBMEI7QUFDekQsZUFBTyxJQUFJLFNBQVM7QUFBQSxNQUN0QjtBQUNGLFVBQUk7QUFDRixjQUFNLEtBQUs7QUFDWCxxQkFBYSxJQUFJLFdBQVc7QUFDNUIsa0JBQVUsSUFBSSxXQUFXO0FBQ3pCLGtCQUFVLElBQUksV0FBVztBQUN6QixnQkFBUSxRQUFRLFVBQVU7QUFDMUIsZ0JBQVEsUUFBUSxVQUFVO0FBQzFCLG1CQUFXLFFBQVEsSUFBSSxXQUFXO0FBQ2xDLGtCQUFVO0FBQ1YsZUFBTztBQUFBLE1BQ1QsUUFBUTtBQUNOLGNBQU07QUFDTixlQUFPO0FBQUEsTUFDVDtBQUFBLElBQ0Y7QUFFQSxtQkFBZSxXQUFXLEtBQWdEO0FBQ3hFLFVBQUk7QUFFRixjQUFNLE1BQU0sTUFBTSxNQUFNLE9BQU8sR0FBRyxDQUFDO0FBQ25DLFlBQUksQ0FBQyxJQUFJLEdBQUksUUFBTztBQUNwQixlQUFPLE1BQU0sSUFBSSxZQUFZO0FBQUEsTUFDL0IsUUFBUTtBQUNOLGVBQU87QUFBQSxNQUNUO0FBQUEsSUFDRjtBQUVBLG1CQUFlLGNBQWMsVUFBK0M7QUFDMUUsVUFBSSxTQUFVLFFBQU87QUFDckIsWUFBTSxTQUFTLFFBQVEsSUFBSSxRQUFRO0FBQ25DLFVBQUksT0FBUSxRQUFPO0FBQ25CLFlBQU0sV0FBVyxlQUFlLElBQUksUUFBUTtBQUM1QyxVQUFJLFNBQVUsUUFBTztBQUVyQixZQUFNLFFBQVEsWUFBWTtBQUN4QixZQUFJO0FBQ0YsZ0JBQU0sY0FBYyxhQUFhLElBQUksUUFBUTtBQUM3QyxjQUFJLGFBQWE7QUFDZixrQkFBTTtBQUNOLGdCQUFJLFNBQVUsUUFBTztBQUNyQixrQkFBTSxZQUFZLFFBQVEsSUFBSSxRQUFRO0FBQ3RDLGdCQUFJLFVBQVcsUUFBTztBQUFBLFVBQ3hCO0FBQ0EsZ0JBQU0sV0FBVyxjQUFjO0FBQy9CLGNBQUksQ0FBQyxTQUFVLFFBQU87QUFDdEIsY0FBSSxRQUFRLFNBQVMsSUFBSSxRQUFRO0FBQ2pDLGNBQUksQ0FBQyxPQUFPO0FBQ1YsZ0JBQUksZUFBZSxJQUFJLFFBQVEsRUFBRyxRQUFPO0FBQ3pDLGtCQUFNLFVBQVUsTUFBTSxXQUFXLFFBQVE7QUFDekMsZ0JBQUksQ0FBQyxXQUFXLFNBQVUsUUFBTztBQUNqQyxvQkFBUTtBQUFBLFVBQ1Y7QUFFQSxnQkFBTSxNQUFNLE1BQU0sU0FBUyxnQkFBZ0IsTUFBTSxNQUFNLENBQUMsQ0FBQztBQUN6RCxjQUFJLFNBQVUsUUFBTztBQUNyQixtQkFBUyxPQUFPLFFBQVE7QUFDeEIsa0JBQVEsSUFBSSxVQUFVLEdBQUc7QUFDekIsaUJBQU87QUFBQSxRQUNULFFBQVE7QUFDTixtQkFBUyxPQUFPLFFBQVE7QUFDeEIsaUJBQU87QUFBQSxRQUNULFVBQUU7QUFDQSx5QkFBZSxPQUFPLFFBQVE7QUFBQSxRQUNoQztBQUFBLE1BQ0YsR0FBRztBQUNILHFCQUFlLElBQUksVUFBVSxJQUFJO0FBQ2pDLGFBQU87QUFBQSxJQUNUO0FBRUEsYUFBUyxRQUFRLFNBQVMsR0FBUztBQUNqQztBQUNBLG1CQUFhO0FBQ2Isc0JBQWdCO0FBQ2hCLFVBQUksQ0FBQyxXQUFZO0FBQ2pCLFlBQU0sU0FBUztBQUNmLG1CQUFhO0FBQ2IsVUFBSTtBQUNGLFlBQUksU0FBUyxLQUFLLE9BQU8sT0FBTyxLQUFLLEtBQUsseUJBQXlCO0FBQ2pFLGdCQUFNLElBQUksSUFBSTtBQUNkLGlCQUFPLEtBQUssS0FBSyx3QkFBd0IsQ0FBQztBQUMxQyxpQkFBTyxLQUFLLEtBQUssaUJBQWlCLE9BQU8sS0FBSyxLQUFLLE9BQU8sQ0FBQztBQUMzRCxpQkFBTyxLQUFLLEtBQUssd0JBQXdCLEdBQUcsSUFBSSxTQUFTLEdBQUk7QUFDN0QsaUJBQU8sT0FBTyxLQUFLLElBQUksU0FBUyxHQUFJO0FBQUEsUUFDdEMsT0FBTztBQUNMLGlCQUFPLE9BQU8sS0FBSztBQUFBLFFBQ3JCO0FBQUEsTUFDRixRQUFRO0FBQUEsTUFFUjtBQUFBLElBQ0Y7QUFFQSxhQUFTLFlBQVksS0FBYSxNQUFzQixLQUFtQjtBQUN6RSxzQkFBZ0I7QUFDaEIsV0FBSyxjQUFjLEdBQUcsRUFBRSxLQUFLLENBQUMsV0FBVztBQUN2QyxZQUFJLFFBQVEsaUJBQWlCLGtCQUFrQixLQUFLO0FBQ2xELDBCQUFnQjtBQUFBLFFBQ2xCO0FBQ0EsWUFBSSxZQUFZLFFBQVEsaUJBQWlCLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBQyxTQUFTO0FBQ3BFO0FBQUEsUUFDRjtBQUNBLFlBQUksSUFBSSxVQUFVLGFBQWE7QUFDN0IsdUJBQWEsRUFBQyxLQUFLLEtBQUk7QUFDdkI7QUFBQSxRQUNGO0FBQ0EsY0FBTSxTQUFTLElBQUksbUJBQW1CO0FBQ3RDLGNBQU0sT0FBTyxJQUFJLFdBQVc7QUFDNUIsY0FBTSxZQUFZLFFBQVEsS0FBSyxVQUFVLENBQUM7QUFDMUMsZUFBTyxTQUFTO0FBQ2hCLGVBQU8sT0FBTyxLQUFLLFFBQVE7QUFDM0IsZUFBTyxRQUFRLElBQUk7QUFDbkIsYUFBSyxRQUFRLE9BQU87QUFDcEIsY0FBTSxTQUFTLEtBQUssSUFBSSxHQUFHLEtBQUssVUFBVSxDQUFDO0FBQzNDLFlBQUksU0FBUyxLQUFLLEtBQUssS0FBSyx5QkFBeUI7QUFDbkQsZ0JBQU0sSUFBSSxJQUFJO0FBQ2QsZUFBSyxLQUFLLGlCQUFpQixHQUFHLENBQUM7QUFDL0IsZUFBSyxLQUFLLHdCQUF3QixXQUFXLElBQUksU0FBUyxHQUFJO0FBQUEsUUFDaEUsT0FBTztBQUNMLGVBQUssS0FBSyxRQUFRO0FBQUEsUUFDcEI7QUFDQSxlQUFPLFVBQVUsTUFBTTtBQUNyQixjQUFJLFlBQVksV0FBVyxRQUFRO0FBQ2pDLHlCQUFhO0FBQUEsVUFDZjtBQUFBLFFBQ0Y7QUFDQSxlQUFPLE1BQU07QUFDYixxQkFBYSxFQUFDLEtBQUssUUFBUSxLQUFJO0FBQUEsTUFDakMsQ0FBQztBQUFBLElBQ0g7QUFFQSxhQUFTLFFBQVEsVUFBa0IsT0FBdUIsQ0FBQyxHQUFTO0FBQ2xFLFVBQUksU0FBVTtBQUNkLFVBQUksWUFBWSxRQUFRLFlBQVksa0JBQWtCLFNBQVU7QUFDaEUsY0FBUSxLQUFLLFVBQVUsQ0FBQztBQUN4QixZQUFNLE1BQU0sRUFBRTtBQUNkLFlBQU0sV0FBVyxjQUFjO0FBQy9CLFVBQUksQ0FBQyxZQUFZLFNBQVMsVUFBVSxhQUFhO0FBQy9DLHFCQUFhLEVBQUMsS0FBSyxVQUFVLEtBQUk7QUFDakM7QUFBQSxNQUNGO0FBQ0Esa0JBQVksVUFBVSxNQUFNLEdBQUc7QUFBQSxJQUNqQztBQUVBLG1CQUFlLFNBQXdCO0FBQ3JDLFVBQUksU0FBVTtBQUNkLFlBQU0sV0FBVyxjQUFjO0FBQy9CLFVBQUksQ0FBQyxTQUFVO0FBQ2YsVUFBSSxTQUFTLFVBQVUsYUFBYTtBQUNsQyxZQUFJO0FBQ0YsZ0JBQU0sU0FBUyxPQUFPO0FBQUEsUUFDeEIsUUFBUTtBQUNOO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFDQSxVQUFJLFNBQVMsVUFBVSxXQUFXO0FBQ2hDLGNBQU0sTUFBTTtBQUNaLFlBQUksY0FBYyxDQUFDLFVBQVU7QUFDM0IsZ0JBQU0sRUFBQyxLQUFLLEtBQUksSUFBSTtBQUNwQix1QkFBYTtBQUNiLHNCQUFZLEtBQUssTUFBTSxhQUFhO0FBQUEsUUFDdEM7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUVBLFVBQU0sUUFBUSxJQUFJLGdCQUFnQjtBQUNsQyxVQUFNLE1BQU8sV0FBaUM7QUFDOUMsUUFBSSxLQUFLLGtCQUFrQjtBQUN6QixZQUFNLFlBQVksTUFBTTtBQUN0QixhQUFLLE9BQU87QUFBQSxNQUNkO0FBQ0EsVUFBSSxpQkFBaUIsZUFBZSxXQUFXLEVBQUMsUUFBUSxNQUFNLE9BQU0sQ0FBQztBQUNyRSxVQUFJLGlCQUFpQixXQUFXLFdBQVcsRUFBQyxRQUFRLE1BQU0sT0FBTSxDQUFDO0FBQUEsSUFDbkU7QUFFQSxXQUFPO0FBQUEsTUFDTCxJQUFJLFVBQVU7QUFDWixlQUFPO0FBQUEsTUFDVDtBQUFBLE1BQ0EsSUFBSSxVQUFVO0FBQ1osZUFBTztBQUFBLE1BQ1Q7QUFBQSxNQUNBLElBQUksVUFBVTtBQUNaLGVBQU87QUFBQSxNQUNUO0FBQUEsTUFDQTtBQUFBLE1BQ0EsTUFBTSxLQUFLLFFBQVE7QUFDakIsWUFBSSxTQUFVLFFBQU8sRUFBQyxRQUFRLENBQUMsR0FBRyxRQUFRLE9BQU8sS0FBSyxNQUFNLEVBQUM7QUFDN0QsY0FBTSxTQUFtQixDQUFDO0FBQzFCLGNBQU0sU0FBbUIsQ0FBQztBQUMxQixjQUFNLFFBQVE7QUFBQSxVQUNaLE9BQU8sUUFBUSxNQUFNLEVBQUUsSUFBSSxDQUFDLENBQUMsS0FBSyxHQUFHLE1BQU07QUFDekMsMkJBQWUsSUFBSSxHQUFHO0FBQ3RCLGtCQUFNLFFBQVEsWUFBWTtBQUN4QixvQkFBTSxRQUFRLE1BQU0sV0FBVyxHQUFHO0FBQ2xDLGtCQUFJLENBQUMsU0FBUyxVQUFVO0FBQ3RCLHVCQUFPLEtBQUssR0FBRztBQUNmO0FBQUEsY0FDRjtBQUNBLGtCQUFJLEtBQUs7QUFDUCxvQkFBSTtBQUNGLHdCQUFNLE1BQU0sTUFBTSxJQUFJLGdCQUFnQixNQUFNLE1BQU0sQ0FBQyxDQUFDO0FBQ3BELHNCQUFJLFVBQVU7QUFDWiwyQkFBTyxLQUFLLEdBQUc7QUFDZjtBQUFBLGtCQUNGO0FBQ0EsMEJBQVEsSUFBSSxLQUFLLEdBQUc7QUFDcEIseUJBQU8sS0FBSyxHQUFHO0FBQ2Y7QUFBQSxnQkFDRixRQUFRO0FBQ04seUJBQU8sS0FBSyxHQUFHO0FBQ2Y7QUFBQSxnQkFDRjtBQUFBLGNBQ0Y7QUFDQSx1QkFBUyxJQUFJLEtBQUssS0FBSztBQUN2QixxQkFBTyxLQUFLLEdBQUc7QUFBQSxZQUNqQixHQUFHO0FBQ0gsa0JBQU0sVUFBVSxLQUFLLFFBQVEsTUFBTTtBQUNqQyxrQkFBSSxhQUFhLElBQUksR0FBRyxNQUFNLFNBQVM7QUFDckMsNkJBQWEsT0FBTyxHQUFHO0FBQUEsY0FDekI7QUFBQSxZQUNGLENBQUM7QUFDRCx5QkFBYSxJQUFJLEtBQUssT0FBTztBQUM3QixtQkFBTztBQUFBLFVBQ1QsQ0FBQztBQUFBLFFBQ0g7QUFDQSxlQUFPLEVBQUMsUUFBUSxPQUFNO0FBQUEsTUFDeEI7QUFBQSxNQUNBO0FBQUEsTUFDQTtBQUFBLE1BQ0EsUUFBUSxVQUFVLE9BQU8sQ0FBQyxHQUFHO0FBQzNCLFlBQUksWUFBWSxNQUFPO0FBQ3ZCLGNBQU0sV0FBVyxjQUFjO0FBQy9CLFlBQUksQ0FBQyxZQUFZLFNBQVMsVUFBVSxlQUFlLENBQUMsUUFBUztBQUM3RCxjQUFNLFNBQVMsS0FBSyxZQUFZO0FBQ2hDLGNBQU0sSUFBSSxJQUFJO0FBQ2QsY0FBTSxPQUFPLFVBQVUsSUFBSSxRQUFRO0FBQ25DLFlBQUksU0FBUyxLQUFLLFNBQVMsVUFBYSxJQUFJLE9BQU8sT0FBUTtBQUMzRCxrQkFBVSxJQUFJLFVBQVUsQ0FBQztBQUV6QixhQUFLLGNBQWMsUUFBUSxFQUFFLEtBQUssQ0FBQyxXQUFXO0FBQzVDLGNBQUksWUFBWSxTQUFTLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBQyxRQUFTO0FBQ3RELGdCQUFNLFNBQVMsSUFBSSxtQkFBbUI7QUFDdEMsZ0JBQU0sT0FBTyxJQUFJLFdBQVc7QUFDNUIsaUJBQU8sU0FBUztBQUNoQixnQkFBTSxXQUFXLEtBQUssUUFBUTtBQUM5QixnQkFBTSxTQUFTLEtBQUssVUFBVTtBQUM5QixjQUFJLE9BQU8sY0FBYztBQUN2QixtQkFBTyxhQUFhLFFBQ2xCLFNBQVMsSUFDTCxLQUFLLElBQUksTUFBTSxZQUFZLEtBQUssT0FBTyxJQUFJLElBQUksS0FBSyxNQUFNLElBQzFEO0FBQUEsVUFDUjtBQUNBLGVBQUssS0FBSyxRQUFRLFFBQVEsS0FBSyxVQUFVLENBQUM7QUFDMUMsaUJBQU8sUUFBUSxJQUFJO0FBQ25CLGVBQUssUUFBUSxPQUFPO0FBQ3BCLGlCQUFPLE1BQU07QUFBQSxRQUNmLENBQUM7QUFBQSxNQUNIO0FBQUEsTUFDQSxTQUFTLE1BQU07QUFDYiw0QkFBb0I7QUFDcEIsZ0JBQVEsUUFBUSxJQUFJO0FBQ3BCLGtCQUFVO0FBQ1YsWUFBSSxlQUFnQixnQkFBZSxnQkFBZ0IsS0FBSztBQUFBLE1BQzFEO0FBQUEsTUFDQSxhQUFhO0FBQ1gsNEJBQW9CO0FBQ3BCLGdCQUFRLENBQUM7QUFDVCxrQkFBVTtBQUNWLFlBQUksZUFBZ0IsZ0JBQWUsZ0JBQWdCLEtBQUs7QUFDeEQsZUFBTztBQUFBLE1BQ1Q7QUFBQSxNQUNBLFNBQVMsTUFBTTtBQUFBLE1BQ2YsYUFBYSxRQUFRO0FBQ25CLG9CQUFZLFFBQVEsTUFBTTtBQUMxQixrQkFBVTtBQUFBLE1BQ1o7QUFBQSxNQUNBLGFBQWEsUUFBUTtBQUNuQixvQkFBWSxRQUFRLE1BQU07QUFDMUIsa0JBQVU7QUFBQSxNQUNaO0FBQUEsTUFDQSxVQUFVO0FBQ1IsbUJBQVc7QUFDWCxnQkFBUTtBQUNSLGNBQU0sTUFBTTtBQUNaLGNBQU0sVUFBVTtBQUNoQixjQUFNO0FBQ04scUJBQWE7QUFDYixrQkFBVTtBQUNWLGtCQUFVO0FBQ1YsYUFBSyxTQUFTLFFBQVEsRUFBRSxNQUFNLE1BQU07QUFBQSxRQUFDLENBQUM7QUFBQSxNQUN4QztBQUFBLElBQ0Y7QUFBQSxFQUNGOzs7QUMxYkEsTUFBTSxTQUFpQztBQUFBLElBQ3JDLEtBQUs7QUFBQSxJQUNMLE9BQU87QUFBQSxJQUNQLE1BQU07QUFBQSxJQUNOLE1BQU07QUFBQSxJQUNOLFNBQVM7QUFBQSxJQUNULFNBQVM7QUFBQSxJQUNULE9BQU87QUFBQSxJQUNQLFlBQVk7QUFBQSxJQUNaLFNBQVM7QUFBQSxFQUNYO0FBRU8sTUFBTSxjQUFOLE1BQWtCO0FBQUEsSUFDZjtBQUFBLElBQ0EsU0FBUztBQUFBLElBQ1QsaUJBQXVDO0FBQUEsSUFDdkMsWUFBWTtBQUFBLElBRXBCLGNBQWM7QUFDWixXQUFLLE1BQU0sWUFBWTtBQUFBLFFBQ3JCLFdBQVc7QUFBQSxRQUNYLFdBQVc7QUFBQSxRQUNYLGdCQUFnQjtBQUFBLFFBQ2hCLG9CQUFvQjtBQUFBLE1BQ3RCLENBQUM7QUFBQSxJQUNIO0FBQUEsSUFFQSxNQUFhLGdCQUErQjtBQUMxQyxXQUFLLElBQUksT0FBTztBQUNoQixVQUFJLEtBQUssT0FBUTtBQUNqQixVQUFJLENBQUMsS0FBSyxnQkFBZ0I7QUFDeEIsYUFBSyxpQkFBaUIsS0FBSyxJQUN4QixLQUFLLE1BQU0sRUFDWCxLQUFLLE1BQU07QUFDVixlQUFLLFNBQVM7QUFDZCxjQUFJLEtBQUssYUFBYSxDQUFDLEtBQUssSUFBSSxRQUFRLEdBQUc7QUFDekMsaUJBQUssSUFBSSxRQUFRLE9BQU8sRUFBRSxNQUFNLE1BQU0sUUFBUSxNQUFNLFFBQVEsSUFBSSxDQUFDO0FBQUEsVUFDbkU7QUFBQSxRQUNGLENBQUMsRUFDQSxNQUFNLE1BQU07QUFBQSxRQUViLENBQUM7QUFBQSxNQUNMO0FBQ0EsWUFBTSxLQUFLO0FBQUEsSUFDYjtBQUFBLElBRU8sV0FBaUI7QUFDdEIsV0FBSyxZQUFZO0FBQ2pCLFdBQUssSUFBSSxPQUFPO0FBQ2hCLFVBQUksS0FBSyxRQUFRO0FBQ2YsYUFBSyxJQUFJLFFBQVEsT0FBTyxFQUFFLE1BQU0sTUFBTSxRQUFRLE1BQU0sUUFBUSxJQUFJLENBQUM7QUFBQSxNQUNuRSxPQUFPO0FBQ0wsYUFBSyxLQUFLLGNBQWM7QUFBQSxNQUMxQjtBQUFBLElBQ0Y7QUFBQSxJQUVPLFVBQWdCO0FBQ3JCLFdBQUssWUFBWTtBQUNqQixXQUFLLElBQUksUUFBUSxHQUFHO0FBQUEsSUFDdEI7QUFBQSxJQUVPLFlBQWtCO0FBQ3ZCLFdBQUssSUFBSSxRQUFRLFNBQVMsRUFBRSxRQUFRLE1BQU0sUUFBUSxLQUFLLENBQUM7QUFBQSxJQUMxRDtBQUFBLElBRU8sV0FBaUI7QUFDdEIsV0FBSyxJQUFJLFFBQVEsUUFBUSxFQUFFLFFBQVEsTUFBTSxRQUFRLEtBQUssQ0FBQztBQUFBLElBQ3pEO0FBQUEsSUFFTyxXQUFpQjtBQUN0QixXQUFLLElBQUksUUFBUSxRQUFRLEVBQUUsUUFBUSxNQUFNLFFBQVEsS0FBSyxDQUFDO0FBQUEsSUFDekQ7QUFBQSxJQUVPLGNBQW9CO0FBQ3pCLFdBQUssSUFBSSxRQUFRLFdBQVcsRUFBRSxRQUFRLEtBQUssQ0FBQztBQUFBLElBQzlDO0FBQUEsSUFFTyxjQUFvQjtBQUN6QixXQUFLLElBQUksUUFBUSxXQUFXLEVBQUUsUUFBUSxLQUFLLENBQUM7QUFBQSxJQUM5QztBQUFBLElBRU8sWUFBa0I7QUFDdkIsV0FBSyxJQUFJLFFBQVEsU0FBUyxFQUFFLFFBQVEsTUFBTSxRQUFRLEtBQUssQ0FBQztBQUFBLElBQzFEO0FBQUEsSUFFTyxpQkFBdUI7QUFDNUIsV0FBSyxJQUFJLFFBQVEsY0FBYyxFQUFFLFFBQVEsS0FBSyxDQUFDO0FBQUEsSUFDakQ7QUFBQSxJQUVPLGNBQW9CO0FBQ3pCLFdBQUssSUFBSSxRQUFRLFdBQVcsRUFBRSxRQUFRLElBQUksQ0FBQztBQUFBLElBQzdDO0FBQUEsSUFFTyxVQUFtQjtBQUN4QixhQUFPLEtBQUssSUFBSSxRQUFRO0FBQUEsSUFDMUI7QUFBQSxJQUVPLGFBQXNCO0FBQzNCLFdBQUssSUFBSSxXQUFXO0FBQ3BCLFVBQUksQ0FBQyxLQUFLLElBQUksUUFBUSxLQUFLLEtBQUssYUFBYSxLQUFLLFFBQVE7QUFDeEQsYUFBSyxJQUFJLFFBQVEsT0FBTyxFQUFFLE1BQU0sTUFBTSxRQUFRLE1BQU0sUUFBUSxJQUFJLENBQUM7QUFBQSxNQUNuRTtBQUNBLGFBQU8sS0FBSyxJQUFJLFFBQVE7QUFBQSxJQUMxQjtBQUFBLEVBQ0Y7OztBQ3ZGTyxNQUFNLGVBQU4sTUFBbUI7QUFBQSxJQUNoQixVQUFVO0FBQUEsSUFDVixVQUF1QztBQUFBLElBQ3ZDLFlBQVk7QUFBQSxJQUNaLFdBQVc7QUFBQTtBQUFBLElBR1gsa0JBQW1EO0FBQUEsSUFDbkQsVUFBVSxvQkFBSSxJQUE4QjtBQUFBLElBRTVDLGFBQWE7QUFBQSxJQUNiLGFBQTRCO0FBQUEsSUFDNUIsV0FBVztBQUFBLElBQ1gsaUJBQXNDO0FBQUEsSUFFdEMsYUFBNEI7QUFBQSxJQUM1QixxQkFBb0M7QUFBQSxJQUNwQyxpQkFBZ0M7QUFBQSxJQUNoQywwQkFBeUM7QUFBQSxJQUVqRCxjQUFjO0FBQ1osV0FBSyxZQUFZLE9BQU8sV0FBVyxlQUFlLHFCQUFxQjtBQUN2RSxVQUFJLEtBQUssV0FBVztBQUNsQixhQUFLLFVBQVU7QUFDZixlQUFPLGdCQUFnQixtQkFBbUIsaUJBQWlCLE1BQU07QUFDL0QsZUFBSyxVQUFVO0FBQUEsUUFDakIsQ0FBQztBQUFBLE1BQ0g7QUFBQSxJQUNGO0FBQUEsSUFFUSxZQUFrQjtBQUN4QixVQUFJLENBQUMsS0FBSyxVQUFXO0FBQ3JCLFVBQUk7QUFDRixjQUFNLFNBQVMsT0FBTyxnQkFBZ0IsVUFBVTtBQUNoRCxZQUFJLENBQUMsVUFBVSxPQUFPLFdBQVcsRUFBRztBQUNwQyxjQUFNLFNBQVMsQ0FBQyxNQUE0QixFQUFFLEtBQUssWUFBWSxFQUFFLFFBQVEsS0FBSyxHQUFHLE1BQU07QUFDdkYsY0FBTSxPQUFPLENBQUMsTUFBNEIsRUFBRSxLQUFLLFlBQVksRUFBRSxXQUFXLElBQUk7QUFHOUUsYUFBSyxVQUNILE9BQU8sS0FBSyxDQUFDLE1BQU0sT0FBTyxDQUFDLEtBQUssRUFBRSxZQUFZLEtBQzlDLE9BQU8sS0FBSyxDQUFDLE1BQU0sS0FBSyxDQUFDLEtBQUssRUFBRSxZQUFZLEtBQzVDLE9BQU8sS0FBSyxDQUFDLE1BQU0sT0FBTyxDQUFDLENBQUMsS0FDNUIsT0FBTyxLQUFLLENBQUMsTUFBTSxLQUFLLENBQUMsQ0FBQyxLQUMxQjtBQUFBLE1BQ0osUUFBUTtBQUNOLGFBQUssVUFBVTtBQUFBLE1BQ2pCO0FBQUEsSUFDRjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsSUFNTyxTQUFlO0FBQ3BCLFVBQUksQ0FBQyxLQUFLLFVBQVc7QUFDckIsV0FBSyxVQUFVO0FBQ2YsVUFBSTtBQUNGLFlBQUksT0FBTyxnQkFBZ0IsUUFBUTtBQUNqQyxpQkFBTyxnQkFBZ0IsT0FBTztBQUFBLFFBQ2hDO0FBQ0EsWUFBSSxDQUFDLEtBQUssVUFBVTtBQUNsQixlQUFLLFdBQVc7QUFFaEIsY0FBSSxDQUFDLE9BQU8sZ0JBQWdCLFlBQVksQ0FBQyxPQUFPLGdCQUFnQixTQUFTO0FBQ3ZFLGtCQUFNLFNBQVMsSUFBSSx5QkFBeUIsRUFBRTtBQUM5QyxtQkFBTyxPQUFPO0FBQ2QsbUJBQU8sU0FBUztBQUNoQixnQkFBSSxLQUFLLFFBQVMsUUFBTyxRQUFRLEtBQUs7QUFDdEMsbUJBQU8sZ0JBQWdCLE1BQU0sTUFBTTtBQUFBLFVBQ3JDO0FBQUEsUUFDRjtBQUFBLE1BQ0YsUUFBUTtBQUFBLE1BRVI7QUFBQSxJQUNGO0FBQUEsSUFFTyxZQUFxQjtBQUMxQixhQUFPLEtBQUs7QUFBQSxJQUNkO0FBQUEsSUFFTyxhQUFzQjtBQUMzQixhQUFPLEtBQUs7QUFBQSxJQUNkO0FBQUEsSUFFTyxnQkFBK0I7QUFDcEMsYUFBTyxLQUFLLFdBQVcsS0FBSyxhQUFhO0FBQUEsSUFDM0M7QUFBQSxJQUVPLFdBQVcsU0FBd0I7QUFDeEMsV0FBSyxVQUFVO0FBQ2YsVUFBSSxDQUFDLFNBQVM7QUFDWixhQUFLLE9BQU87QUFBQSxNQUNkO0FBQUEsSUFDRjtBQUFBLElBRU8sU0FBa0I7QUFDdkIsV0FBSyxXQUFXLENBQUMsS0FBSyxPQUFPO0FBQzdCLFVBQUksS0FBSyxTQUFTO0FBQ2hCLGFBQUssT0FBTztBQUFBLE1BQ2Q7QUFDQSxhQUFPLEtBQUs7QUFBQSxJQUNkO0FBQUEsSUFFUSxjQUFvQjtBQUMxQixVQUFJLEtBQUssZUFBZSxNQUFNO0FBQzVCLGVBQU8sYUFBYSxLQUFLLFVBQVU7QUFDbkMsYUFBSyxhQUFhO0FBQUEsTUFDcEI7QUFDQSxVQUFJLEtBQUssdUJBQXVCLE1BQU07QUFDcEMsZUFBTyxhQUFhLEtBQUssa0JBQWtCO0FBQzNDLGFBQUsscUJBQXFCO0FBQUEsTUFDNUI7QUFDQSxVQUFJLEtBQUssbUJBQW1CLE1BQU07QUFDaEMsZUFBTyxjQUFjLEtBQUssY0FBYztBQUN4QyxhQUFLLGlCQUFpQjtBQUFBLE1BQ3hCO0FBQ0EsVUFBSSxLQUFLLDRCQUE0QixNQUFNO0FBQ3pDLGVBQU8sYUFBYSxLQUFLLHVCQUF1QjtBQUNoRCxhQUFLLDBCQUEwQjtBQUFBLE1BQ2pDO0FBQUEsSUFDRjtBQUFBLElBRVEsZUFBZSxPQUFlLGdCQUErQjtBQUNuRSxVQUFJLFVBQVUsS0FBSyxXQUFZO0FBQy9CLFdBQUssWUFBWTtBQUNqQixVQUFJLEtBQUssaUJBQWlCO0FBQ3hCLGFBQUssUUFBUSxPQUFPLEtBQUssZUFBZTtBQUN4QyxhQUFLLGtCQUFrQjtBQUFBLE1BQ3pCO0FBQ0EsV0FBSyxXQUFXO0FBQ2hCLFdBQUssYUFBYTtBQUNsQixZQUFNLEtBQUssS0FBSztBQUNoQixXQUFLLGlCQUFpQjtBQUN0QixVQUFJLGtCQUFrQixJQUFJO0FBQ3hCLFlBQUk7QUFDRixhQUFHO0FBQUEsUUFDTCxRQUFRO0FBQUEsUUFFUjtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFTyxTQUFlO0FBQ3BCLFdBQUssY0FBYztBQUNuQixXQUFLLFlBQVk7QUFDakIsVUFBSSxLQUFLLGlCQUFpQjtBQUN4QixhQUFLLFFBQVEsT0FBTyxLQUFLLGVBQWU7QUFDeEMsYUFBSyxrQkFBa0I7QUFBQSxNQUN6QjtBQUNBLFdBQUssV0FBVztBQUNoQixXQUFLLGFBQWE7QUFDbEIsWUFBTSxLQUFLLEtBQUs7QUFDaEIsV0FBSyxpQkFBaUI7QUFFdEIsVUFBSSxLQUFLLFdBQVc7QUFDbEIsWUFBSTtBQUNGLGlCQUFPLGdCQUFnQixPQUFPO0FBQUEsUUFDaEMsUUFBUTtBQUFBLFFBRVI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxJQUFJO0FBQ04sWUFBSTtBQUNGLGFBQUc7QUFBQSxRQUNMLFFBQVE7QUFBQSxRQUVSO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFBQSxJQUVPLE1BQU0sTUFBYyxhQUFvQyxNQUFNLFdBQVcsR0FBVztBQUN6RixZQUFNLE9BQ0osT0FBTyxlQUFlLFdBQ2xCLEVBQUUsTUFBTSxZQUFZLE9BQU8sU0FBUyxJQUNwQztBQUNOLFlBQU0sT0FBTyxLQUFLLFFBQVE7QUFDMUIsWUFBTSxRQUFRLEtBQUssU0FBUztBQUM1QixZQUFNLE1BQU0sS0FBSyxPQUFPO0FBQ3hCLFlBQU0sV0FBVyxLQUFLLFlBQVk7QUFFbEMsWUFBTSxZQUFZLEtBQUssS0FBSztBQUM1QixVQUFJLENBQUMsS0FBSyxXQUFXLENBQUMsS0FBSyxhQUFhLENBQUMsV0FBVztBQUNsRCxZQUFJLFVBQVU7QUFDWixjQUFJO0FBQ0YscUJBQVM7QUFBQSxVQUNYLFFBQVE7QUFBQSxVQUVSO0FBQUEsUUFDRjtBQUNBO0FBQUEsTUFDRjtBQUdBLFdBQUssT0FBTztBQUNaLFlBQU0sUUFBUSxFQUFFLEtBQUs7QUFDckIsV0FBSyxXQUFXO0FBQ2hCLFdBQUssYUFBYTtBQUNsQixXQUFLLGlCQUFpQjtBQUV0QixVQUFJLENBQUMsS0FBSyxTQUFTO0FBQ2pCLGFBQUssVUFBVTtBQUFBLE1BQ2pCO0FBR0EsV0FBSyxhQUFhLE9BQU8sV0FBVyxNQUFNO0FBQ3hDLGFBQUssYUFBYTtBQUNsQixZQUFJLFVBQVUsS0FBSyxjQUFjLENBQUMsS0FBSyxRQUFTO0FBQ2hELGFBQUssa0JBQWtCLFdBQVcsTUFBTSxPQUFPLE9BQU8sQ0FBQztBQUFBLE1BQ3pELEdBQUcsRUFBRTtBQUFBLElBQ1A7QUFBQSxJQUVRLGtCQUNOLE1BQ0EsTUFDQSxPQUNBLE9BQ0EsU0FDTTtBQUNOLFVBQUksVUFBVSxLQUFLLGNBQWMsQ0FBQyxLQUFLLFdBQVcsQ0FBQyxLQUFLLFVBQVc7QUFFbkUsVUFBSTtBQUNGLGNBQU0sUUFBUSxPQUFPO0FBQ3JCLFlBQUksTUFBTSxRQUFRO0FBQ2hCLGdCQUFNLE9BQU87QUFBQSxRQUNmO0FBRUEsY0FBTSxRQUFRLElBQUkseUJBQXlCLElBQUk7QUFDL0MsY0FBTSxPQUFPO0FBQ2IsWUFBSSxLQUFLLFNBQVM7QUFDaEIsZ0JBQU0sUUFBUSxLQUFLO0FBQUEsUUFDckI7QUFDQSxjQUFNLE9BQU87QUFDYixjQUFNLFFBQVE7QUFDZCxjQUFNLFNBQVM7QUFHZixhQUFLLGtCQUFrQjtBQUN2QixhQUFLLFFBQVEsSUFBSSxLQUFLO0FBRXRCLFlBQUksVUFBVTtBQUVkLGNBQU0sVUFBVSxNQUFNO0FBQ3BCLGNBQUksVUFBVSxLQUFLLFdBQVk7QUFDL0Isb0JBQVU7QUFDVixjQUFJLEtBQUssdUJBQXVCLE1BQU07QUFDcEMsbUJBQU8sYUFBYSxLQUFLLGtCQUFrQjtBQUMzQyxpQkFBSyxxQkFBcUI7QUFBQSxVQUM1QjtBQUFBLFFBQ0Y7QUFFQSxjQUFNLFFBQVEsTUFBTTtBQUNsQixlQUFLLFFBQVEsT0FBTyxLQUFLO0FBQ3pCLGVBQUssZUFBZSxPQUFPLElBQUk7QUFBQSxRQUNqQztBQUVBLGNBQU0sVUFBVSxDQUFDLE9BQU87QUFDdEIsZUFBSyxRQUFRLE9BQU8sS0FBSztBQUV6QixnQkFBTSxVQUFXLElBQWtDO0FBQ25ELGNBQUksVUFBVSxLQUFLLFdBQVk7QUFDL0IsY0FBSSxZQUFZLGNBQWMsWUFBWSxpQkFBaUIsVUFBVSxHQUFHO0FBRXRFLGlCQUFLLFVBQVU7QUFDZixpQkFBSyxZQUFZO0FBQ2pCLGdCQUFJO0FBQ0Ysb0JBQU0sT0FBTztBQUFBLFlBQ2YsUUFBUTtBQUFBLFlBRVI7QUFDQSxpQkFBSyxhQUFhLE9BQU8sV0FBVyxNQUFNO0FBQ3hDLG1CQUFLLGFBQWE7QUFDbEIsbUJBQUssa0JBQWtCLE1BQU0sTUFBTSxPQUFPLE9BQU8sVUFBVSxDQUFDO0FBQUEsWUFDOUQsR0FBRyxFQUFFO0FBQ0w7QUFBQSxVQUNGO0FBQ0EsZUFBSyxlQUFlLE9BQU8sSUFBSTtBQUFBLFFBQ2pDO0FBRUEsY0FBTSxNQUFNLEtBQUs7QUFFakIsWUFBSSxNQUFNLFFBQVE7QUFDaEIsZ0JBQU0sT0FBTztBQUFBLFFBQ2Y7QUFHQSxhQUFLLHFCQUFxQixPQUFPLFdBQVcsTUFBTTtBQUNoRCxlQUFLLHFCQUFxQjtBQUMxQixjQUFJLFVBQVUsS0FBSyxjQUFjLFdBQVcsQ0FBQyxLQUFLLFFBQVM7QUFDM0QsY0FBSTtBQUNGLGdCQUFJLE1BQU0sUUFBUTtBQUNoQixvQkFBTSxPQUFPO0FBQUEsWUFDZjtBQUNBLGdCQUFJLENBQUMsTUFBTSxZQUFZLFVBQVUsR0FBRztBQUNsQyxvQkFBTSxPQUFPO0FBQ2IsbUJBQUssYUFBYSxPQUFPLFdBQVcsTUFBTTtBQUN4QyxxQkFBSyxhQUFhO0FBQ2xCLHFCQUFLLGtCQUFrQixNQUFNLE1BQU0sT0FBTyxPQUFPLFVBQVUsQ0FBQztBQUFBLGNBQzlELEdBQUcsRUFBRTtBQUFBLFlBQ1A7QUFBQSxVQUNGLFFBQVE7QUFBQSxVQUVSO0FBQUEsUUFDRixHQUFHLElBQUk7QUFHUCxhQUFLLGlCQUFpQixPQUFPLFlBQVksTUFBTTtBQUM3QyxjQUFJLFVBQVUsS0FBSyxZQUFZO0FBQzdCLGlCQUFLLFlBQVk7QUFDakI7QUFBQSxVQUNGO0FBQ0EsY0FBSTtBQUNGLGdCQUFJLE1BQU0sUUFBUTtBQUNoQixvQkFBTSxPQUFPO0FBQUEsWUFDZjtBQUFBLFVBQ0YsUUFBUTtBQUFBLFVBRVI7QUFBQSxRQUNGLEdBQUcsSUFBSTtBQUdQLGNBQU0sYUFBYSxLQUFLLEtBQU0sS0FBSyxTQUFTLEtBQUssSUFBSSxLQUFLLE9BQU8sR0FBRyxJQUFLLEdBQUk7QUFDN0UsY0FBTSxZQUFZLEtBQUssSUFBSSxNQUFNLGFBQWEsSUFBSTtBQUNsRCxhQUFLLDBCQUEwQixPQUFPLFdBQVcsTUFBTTtBQUNyRCxjQUFJLFVBQVUsS0FBSyxXQUFZO0FBQy9CLGNBQUk7QUFDRixnQkFBSSxNQUFNLFlBQVksTUFBTSxTQUFTO0FBQ25DLG9CQUFNLE9BQU87QUFBQSxZQUNmO0FBQUEsVUFDRixRQUFRO0FBQUEsVUFFUjtBQUNBLGVBQUssZUFBZSxPQUFPLElBQUk7QUFBQSxRQUNqQyxHQUFHLFNBQVM7QUFBQSxNQUNkLFFBQVE7QUFDTixhQUFLLGVBQWUsT0FBTyxJQUFJO0FBQUEsTUFDakM7QUFBQSxJQUNGO0FBQUE7QUFBQTtBQUFBO0FBQUEsSUFLTyxTQUFTLGFBQXFCLGNBQXNCLE1BQXFEO0FBQzlHLFdBQUssTUFBTSxHQUFHLFdBQVcsU0FBSSxZQUFZLElBQUk7QUFBQSxRQUMzQyxNQUFNO0FBQUEsUUFDTixPQUFPO0FBQUEsUUFDUCxLQUFLLE1BQU07QUFBQSxRQUNYLFVBQVUsTUFBTTtBQUFBLE1BQ2xCLENBQUM7QUFBQSxJQUNIO0FBQUE7QUFBQTtBQUFBO0FBQUEsSUFLTyxvQkFBb0IsY0FBc0IsWUFBb0IsVUFBeUI7QUFDNUYsWUFBTSxTQUFTLFdBQVcsaUNBQVEsVUFBVSw2QkFBUyxTQUFJLFVBQVU7QUFDbkUsV0FBSyxNQUFNLEdBQUcsWUFBWSxHQUFHLE1BQU0sSUFBSSxFQUFFLE1BQU0sTUFBTSxPQUFPLEtBQUssQ0FBQztBQUFBLElBQ3BFO0FBQUEsRUFDRjs7O0FDelhBLHNCQUFtQjs7O0FDUVosTUFBTSxpQkFBeUI7QUFBQSxJQUNwQztBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsZ0NBQU87QUFBQSxNQUN0QyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUyxzQ0FBUTtBQUFBLE1BQ3ZDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLGdDQUFPO0FBQUEsTUFDdEMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsZ0NBQU87QUFBQSxNQUN0QyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLGdDQUFPO0FBQUEsTUFDdEMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsZ0NBQU87QUFBQSxNQUN0QyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLGdDQUFPO0FBQUEsTUFDdEMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLGdDQUFPO0FBQUEsTUFDdEMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsZ0NBQU87QUFBQSxNQUN0QyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLGdDQUFPO0FBQUEsTUFDdEMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsZ0NBQU87QUFBQSxNQUN0QyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUywwQkFBTTtBQUFBLE1BQ3JDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxJQUNBO0FBQUEsTUFDRSxJQUFJO0FBQUEsTUFDSixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixPQUFPO0FBQUEsTUFDUCxjQUFjO0FBQUEsTUFDZCxZQUFZLENBQUMsa0NBQVMsa0NBQVMsMEJBQU07QUFBQSxNQUNyQyxVQUFVO0FBQUEsTUFDVixNQUFNO0FBQUEsTUFDTixhQUFhO0FBQUEsTUFDYixVQUFVO0FBQUEsSUFDWjtBQUFBLElBQ0E7QUFBQSxNQUNFLElBQUk7QUFBQSxNQUNKLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLE9BQU87QUFBQSxNQUNQLGNBQWM7QUFBQSxNQUNkLFlBQVksQ0FBQyxrQ0FBUyxrQ0FBUyxnQ0FBTztBQUFBLE1BQ3RDLFVBQVU7QUFBQSxNQUNWLE1BQU07QUFBQSxNQUNOLGFBQWE7QUFBQSxNQUNiLFVBQVU7QUFBQSxJQUNaO0FBQUEsSUFDQTtBQUFBLE1BQ0UsSUFBSTtBQUFBLE1BQ0osTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsT0FBTztBQUFBLE1BQ1AsY0FBYztBQUFBLE1BQ2QsWUFBWSxDQUFDLGtDQUFTLGtDQUFTLDBCQUFNO0FBQUEsTUFDckMsVUFBVTtBQUFBLE1BQ1YsTUFBTTtBQUFBLE1BQ04sYUFBYTtBQUFBLE1BQ2IsVUFBVTtBQUFBLElBQ1o7QUFBQSxFQUNGO0FBTU8sV0FBUywwQkFBMEIsUUFBYyxhQUE2QjtBQUNuRixVQUFNLFlBQVksT0FBTztBQUN6QixRQUFJLE1BQU07QUFDVixXQUFPLE1BQU0sVUFBVSxRQUFRO0FBQzdCLFlBQU0sU0FBUyxVQUFVLE1BQU0sR0FBRyxHQUFHO0FBQ3JDLFVBQUksWUFBWTtBQUNoQixpQkFBVyxLQUFLLGFBQWE7QUFDM0IsWUFBSSxFQUFFLE9BQU8sT0FBTyxHQUFJO0FBQ3hCLFlBQUksRUFBRSxZQUFZLFdBQVcsTUFBTSxHQUFHO0FBQ3BDLHNCQUFZO0FBQ1o7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUNBLFVBQUksQ0FBQyxVQUFXLFFBQU87QUFDdkI7QUFBQSxJQUNGO0FBQ0EsV0FBTyxVQUFVO0FBQUEsRUFDbkI7OztBRDd0Q0EsTUFBTSxrQkFBa0I7QUFDeEIsTUFBTSxnQkFBZ0I7QUFJdEIsTUFBTSxpQkFBaUI7QUFDdkIsTUFBTSxhQUFhO0FBQ25CLE1BQU0sYUFBYTtBQUNuQixNQUFNLFNBQVM7QUFDZixNQUFNLFNBQVM7QUFDZixNQUFNLFlBQVk7QUFDbEIsTUFBTSxZQUFZO0FBQ2xCLE1BQU0sU0FBUyxTQUFTLFlBQVk7QUFDcEMsTUFBTSxTQUFTLFNBQVMsWUFBWTtBQUNwQyxNQUFNLFdBQVc7QUFDakIsTUFBTSxXQUFXO0FBR2pCLE1BQU0sZUFBZTtBQUVyQixNQUFNLHNCQUFzQixDQUFDLEdBQUcsR0FBRyxHQUFHLElBQUksSUFBSSxJQUFJLEVBQUU7QUFFcEQsTUFBTSxrQkFBa0I7QUFDeEIsTUFBTSxzQkFBc0I7QUFFckIsTUFBTSxjQUFOLGNBQTBCLGNBQUFDLFFBQU8sTUFBTTtBQUFBLElBQ3BDO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUVBLGFBQXlCO0FBQUEsSUFDekIsYUFBeUI7QUFBQSxJQUN6QixhQUF5QjtBQUFBLElBQ3pCLFNBQVM7QUFBQSxJQUNULGVBQWU7QUFBQSxJQUVmO0FBQUEsSUFDQSxTQUEwQixDQUFDO0FBQUEsSUFDM0IsWUFBNkIsQ0FBQztBQUFBLElBQzlCLFdBQXFFLENBQUM7QUFBQSxJQUN0RSxjQUF5QyxDQUFDO0FBQUEsSUFDMUMsZ0JBQWdCO0FBQUEsSUFDaEIsYUFBeUMsQ0FBQztBQUFBLElBRTFDO0FBQUEsSUFDQSxhQUEyRSxDQUFDO0FBQUEsSUFDNUU7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBLHNCQUFzQjtBQUFBLElBQ3RCLGVBQWUsRUFBRSxHQUFHLEdBQUcsR0FBRyxFQUFFO0FBQUEsSUFFNUIsUUFBc0IsQ0FBQztBQUFBLElBQ3ZCLGVBQXVCLENBQUM7QUFBQSxJQUN4QixhQUFhO0FBQUEsSUFDYixjQUEyQjtBQUFBLElBQzNCLGFBQWE7QUFBQSxJQUNiLGlCQUFpQjtBQUFBLElBQ2pCLG9CQUFvQjtBQUFBLElBQ3BCLFdBQXNCLENBQUM7QUFBQSxJQUV2QjtBQUFBLElBRVIsY0FBYztBQUNaLFlBQU0sYUFBYTtBQUFBLElBQ3JCO0FBQUEsSUFFTyxVQUFVLE9BQW9CLFFBQXNCLFNBQXdCO0FBQ2pGLFdBQUssUUFBUTtBQUNiLFdBQUssU0FBUztBQUNkLFdBQUssVUFBVTtBQUFBLElBQ2pCO0FBQUEsSUFFTyxVQUFnQjtBQUNyQixXQUFLLEtBQUssTUFBTSxnQkFBZ0IscUNBQXFDO0FBQ3JFLFdBQUssS0FBSyxNQUFNLGlCQUFpQixrQ0FBa0M7QUFDbkUsV0FBSyxLQUFLLE1BQU0sY0FBYywrQkFBK0I7QUFDN0QsV0FBSyxLQUFLLE1BQU0sZUFBZSxnQ0FBZ0M7QUFFL0QsV0FBSyxLQUFLLFlBQVksZUFBZSxzQ0FBc0M7QUFBQSxRQUN6RSxZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsTUFDZixDQUFDO0FBQ0QsV0FBSyxLQUFLLFlBQVksYUFBYSxvQ0FBb0M7QUFBQSxRQUNyRSxZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsTUFDZixDQUFDO0FBQ0QsV0FBSyxLQUFLLFlBQVksWUFBWSxtQ0FBbUM7QUFBQSxRQUNuRSxZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsTUFDZixDQUFDO0FBQUEsSUFDSDtBQUFBLElBRU8sU0FBZTtBQUNwQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssU0FBUztBQUNkLFdBQUssZUFBZTtBQUNwQixXQUFLLFFBQVEsQ0FBQztBQUNkLFdBQUssYUFBYSxDQUFDO0FBQ25CLFdBQUssU0FBUyxDQUFDO0FBQ2YsV0FBSyxZQUFZLENBQUM7QUFDbEIsV0FBSyxXQUFXLENBQUM7QUFDakIsV0FBSyxjQUFjLENBQUM7QUFDcEIsV0FBSyxnQkFBZ0I7QUFDckIsV0FBSyxhQUFhLENBQUM7QUFDbkIsV0FBSyxzQkFBc0I7QUFFM0IsV0FBSyxpQkFBaUI7QUFHdEIsV0FBSyxVQUFVLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxjQUFjLEVBQUUsVUFBVSxLQUFLLEdBQUcsRUFBRSxTQUFTLENBQUM7QUFHbEYsZUFBUyxJQUFJLEdBQUcsSUFBSSxxQkFBcUIsS0FBSztBQUM1QyxjQUFNLEtBQUssS0FBSyxJQUNiO0FBQUEsVUFDQyxjQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLEtBQUssSUFBSSxLQUFLLEtBQUssTUFBTSxLQUFLLENBQUM7QUFBQSxVQUN0RCxjQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLEtBQUssSUFBSSxLQUFLLEtBQUssTUFBTSxNQUFNLENBQUM7QUFBQSxVQUN2RDtBQUFBLFFBQ0YsRUFDQyxTQUFTLENBQUMsRUFDVixTQUFTLGNBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sSUFBSSxDQUFDLEVBQzdDLFNBQVMsY0FBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJLENBQUM7QUFDaEQsYUFBSyxPQUFPLEtBQUs7QUFBQSxVQUNmLFFBQVE7QUFBQSxVQUNSLElBQUksY0FBQUEsUUFBTyxLQUFLLGFBQWEsS0FBSyxFQUFFO0FBQUEsVUFDcEMsSUFBSSxjQUFBQSxRQUFPLEtBQUssYUFBYSxJQUFJLEVBQUU7QUFBQSxVQUNuQyxNQUFNLGNBQUFBLFFBQU8sS0FBSyxhQUFhLE9BQU8sSUFBSTtBQUFBLFVBQzFDLFdBQVcsY0FBQUEsUUFBTyxLQUFLLGFBQWEsR0FBRyxLQUFLLEtBQUssQ0FBQztBQUFBLFVBQ2xELFNBQVMsY0FBQUEsUUFBTyxLQUFLLGFBQWEsSUFBSSxFQUFFO0FBQUEsUUFDMUMsQ0FBQztBQUFBLE1BQ0g7QUFHQSxlQUFTLElBQUksR0FBRyxJQUFJLGlCQUFpQixLQUFLO0FBQ3hDLGNBQU0sS0FBSyxLQUFLLElBQUksTUFBTSxNQUFNLE1BQU0sYUFBYSxFQUFFLFNBQVMsRUFBRSxFQUFFLFdBQVcsS0FBSztBQUNsRixhQUFLLFVBQVUsS0FBSztBQUFBLFVBQ2xCLFFBQVE7QUFBQSxVQUNSLFFBQVE7QUFBQSxVQUNSLElBQUk7QUFBQSxVQUNKLElBQUk7QUFBQSxVQUNKLE1BQU07QUFBQSxVQUNOLE1BQU07QUFBQSxVQUNOLFNBQVM7QUFBQSxVQUNULFlBQVk7QUFBQSxRQUNkLENBQUM7QUFBQSxNQUNIO0FBR0EsWUFBTSxZQUEyQztBQUFBLFFBQy9DLFFBQVE7QUFBQSxRQUNSLFNBQVM7QUFBQSxRQUNULE9BQU87QUFBQSxRQUNQLE1BQU07QUFBQSxNQUNSO0FBQ0EsaUJBQVcsTUFBTSxDQUFDLFVBQVUsV0FBVyxTQUFTLE1BQU0sR0FBc0I7QUFDMUUsYUFBSyxTQUFTLEVBQUUsSUFBSSxLQUFLLElBQ3RCLE1BQU0sTUFBTSxNQUFNLFlBQVksRUFDOUIsVUFBVSxLQUFLLElBQUksRUFDbkIsUUFBUSxVQUFVLEVBQUUsQ0FBQyxFQUNyQixTQUFTLEVBQUUsRUFDWCxXQUFXLEtBQUs7QUFBQSxNQUNyQjtBQUdBLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGNBQU0sTUFBTSxLQUFLLElBQ2QsS0FBSyxNQUFNLE1BQU0sSUFBSTtBQUFBLFVBQ3BCLFlBQVk7QUFBQSxVQUNaLFVBQVU7QUFBQSxVQUNWLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxVQUNQLFFBQVE7QUFBQSxVQUNSLGlCQUFpQjtBQUFBLFFBQ25CLENBQUMsRUFDQSxVQUFVLEtBQUssR0FBRyxFQUNsQixTQUFTLEVBQUUsRUFDWCxXQUFXLEtBQUs7QUFDbkIsYUFBSyxZQUFZLEtBQUssR0FBRztBQUFBLE1BQzNCO0FBR0EsV0FBSyxZQUFZO0FBR2pCLFdBQUssY0FBYyxvQkFBb0IsSUFBSSxDQUFDLFFBQVEsZUFBZSxHQUFHLENBQUMsQ0FBQztBQUd4RSxXQUFLLHNCQUFzQjtBQUczQixXQUFLLGlCQUFpQjtBQUN0QixXQUFLLGtCQUFrQjtBQUN2QixXQUFLLHNCQUFzQixLQUFLO0FBR2hDLFdBQUssT0FBTyxLQUFLLE1BQU0sT0FBTyxLQUFLLE1BQU0sTUFBTTtBQUMvQyxXQUFLLGdCQUFnQixDQUFDLGFBQWtDO0FBQ3RELGFBQUssT0FBTyxTQUFTLE9BQU8sU0FBUyxNQUFNO0FBQUEsTUFDN0M7QUFDQSxXQUFLLE1BQU0sR0FBRyxVQUFVLEtBQUssYUFBYTtBQUMxQyxXQUFLLE9BQU8sS0FBSyxZQUFZLE1BQU07QUFDakMsWUFBSSxLQUFLLGVBQWU7QUFDdEIsZUFBSyxNQUFNLElBQUksVUFBVSxLQUFLLGFBQWE7QUFBQSxRQUM3QztBQUNBLGFBQUssUUFBUSxPQUFPO0FBQUEsTUFDdEIsQ0FBQztBQUVELFdBQUssU0FBUyxlQUFlLE9BQU87QUFBQSxJQUN0QztBQUFBLElBRVEsbUJBQXlCO0FBQy9CLFdBQUssZUFBZTtBQUFBLFFBQ2xCLFFBQVE7QUFBQSxVQUNOLElBQUk7QUFBQSxVQUNKLE1BQU07QUFBQSxVQUNOLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxVQUNQLE9BQU87QUFBQSxVQUNQLGFBQWE7QUFBQSxVQUNiLFlBQVk7QUFBQSxVQUNaLGlCQUFpQjtBQUFBLFVBQ2pCLGFBQWE7QUFBQSxVQUNiLFdBQVc7QUFBQSxVQUNYLFVBQVUsQ0FBQyw0QkFBUSxrQ0FBUyxvQkFBSztBQUFBLFVBQ2pDLFlBQVksQ0FBQztBQUFBLFVBQ2IsV0FBVyxDQUFDLGtDQUFTLG9CQUFLO0FBQUEsUUFDNUI7QUFBQSxRQUNBLFNBQVM7QUFBQSxVQUNQLElBQUk7QUFBQSxVQUNKLE1BQU07QUFBQSxVQUNOLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxVQUNQLE9BQU87QUFBQSxVQUNQLGFBQWE7QUFBQSxVQUNiLFlBQVk7QUFBQSxVQUNaLGlCQUFpQjtBQUFBLFVBQ2pCLGFBQWE7QUFBQSxVQUNiLFdBQVc7QUFBQSxVQUNYLFVBQVUsQ0FBQyxxREFBYSxvREFBWSxzQ0FBUTtBQUFBLFVBQzVDLFlBQVksQ0FBQywwREFBYSxvREFBWSw0Q0FBUztBQUFBLFVBQy9DLFdBQVcsQ0FBQywwREFBYSx3REFBVztBQUFBLFFBQ3RDO0FBQUEsUUFDQSxPQUFPO0FBQUEsVUFDTCxJQUFJO0FBQUEsVUFDSixNQUFNO0FBQUEsVUFDTixXQUFXO0FBQUEsVUFDWCxPQUFPO0FBQUEsVUFDUCxPQUFPO0FBQUEsVUFDUCxhQUFhO0FBQUEsVUFDYixZQUFZO0FBQUEsVUFDWixpQkFBaUI7QUFBQSxVQUNqQixhQUFhO0FBQUEsVUFDYixXQUFXO0FBQUEsVUFDWCxVQUFVLENBQUMsMERBQWEsb0RBQVksNENBQVM7QUFBQSxVQUM3QyxZQUFZLENBQUMsNEVBQWdCLHdDQUFVLDRDQUFTO0FBQUEsVUFDaEQsV0FBVyxDQUFDLGdFQUFjLHdEQUFXO0FBQUEsUUFDdkM7QUFBQSxRQUNBLE1BQU07QUFBQSxVQUNKLElBQUk7QUFBQSxVQUNKLE1BQU07QUFBQSxVQUNOLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxVQUNQLE9BQU87QUFBQSxVQUNQLGFBQWE7QUFBQSxVQUNiLFlBQVk7QUFBQSxVQUNaLGlCQUFpQjtBQUFBLFVBQ2pCLGFBQWE7QUFBQSxVQUNiLFdBQVc7QUFBQSxVQUNYLFVBQVUsQ0FBQyw4Q0FBVyw4Q0FBVyxrREFBVTtBQUFBLFVBQzNDLFlBQVksQ0FBQyxnRUFBYywwREFBYSw0Q0FBUztBQUFBLFVBQ2pELFdBQVcsQ0FBQywwREFBYSx3REFBVztBQUFBLFFBQ3RDO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFBQSxJQUVRLGlCQUFpQixXQUEyQjtBQUNsRCxhQUFPLFFBQVEsU0FBUztBQUFBLElBQzFCO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLElBT1EsY0FBb0I7QUFDMUIsVUFBSSxLQUFLLFNBQVMsT0FBTyxZQUFZLEVBQUc7QUFDeEMsWUFBTSxNQUFNLEtBQUssU0FBUyxhQUFhLGNBQWMsS0FBSyxHQUFHO0FBQzdELFVBQUksQ0FBQyxJQUFLO0FBRVYsWUFBTSxNQUFNLElBQUksV0FBVztBQUMzQixVQUFJLFVBQVUsR0FBRyxHQUFHLEtBQUssR0FBRztBQUU1QixZQUFNLGtCQUFrQixDQUN0QixHQUNBLEdBQ0EsR0FDQSxHQUNBLEdBQ0EsTUFDQSxRQUNBLFVBQ0c7QUFDSCxZQUFJLFVBQVU7QUFDZCxZQUFJLE9BQU8sSUFBSSxHQUFHLENBQUM7QUFDbkIsWUFBSSxPQUFPLElBQUksSUFBSSxHQUFHLENBQUM7QUFDdkIsWUFBSSxpQkFBaUIsSUFBSSxHQUFHLEdBQUcsSUFBSSxHQUFHLElBQUksQ0FBQztBQUMzQyxZQUFJLE9BQU8sSUFBSSxHQUFHLElBQUksSUFBSSxDQUFDO0FBQzNCLFlBQUksaUJBQWlCLElBQUksR0FBRyxJQUFJLEdBQUcsSUFBSSxJQUFJLEdBQUcsSUFBSSxDQUFDO0FBQ25ELFlBQUksT0FBTyxJQUFJLEdBQUcsSUFBSSxDQUFDO0FBQ3ZCLFlBQUksaUJBQWlCLEdBQUcsSUFBSSxHQUFHLEdBQUcsSUFBSSxJQUFJLENBQUM7QUFDM0MsWUFBSSxPQUFPLEdBQUcsSUFBSSxDQUFDO0FBQ25CLFlBQUksaUJBQWlCLEdBQUcsR0FBRyxJQUFJLEdBQUcsQ0FBQztBQUNuQyxZQUFJLFVBQVU7QUFDZCxZQUFJLFlBQVk7QUFDaEIsWUFBSSxLQUFLO0FBQ1QsWUFBSSxZQUFZO0FBQ2hCLFlBQUksY0FBYztBQUNsQixZQUFJLE9BQU87QUFBQSxNQUNiO0FBR0EsWUFBTSxXQUE4RDtBQUFBLFFBQ2xFLEVBQUUsTUFBTSxnQkFBZ0IsT0FBTyxXQUFXLEdBQUcsRUFBRTtBQUFBLFFBQy9DLEVBQUUsTUFBTSxjQUFjLE9BQU8sV0FBVyxHQUFHLElBQUk7QUFBQSxRQUMvQyxFQUFFLE1BQU0sYUFBYSxPQUFPLFdBQVcsR0FBRyxJQUFJO0FBQUEsTUFDaEQ7QUFDQSxpQkFBVyxNQUFNLFVBQVU7QUFDekIsY0FBTSxLQUFLLEdBQUcsSUFBSTtBQUNsQixjQUFNLEtBQUs7QUFDWCxZQUFJLFVBQVU7QUFDZCxZQUFJLElBQUksSUFBSSxJQUFJLElBQUksR0FBRyxLQUFLLEtBQUssQ0FBQztBQUNsQyxZQUFJLFlBQVk7QUFDaEIsWUFBSSxLQUFLO0FBQ1QsWUFBSSxZQUFZO0FBQ2hCLFlBQUksY0FBYyxHQUFHO0FBQ3JCLFlBQUksT0FBTztBQUNYLFlBQUksSUFBSSxHQUFHLE1BQU0sR0FBRyxHQUFHLEdBQUcsR0FBRyxLQUFLLEdBQUc7QUFBQSxNQUN2QztBQUdBLHNCQUFnQixLQUFLLElBQUksS0FBSyxJQUFJLEdBQUcseUJBQXlCLFdBQVcsR0FBRztBQUM1RSxVQUFJLElBQUksYUFBYSxHQUFHLEtBQUssR0FBRyxLQUFLLEVBQUU7QUFHdkMsc0JBQWdCLEdBQUcsS0FBSyxLQUFLLElBQUksSUFBSSw2QkFBNkIsV0FBVyxHQUFHO0FBQ2hGLFVBQUksSUFBSSxhQUFhLEdBQUcsR0FBRyxLQUFLLEtBQUssRUFBRTtBQUd2QyxzQkFBZ0IsR0FBRyxLQUFLLEtBQUssSUFBSSxJQUFJLDBCQUEwQixXQUFXLEdBQUc7QUFDN0UsVUFBSSxJQUFJLGdCQUFnQixHQUFHLEdBQUcsS0FBSyxLQUFLLEVBQUU7QUFFMUMsVUFBSSxRQUFRO0FBQUEsSUFDZDtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxJQU9RLGNBQWMsT0FBcUI7QUFDekMsVUFBSTtBQUNKLFVBQUksQ0FBQyxLQUFLLFNBQVMsT0FBTyxjQUFjLEdBQUc7QUFDekMsb0JBQVksS0FBSyxTQUFTLGFBQWEsZ0JBQWdCLFlBQVksVUFBVTtBQUM3RSxZQUFJLENBQUMsVUFBVztBQUNoQixpQkFBUyxPQUFPLEdBQUcsT0FBTyxpQkFBaUIsUUFBUTtBQUNqRCxnQkFBTSxTQUFTLE9BQU87QUFDdEIsZ0JBQU0sU0FBUyxLQUFLLE1BQU0sT0FBTyxVQUFVO0FBQzNDLGdCQUFNLEtBQUssU0FBUyxXQUFXO0FBQy9CLGdCQUFNLEtBQUssU0FBUyxXQUFXO0FBQy9CLG9CQUFVLElBQUksS0FBSyxpQkFBaUIsSUFBSSxHQUFHLEdBQUcsSUFBSSxJQUFJLFFBQVEsTUFBTTtBQUFBLFFBQ3RFO0FBQUEsTUFDRixPQUFPO0FBQ0wsb0JBQVksS0FBSyxTQUFTLElBQUksY0FBYztBQUFBLE1BQzlDO0FBQ0EsVUFBSSxDQUFDLFVBQVc7QUFFaEIsWUFBTSxNQUFNLFVBQVUsV0FBVztBQUNqQyxVQUFJLFVBQVUsR0FBRyxHQUFHLFlBQVksVUFBVTtBQUUxQyxZQUFNLFVBQVUsS0FBSyxTQUFTLElBQUksZUFBZSxFQUFFLGVBQWU7QUFDbEUsWUFBTSxRQUFRLENBQUMsS0FBSyxJQUFJLEVBQUU7QUFDMUIsWUFBTSxPQUFPO0FBQ2IsWUFBTSxVQUFVLFNBQVM7QUFDekIsWUFBTSxTQUFTLFVBQVU7QUFFekIsVUFBSSxZQUFZO0FBQ2hCLFVBQUksZUFBZTtBQUVuQixZQUFNLGNBQWMsS0FBSyxJQUFJLGlCQUFpQixNQUFNLE1BQU07QUFDMUQsZUFBUyxNQUFNLEdBQUcsTUFBTSxhQUFhLE9BQU87QUFDMUMsY0FBTSxPQUFPLE1BQU0sR0FBRztBQUN0QixjQUFNLFNBQVMsTUFBTTtBQUNyQixjQUFNLFNBQVMsS0FBSyxNQUFNLE1BQU0sVUFBVTtBQUMxQyxjQUFNLEtBQUssU0FBUyxXQUFXO0FBQy9CLGNBQU0sS0FBSyxTQUFTLFdBQVc7QUFHL0IsWUFBSSxZQUFZO0FBQ2hCLFlBQUksU0FBUyxLQUFLLFdBQVcsS0FBSyxXQUFXLFFBQVEsTUFBTTtBQUczRCxZQUFJLFVBQVUsU0FBUyxJQUFJLElBQUksS0FBSyxLQUFLLElBQUksSUFBSSxRQUFRLE1BQU07QUFHL0QsWUFBSSxZQUFZO0FBQ2hCLFlBQUksU0FBUyxLQUFLLElBQUksS0FBSyxJQUFJLFNBQVMsSUFBSSxTQUFTLEVBQUU7QUFHdkQsY0FBTSxPQUFPLEtBQUs7QUFDbEIsaUJBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGdCQUFNLFFBQVEsTUFBTSxLQUFLLEtBQUssQ0FBQyxLQUFLLEVBQUU7QUFDdEMsZ0JBQU0sUUFBUSxNQUFNO0FBQ3BCLGNBQUksVUFBVSxFQUFHO0FBRWpCLGdCQUFNLFdBQVcsU0FBUyxJQUFJLEtBQUs7QUFDbkMsY0FBSSxPQUFPLE9BQU8sUUFBUTtBQUUxQixnQkFBTSxPQUFPLEtBQUssSUFBSSxJQUFJLFNBQVMsS0FBSyxJQUFJLEdBQUcsS0FBSyxDQUFDO0FBQ3JELGdCQUFNLFNBQVMsT0FBTyxPQUFPO0FBRTdCLG1CQUFTLElBQUksR0FBRyxJQUFJLE9BQU8sS0FBSztBQUM5QixrQkFBTSxLQUFLLE1BQU0sQ0FBQztBQUNsQixrQkFBTSxLQUFLLEtBQUssTUFBTSxDQUFDO0FBQ3ZCLGtCQUFNLEtBQUssS0FBSyxTQUFTLElBQUk7QUFFN0IsZ0JBQUksWUFBWTtBQUNoQixnQkFBSSxTQUFTLElBQUksS0FBSyxHQUFHLEtBQUssQ0FBQztBQUUvQixnQkFBSSxZQUFZO0FBQ2hCLGdCQUFJLFNBQVMsSUFBSSxJQUFJLEVBQUU7QUFBQSxVQUN6QjtBQUFBLFFBQ0Y7QUFBQSxNQUNGO0FBRUEsZ0JBQVUsUUFBUTtBQUFBLElBQ3BCO0FBQUEsSUFFUSx3QkFBOEI7QUFDcEMsZUFBUyxJQUFJLEdBQUcsSUFBSSxvQkFBb0IsUUFBUSxLQUFLO0FBQ25ELGNBQU0sTUFBTSxLQUFLLElBQ2QsTUFBTSxHQUFHLEdBQUcsZ0JBQWdCLEtBQUssaUJBQWlCLENBQUMsQ0FBQyxFQUNwRCxTQUFTLENBQUMsRUFDVixTQUFTLElBQUk7QUFDaEIsYUFBSyxXQUFXLEtBQUssR0FBRztBQUFBLE1BQzFCO0FBQUEsSUFDRjtBQUFBLElBRVEsbUJBQXlCO0FBQy9CLFlBQU0sT0FBd0Y7QUFBQSxRQUM1RixFQUFFLElBQUksV0FBVyxLQUFLLGVBQWUsV0FBVyxlQUFlO0FBQUEsUUFDL0QsRUFBRSxJQUFJLFNBQVMsS0FBSyxhQUFhLFdBQVcsYUFBYTtBQUFBLFFBQ3pELEVBQUUsSUFBSSxRQUFRLEtBQUssWUFBWSxXQUFXLFlBQVk7QUFBQSxNQUN4RDtBQUVBLGlCQUFXLE9BQU8sTUFBTTtBQUN0QixjQUFNLElBQUksS0FBSyxhQUFhLElBQUksRUFBRTtBQUNsQyxjQUFNLFlBQVksS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDLEVBQUUsU0FBUyxFQUFFO0FBRXRELGNBQU0sT0FBTyxLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsY0FBYyxJQUFJLFNBQVMsRUFBRSxVQUFVLEtBQUssR0FBRztBQUNqRixjQUFNLFdBQVcsS0FBSyxJQUFJLE9BQU8sR0FBRyxHQUFHLElBQUksS0FBSyxDQUFDLEVBQUUsVUFBVSxLQUFLLEdBQUc7QUFFckUsY0FBTSxZQUFZLEtBQUssSUFBSSxNQUFNLEdBQUcsSUFBSSxjQUFjLFdBQVcsRUFBRSxVQUFVLEtBQUssR0FBRztBQUVyRixjQUFNLFdBQVcsS0FBSyxJQUNuQixLQUFLLEdBQUcsSUFBSSxFQUFFLFdBQVc7QUFBQSxVQUN4QixZQUFZO0FBQUEsVUFDWixVQUFVO0FBQUEsVUFDVixXQUFXO0FBQUEsVUFDWCxPQUFPO0FBQUEsUUFDVCxDQUFDLEVBQ0EsVUFBVSxLQUFLLEdBQUc7QUFFckIsY0FBTSxZQUFZLEtBQUssSUFDcEIsS0FBSyxJQUFJLEtBQUssV0FBTTtBQUFBLFVBQ25CLFlBQVk7QUFBQSxVQUNaLFVBQVU7QUFBQSxVQUNWLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxVQUNQLGlCQUFpQixFQUFFO0FBQUEsVUFDbkIsU0FBUyxFQUFFLEdBQUcsR0FBRyxHQUFHLEVBQUU7QUFBQSxRQUN4QixDQUFDLEVBQ0EsVUFBVSxLQUFLLEdBQUc7QUFHckIsY0FBTSxrQkFBa0IsS0FBSyxJQUFJLFVBQVUsR0FBRyxHQUFHLEVBQUUsU0FBUyxFQUFFLEVBQUUsU0FBUyxDQUFDLEVBQUUsV0FBVyxLQUFLO0FBQzVGLGNBQU0sV0FBVyxLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsY0FBYyxXQUFXLEVBQUUsVUFBVSxLQUFLLEdBQUc7QUFDbkYsY0FBTSxhQUFhLEtBQUssSUFDckIsS0FBSyxHQUFHLEdBQUcsSUFBSTtBQUFBLFVBQ2QsWUFBWTtBQUFBLFVBQ1osVUFBVTtBQUFBLFVBQ1YsV0FBVztBQUFBLFVBQ1gsT0FBTztBQUFBLFFBQ1QsQ0FBQyxFQUNBLFVBQVUsS0FBSyxHQUFHO0FBQ3JCLHdCQUFnQixJQUFJLENBQUMsVUFBVSxVQUFVLENBQUM7QUFFMUMsa0JBQVUsSUFBSSxDQUFDLE1BQU0sVUFBVSxXQUFXLFVBQVUsV0FBVyxlQUFlLENBQUM7QUFFL0UsYUFBSyxXQUFXLElBQUksRUFBRSxJQUFJO0FBQUEsVUFDeEIsSUFBSSxJQUFJO0FBQUEsVUFDUjtBQUFBLFVBQ0E7QUFBQSxVQUNBO0FBQUEsVUFDQTtBQUFBLFVBQ0E7QUFBQSxVQUNBO0FBQUEsVUFDQTtBQUFBLFVBQ0E7QUFBQSxVQUNBO0FBQUEsVUFDQSxPQUFPO0FBQUEsVUFDUCxPQUFPO0FBQUEsUUFDVDtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxvQkFBMEI7QUFDaEMsV0FBSyx1QkFBdUIsS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDLEVBQUUsU0FBUyxFQUFFO0FBQ2hFLFdBQUssZ0JBQWdCLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxjQUFjLGNBQWMsRUFBRSxVQUFVLEtBQUssR0FBRztBQUUxRixXQUFLLGtCQUFrQixLQUFLLElBQ3pCLEtBQUssR0FBRyxJQUFJLG1DQUFVO0FBQUEsUUFDckIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsS0FBSyxHQUFHO0FBRXJCLFdBQUssbUJBQW1CLEtBQUssSUFDMUIsS0FBSyxHQUFHLElBQUksOEZBQW1CO0FBQUEsUUFDOUIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsS0FBSyxHQUFHO0FBQ3JCLFdBQUssc0JBQXNCO0FBRTNCLFdBQUsscUJBQXFCLElBQUksQ0FBQyxLQUFLLGVBQWUsS0FBSyxpQkFBaUIsS0FBSyxnQkFBZ0IsQ0FBQztBQUFBLElBQ2pHO0FBQUEsSUFFUSxzQkFBc0IsU0FBd0I7QUFDcEQsaUJBQVcsTUFBTSxDQUFDLFdBQVcsU0FBUyxNQUFNLEdBQVk7QUFDdEQsYUFBSyxXQUFXLEVBQUUsR0FBRyxVQUFVLFdBQVcsT0FBTztBQUFBLE1BQ25EO0FBQ0EsV0FBSyxzQkFBc0IsV0FBVyxPQUFPO0FBQzdDLGlCQUFXLE1BQU0sS0FBSyxZQUFZO0FBQ2hDLFdBQUcsV0FBVyxDQUFDLFdBQVcsS0FBSyxlQUFlLE9BQU87QUFBQSxNQUN2RDtBQUFBLElBQ0Y7QUFBQSxJQUVRLGlCQUF1QjtBQUM3QixpQkFBVyxNQUFNLEtBQUssV0FBVztBQUMvQixXQUFHLFNBQVM7QUFDWixXQUFHLE9BQU8sV0FBVyxLQUFLO0FBQUEsTUFDNUI7QUFDQSxpQkFBVyxNQUFNLENBQUMsVUFBVSxXQUFXLFNBQVMsTUFBTSxHQUFzQjtBQUMxRSxjQUFNLElBQUksS0FBSyxTQUFTLEVBQUU7QUFDMUIsWUFBSSxHQUFHO0FBQ0wsZUFBSyxPQUFPLGFBQWEsQ0FBQztBQUMxQixZQUFFLFdBQVcsS0FBSztBQUFBLFFBQ3BCO0FBQUEsTUFDRjtBQUNBLGlCQUFXLEtBQUssS0FBSyxhQUFhO0FBQ2hDLGFBQUssT0FBTyxhQUFhLENBQUM7QUFDMUIsVUFBRSxXQUFXLEtBQUs7QUFBQSxNQUNwQjtBQUFBLElBQ0Y7QUFBQSxJQUVPLFdBQVcsWUFBOEI7QUFDOUMsV0FBSyxhQUFhO0FBQ2xCLFdBQUssYUFBYTtBQUNsQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxTQUFTO0FBQ2QsV0FBSyxhQUFhO0FBQ2xCLFdBQUssY0FBYztBQUNuQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxvQkFBb0I7QUFDekIsV0FBSyxXQUFXLENBQUM7QUFFakIsV0FBSyxPQUFPLE9BQU87QUFDbkIsV0FBSyxNQUFNLFNBQVM7QUFDcEIsV0FBSyxNQUFNLFVBQVU7QUFDckIsV0FBSyxlQUFlO0FBR3BCLFdBQUssaUJBQWlCO0FBQ3RCLFdBQUssa0JBQWtCO0FBQ3ZCLGlCQUFXLE1BQU0sQ0FBQyxXQUFXLFNBQVMsTUFBTSxHQUFZO0FBQ3RELGFBQUssaUJBQWlCLElBQUksR0FBRyxDQUFDO0FBQzlCLGNBQU0sSUFBSSxLQUFLLFdBQVcsRUFBRTtBQUM1QixZQUFJLEdBQUc7QUFDTCxlQUFLLE9BQU8sYUFBYSxFQUFFLGVBQWU7QUFDMUMsWUFBRSxnQkFBZ0IsU0FBUyxDQUFDLEVBQUUsV0FBVyxLQUFLO0FBQUEsUUFDaEQ7QUFBQSxNQUNGO0FBR0EsaUJBQVcsS0FBSyxLQUFLLE9BQU87QUFDMUIsYUFBSyxPQUFPLGFBQWEsRUFBRSxNQUFNO0FBQ2pDLFVBQUUsT0FBTyxRQUFRO0FBQUEsTUFDbkI7QUFDQSxXQUFLLFFBQVEsQ0FBQztBQUdkLFlBQU0sZ0JBQWdCLGNBQUFBLFFBQU8sTUFBTSxNQUFNLFFBQVEsQ0FBQyxHQUFHLGNBQWMsQ0FBQyxFQUFFLE1BQU0sR0FBRyxlQUFlO0FBQzlGLFdBQUssY0FBYyxhQUFhO0FBQ2hDLFdBQUssZUFBZSxjQUFBQSxRQUFPLE1BQU0sTUFBTSxRQUFRLENBQUMsR0FBRyxhQUFhLENBQUM7QUFHakUsZUFBUyxJQUFJLEdBQUcsSUFBSSxjQUFjLFFBQVEsS0FBSztBQUM3QyxjQUFNLE9BQU8sY0FBYyxDQUFDO0FBQzVCLGNBQU0sU0FBUyxLQUFLLElBQ2pCLE1BQU0sR0FBRyxHQUFHLGdCQUFnQixLQUFLLGlCQUFpQixDQUFDLENBQUMsRUFDcEQsVUFBVSxLQUFLLEdBQUcsRUFDbEIsU0FBUyxFQUFFO0FBRWQsZUFBTyxlQUFlLEVBQUUsZUFBZSxLQUFLLENBQUM7QUFDN0MsY0FBTSxhQUF5QjtBQUFBLFVBQzdCO0FBQUEsVUFDQSxXQUFXO0FBQUEsVUFDWDtBQUFBLFVBQ0EsT0FBTztBQUFBLFVBQ1AsU0FBUztBQUFBLFVBQ1QsYUFBYTtBQUFBLFVBQ2IsT0FBTztBQUFBLFVBQ1AsT0FBTztBQUFBLFVBQ1AsV0FBVztBQUFBLFVBQ1gsV0FBVyxjQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLEdBQUc7QUFBQSxRQUMvQztBQUVBLGVBQU8sR0FBRyxlQUFlLE1BQU07QUFDN0IsZUFBSyxnQkFBZ0IsVUFBVTtBQUFBLFFBQ2pDLENBQUM7QUFDRCxlQUFPLEdBQUcsZUFBZSxNQUFNO0FBQzdCLGNBQUksQ0FBQyxXQUFXLFNBQVMsS0FBSyxlQUFlLGFBQWEsS0FBSyxlQUFlLFdBQVc7QUFDdkYsdUJBQVcsVUFBVTtBQUNyQixtQkFBTyxTQUFTLEVBQUU7QUFBQSxVQUNwQjtBQUFBLFFBQ0YsQ0FBQztBQUNELGVBQU8sR0FBRyxjQUFjLE1BQU07QUFDNUIsY0FBSSxDQUFDLFdBQVcsT0FBTztBQUNyQix1QkFBVyxVQUFVO0FBQ3JCLG1CQUFPLFNBQVMsRUFBRTtBQUFBLFVBQ3BCO0FBQUEsUUFDRixDQUFDO0FBRUQsYUFBSyxNQUFNLEtBQUssVUFBVTtBQUFBLE1BQzVCO0FBRUEsV0FBSyxzQkFBc0IsSUFBSTtBQUMvQixXQUFLLE9BQU8sS0FBSyxNQUFNLE9BQU8sS0FBSyxNQUFNLE1BQU07QUFHL0MsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLE1BQU0sUUFBUSxLQUFLO0FBQzFDLGNBQU0sT0FBTyxLQUFLLE1BQU0sQ0FBQztBQUN6QixhQUFLLE9BQU8sU0FBUyxDQUFDO0FBQ3RCLGFBQUssT0FBTyxTQUFTLEtBQUssWUFBWSxJQUFJO0FBQzFDLGFBQUssT0FBTyxJQUFJO0FBQUEsVUFDZCxTQUFTLEtBQUs7QUFBQSxVQUNkLE9BQU87QUFBQSxVQUNQLFFBQVEsS0FBSztBQUFBLFVBQ2IsUUFBUSxLQUFLO0FBQUEsVUFDYixVQUFVO0FBQUEsVUFDVixPQUFPLElBQUk7QUFBQSxVQUNYLE1BQU07QUFBQSxRQUNSLENBQUM7QUFBQSxNQUNIO0FBRUEsV0FBSyxRQUFRLGVBQWUsU0FBUztBQUNyQyxXQUFLLFFBQVEsWUFBWSxpQkFBaUIsaUJBQWlCLEtBQUssVUFBVTtBQUMxRSxXQUFLLFFBQVEsaUJBQWlCLDRCQUFRLElBQUksc0VBQWUsa0ZBQWlCLEtBQUs7QUFDL0UsV0FBSyxNQUFNLGVBQWU7QUFBQSxJQUM1QjtBQUFBLElBRU8sZ0JBQXNCO0FBQzNCLFdBQUssT0FBTyxPQUFPO0FBQ25CLFdBQUssYUFBYTtBQUNsQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxjQUFjO0FBQ25CLFdBQUssZUFBZTtBQUVwQixpQkFBVyxLQUFLLEtBQUssT0FBTztBQUMxQixhQUFLLE9BQU8sYUFBYSxFQUFFLE1BQU07QUFDakMsVUFBRSxPQUFPLFFBQVE7QUFBQSxNQUNuQjtBQUNBLFdBQUssUUFBUSxDQUFDO0FBR2QsV0FBSyxzQkFBc0IsS0FBSztBQUNoQyxXQUFLLE9BQU8sS0FBSyxNQUFNLE9BQU8sS0FBSyxNQUFNLE1BQU07QUFDL0MsV0FBSyxRQUFRLGVBQWUsT0FBTztBQUFBLElBQ3JDO0FBQUEsSUFFTyxVQUFVLEdBQWtCO0FBQ2pDLFdBQUssU0FBUztBQUFBLElBQ2hCO0FBQUEsSUFFTyxXQUE0QjtBQUNqQyxVQUFJLFlBQVk7QUFDaEIsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLE1BQU0sUUFBUSxLQUFLO0FBQzFDLFlBQUksQ0FBQyxLQUFLLE1BQU0sQ0FBQyxFQUFFLE1BQU87QUFBQSxNQUM1QjtBQUNBLGFBQU87QUFBQSxRQUNMLFFBQVEsS0FBSztBQUFBLFFBQ2IsWUFBWSxLQUFLO0FBQUEsUUFDakIsT0FBTyxLQUFLLGNBQWMsUUFBUSxTQUFTO0FBQUEsUUFDM0MsT0FBTztBQUFBLFFBQ1AsZ0JBQWdCO0FBQUEsUUFDaEIsWUFBWSxLQUFLO0FBQUEsUUFDakIsWUFBWTtBQUFBLFFBQ1osZUFBZSxLQUFLLGFBQWEsTUFBTTtBQUFBLFFBQ3ZDLFlBQVksS0FBSztBQUFBLFFBQ2pCLFFBQVE7QUFBQSxVQUNOLFFBQVEsS0FBSyxjQUFjLFFBQVEsU0FBUztBQUFBLFVBQzVDLFNBQVMsS0FBSyxjQUFjLFNBQVMsU0FBUztBQUFBLFVBQzlDLE9BQU8sS0FBSyxjQUFjLE9BQU8sU0FBUztBQUFBLFVBQzFDLE1BQU0sS0FBSyxjQUFjLE1BQU0sU0FBUztBQUFBLFFBQzFDO0FBQUEsUUFDQSxRQUFRO0FBQUEsVUFDTixPQUFPLEtBQUssY0FBYyxRQUFRLFNBQVM7QUFBQSxVQUMzQyxPQUFPLEtBQUssY0FBYyxRQUFRLFNBQVM7QUFBQSxVQUMzQyxhQUFhLFFBQVEsS0FBSyxjQUFjLFFBQVEsZUFBZSxHQUFHLFFBQVEsQ0FBQyxDQUFDO0FBQUEsUUFDOUU7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRU8sZUFBZSxJQUFrQjtBQUN0QyxVQUFJLEtBQUssT0FBUTtBQUVqQixZQUFNLFlBQVksS0FBSyxlQUFlO0FBQ3RDLFlBQU0sSUFBSSxLQUFLLE1BQU07QUFDckIsWUFBTSxJQUFJLEtBQUssTUFBTTtBQUdyQixVQUFJLFVBQVU7QUFDZCxVQUFJLGVBQWU7QUFDbkIsVUFBSSxDQUFDLFdBQVc7QUFDZCxhQUFLLGdCQUFnQjtBQUNyQixZQUFJLEtBQUssZUFBZSxJQUFJLElBQUk7QUFDOUIseUJBQWU7QUFBQSxRQUNqQixPQUFPO0FBQ0wsb0JBQVUsS0FBSztBQUNmLGVBQUssZUFBZTtBQUFBLFFBQ3RCO0FBQUEsTUFDRjtBQUVBLFVBQUksY0FBYztBQUNoQixpQkFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLE9BQU8sUUFBUSxLQUFLO0FBQzNDLGdCQUFNLElBQUksS0FBSyxPQUFPLENBQUM7QUFDdkIsWUFBRSxhQUFhLFVBQVU7QUFDekIsWUFBRSxPQUFPLE1BQU0sRUFBRSxLQUFLLEtBQUssSUFBSSxFQUFFLFNBQVMsSUFBSSxFQUFFLFdBQVc7QUFDM0QsWUFBRSxPQUFPLEtBQUssRUFBRSxLQUFLO0FBQ3JCLFlBQUUsT0FBTyxZQUFZLEVBQUUsT0FBTztBQUM5QixjQUFJLEVBQUUsT0FBTyxJQUFJLElBQUksSUFBSTtBQUN2QixjQUFFLE9BQU8sSUFBSTtBQUNiLGNBQUUsT0FBTyxJQUFJLGNBQUFBLFFBQU8sS0FBSyxRQUFRLEdBQUcsS0FBSyxJQUFJLEtBQUssQ0FBQyxDQUFDO0FBQUEsVUFDdEQ7QUFDQSxjQUFJLEVBQUUsT0FBTyxJQUFJLElBQUssR0FBRSxPQUFPLElBQUksSUFBSTtBQUN2QyxjQUFJLEVBQUUsT0FBTyxJQUFJLElBQUksR0FBSSxHQUFFLE9BQU8sSUFBSTtBQUFBLFFBQ3hDO0FBQUEsTUFDRjtBQUdBLFlBQU0sT0FBTyxLQUFLLElBQUksT0FBTyxFQUFFO0FBQy9CLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxVQUFVLFFBQVEsS0FBSztBQUM5QyxjQUFNLEtBQUssS0FBSyxVQUFVLENBQUM7QUFDM0IsWUFBSSxDQUFDLEdBQUcsT0FBUTtBQUNoQixXQUFHLFFBQVE7QUFDWCxZQUFJLEdBQUcsUUFBUSxHQUFHLFNBQVM7QUFDekIsYUFBRyxTQUFTO0FBQ1osYUFBRyxPQUFPLFdBQVcsS0FBSztBQUMxQjtBQUFBLFFBQ0Y7QUFDQSxjQUFNLElBQUksR0FBRyxPQUFPLEdBQUc7QUFDdkIsV0FBRyxNQUFNO0FBQ1QsV0FBRyxNQUFNO0FBQ1QsV0FBRyxPQUFPLEtBQUssR0FBRyxLQUFLO0FBQ3ZCLFdBQUcsT0FBTyxLQUFLLEdBQUcsS0FBSztBQUN2QixXQUFHLE9BQU8sWUFBWSxHQUFHLE9BQU87QUFDaEMsV0FBRyxPQUFPLFNBQVMsSUFBSSxDQUFDO0FBQ3hCLFdBQUcsT0FBTyxTQUFTLEdBQUcsY0FBYyxJQUFJLE9BQU8sRUFBRTtBQUFBLE1BQ25EO0FBRUEsVUFBSSxDQUFDLFVBQVc7QUFHaEIsWUFBTSxZQUFZLEtBQUssSUFBSSxHQUFHLEtBQUssRUFBRTtBQUNyQyxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssTUFBTSxRQUFRLEtBQUs7QUFDMUMsY0FBTSxPQUFPLEtBQUssTUFBTSxDQUFDO0FBQ3pCLFlBQUksS0FBSyxNQUFPO0FBQ2hCLGNBQU0sU0FBUyxLQUFLLFdBQVcsS0FBSyxlQUFlLFlBQVksSUFBSTtBQUNuRSxZQUFJLEtBQUssZ0JBQWdCLFFBQVE7QUFDL0IsZUFBSyxnQkFBZ0IsU0FBUyxLQUFLLGVBQWU7QUFDbEQsY0FBSSxLQUFLLElBQUksU0FBUyxLQUFLLFdBQVcsSUFBSSxNQUFNO0FBQzlDLGlCQUFLLGNBQWM7QUFBQSxVQUNyQjtBQUNBLGdCQUFNLElBQUksS0FBSyxhQUFhLElBQUksT0FBTyxLQUFLO0FBQzVDLGVBQUssT0FBTyxTQUFTLENBQUM7QUFBQSxRQUN4QjtBQUFBLE1BQ0Y7QUFHQSxZQUFNLE1BQXVCLENBQUMsVUFBVSxXQUFXLFNBQVMsTUFBTTtBQUNsRSxlQUFTLElBQUksR0FBRyxJQUFJLElBQUksUUFBUSxLQUFLO0FBQ25DLGNBQU0sS0FBSyxJQUFJLENBQUM7QUFDaEIsY0FBTSxPQUFPLEtBQUssYUFBYSxFQUFFO0FBQ2pDLFlBQUksS0FBSyxjQUFjLEdBQUc7QUFDeEIsZUFBSyxjQUFjLEtBQUssSUFBSSxHQUFHLEtBQUssY0FBYyxFQUFFO0FBQ3BELGNBQUksT0FBTyxVQUFVO0FBQ25CLGlCQUFLLHdCQUF3QjtBQUFBLFVBQy9CO0FBQUEsUUFDRjtBQUNBLFlBQUksS0FBSyxrQkFBa0IsR0FBRztBQUM1QixlQUFLLG1CQUFtQjtBQUN4QixjQUFJLEtBQUssbUJBQW1CLEtBQUssT0FBTyxVQUFVO0FBQ2hELGlCQUFLLGlCQUFpQixJQUFJLEdBQUcsQ0FBQztBQUFBLFVBQ2hDO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFFQSxVQUFJLEtBQUssZUFBZSxTQUFTO0FBQy9CLGFBQUssY0FBYztBQUNuQixZQUFJLEtBQUssY0FBYyxHQUFHO0FBQ3hCLGVBQUssY0FBYztBQUFBLFFBQ3JCO0FBQUEsTUFDRixXQUFXLEtBQUssZUFBZSxXQUFXO0FBQ3hDLGFBQUssa0JBQWtCO0FBQ3ZCLGFBQUsscUJBQXFCO0FBQzFCLGFBQUssbUJBQW1CO0FBQUEsTUFDMUIsV0FBVyxLQUFLLGVBQWUsWUFBWTtBQUN6QyxhQUFLLGNBQWM7QUFDbkIsWUFBSSxLQUFLLGNBQWMsR0FBRztBQUN4QixjQUFJLEtBQUssY0FBYyxLQUFLLGFBQWEsUUFBUTtBQUMvQyxpQkFBSyxZQUFZO0FBQUEsVUFDbkIsT0FBTztBQUNMLGlCQUFLLGFBQWE7QUFDbEIsaUJBQUssYUFBYTtBQUNsQixpQkFBSyxNQUFNLGVBQWU7QUFDMUIsaUJBQUssUUFBUTtBQUFBLGNBQ1gsVUFBSyxLQUFLLGFBQWEsQ0FBQztBQUFBLGNBQ3hCO0FBQUEsY0FDQTtBQUFBLGNBQ0E7QUFBQSxjQUNBO0FBQUEsWUFDRjtBQUFBLFVBQ0Y7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFBQSxJQUVPLE9BQU8sT0FBZSxPQUFxQjtBQUNoRCxZQUFNLEtBQUssS0FBSyxJQUFJLEtBQUssUUFBUSxHQUFJO0FBQ3JDLFdBQUssZUFBZSxFQUFFO0FBQUEsSUFDeEI7QUFBQSxJQUVRLGdCQUFzQjtBQUM1QixVQUFJLEtBQUssY0FBYyxLQUFLLGFBQWEsUUFBUTtBQUMvQyxhQUFLLFlBQVk7QUFDakI7QUFBQSxNQUNGO0FBRUEsV0FBSyxjQUFjLEtBQUssYUFBYSxLQUFLLFVBQVU7QUFDcEQsV0FBSyxjQUFjO0FBQ25CLFdBQUssYUFBYTtBQUNsQixXQUFLLGlCQUFpQjtBQUN0QixXQUFLLG9CQUFvQjtBQUd6QixXQUFLLGlCQUFpQixLQUFLLFdBQVc7QUFHdEMsV0FBSyxPQUFPLFNBQVMsS0FBSyxZQUFZLGFBQWEsS0FBSyxZQUFZLFlBQVk7QUFDaEYsV0FBSyxxQkFBcUI7QUFBQSxJQUM1QjtBQUFBLElBRVEsaUJBQWlCLE1BQWtCO0FBQ3pDLFlBQU0saUJBQWlCLEtBQUssTUFBTSxPQUFPLENBQUMsTUFBTSxDQUFDLEVBQUUsS0FBSyxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsSUFBSTtBQUMzRSxZQUFNLHFCQUFxQiwwQkFBMEIsTUFBTSxjQUFjO0FBQ3pFLFlBQU0sa0JBQWtCLHFCQUFxQjtBQUM3QyxZQUFNLGlCQUFpQixLQUFLLFlBQVksU0FBUztBQUVqRCxZQUFNLFNBQWtELENBQUMsV0FBVyxTQUFTLE1BQU07QUFDbkYsV0FBSyxXQUFXLE9BQU8sSUFBSSxDQUFDLE9BQU87QUFDakMsY0FBTSxZQUFZLE9BQU8sVUFBVSxNQUFNLE9BQU8sWUFBWSxPQUFPO0FBQ25FLFlBQUk7QUFDSixZQUFJO0FBRUosWUFBSSxLQUFLLGVBQWUsUUFBUTtBQUM5QiwyQkFBaUIsaUJBQWlCLGNBQUFBLFFBQU8sS0FBSyxhQUFhLEtBQUssR0FBRyxJQUFJO0FBQ3ZFLHVCQUFhO0FBQUEsUUFDZixXQUFXLEtBQUssZUFBZSxVQUFVO0FBQ3ZDLDJCQUFpQixLQUFLLElBQUksS0FBSyxrQkFBa0IsY0FBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxDQUFHLElBQUksU0FBUztBQUNoRyx1QkFBYTtBQUFBLFFBQ2YsT0FBTztBQUNMLGdCQUFNLGNBQWMsT0FBTyxXQUFXLEtBQUssT0FBTyxJQUFJLE1BQU0sUUFBUTtBQUNwRSwyQkFBaUIsS0FBSztBQUFBLFlBQ3BCO0FBQUEsWUFDQSxrQkFBa0IsY0FBYyxjQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUksSUFBSTtBQUFBLFVBQ3pFO0FBQ0EsdUJBQWE7QUFBQSxRQUNmO0FBRUEsY0FBTSxXQUFXLGVBQWUsU0FBUyxLQUFLLEtBQUssT0FBTyxJQUFJO0FBQzlELGNBQU0sY0FBYyxXQUNoQixLQUFLLElBQUksS0FBSyxpQkFBaUIsY0FBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJLENBQUMsSUFDbkU7QUFFSixlQUFPO0FBQUEsVUFDTDtBQUFBLFVBQ0E7QUFBQSxVQUNBO0FBQUEsVUFDQTtBQUFBLFVBQ0EsaUJBQWlCO0FBQUEsUUFDbkI7QUFBQSxNQUNGLENBQUM7QUFBQSxJQUNIO0FBQUEsSUFFUSx1QkFBNkI7QUFDbkMsVUFBSSxDQUFDLEtBQUssWUFBYTtBQUN2QixZQUFNLFVBQVUsR0FBRyxLQUFLLFlBQVksV0FBVyxTQUFJLEtBQUssWUFBWSxZQUFZO0FBQ2hGLFlBQU0sZ0JBQWdCLEtBQUssSUFBSSxRQUFRLFFBQVEsS0FBSyxJQUFJLEdBQUcsS0FBSyxNQUFNLEtBQUssaUJBQWlCLGFBQWEsSUFBSSxDQUFDLENBQUM7QUFFL0csVUFBSSxrQkFBa0IsS0FBSyxrQkFBbUI7QUFDOUMsV0FBSyxvQkFBb0I7QUFFekIsWUFBTSxVQUFVLFFBQVEsTUFBTSxHQUFHLGFBQWE7QUFDOUMsWUFBTSxPQUFPLEtBQUssWUFBWSxTQUFTO0FBRXZDLFVBQUksZUFBZTtBQUNuQixVQUFJLFdBQVc7QUFDZixVQUFJLEtBQUssZUFBZSxRQUFRO0FBQzlCLHVCQUFlLFFBQVEsTUFBTSxHQUFHLEtBQUssSUFBSSxNQUFNLFFBQVEsTUFBTSxDQUFDO0FBQzlELG1CQUFXLFFBQVEsTUFBTSxhQUFhLE1BQU07QUFBQSxNQUM5QztBQUVBLFlBQU0sTUFDSixLQUFLLGVBQWUsU0FDaEIsdUNBQVMsS0FBSyxZQUFZLFFBQVEsaUJBQU8sS0FBSyxZQUFZLElBQUksS0FDOUQsMkJBQU8sS0FBSyxZQUFZLElBQUk7QUFFbEMsV0FBSyxRQUFRO0FBQUEsUUFDWCxVQUFLLEtBQUssVUFBVTtBQUFBLFFBQ3BCO0FBQUEsUUFDQTtBQUFBLFFBQ0E7QUFBQSxRQUNBO0FBQUEsUUFDQSxLQUFLLFlBQVk7QUFBQSxRQUNqQixFQUFFLE1BQU0sS0FBSyxZQUFZLE1BQU0sU0FBUyxLQUFLLFlBQVksYUFBYSxVQUFVLEtBQUssWUFBWSxTQUFTO0FBQUEsTUFDNUc7QUFBQSxJQUNGO0FBQUEsSUFFUSxxQkFBMkI7QUFDakMsVUFBSSxDQUFDLEtBQUssWUFBYTtBQUN2QixlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssU0FBUyxRQUFRLEtBQUs7QUFDN0MsY0FBTSxPQUFPLEtBQUssU0FBUyxDQUFDO0FBQzVCLGNBQU0sT0FBTyxLQUFLLGFBQWEsS0FBSyxFQUFFO0FBQ3RDLFlBQUksS0FBSyxjQUFjLEVBQUc7QUFFMUIsWUFBSSxLQUFLLFlBQVksQ0FBQyxLQUFLLG1CQUFtQixLQUFLLGtCQUFrQixLQUFLLGFBQWE7QUFDckYsZUFBSyxrQkFBa0I7QUFDdkIsZ0JBQU0sYUFBYSxLQUFLLE1BQU0sT0FBTyxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxLQUFLLE9BQU8sS0FBSyxZQUFhLEVBQUU7QUFDMUYsY0FBSSxXQUFXLFNBQVMsR0FBRztBQUN6QixrQkFBTSxRQUFRLGNBQUFBLFFBQU8sTUFBTSxNQUFNLFVBQVUsVUFBVTtBQUNyRCxpQkFBSyxZQUFZLEtBQUssSUFBSSxLQUFLO0FBQy9CO0FBQUEsVUFDRjtBQUFBLFFBQ0Y7QUFFQSxZQUFJLEtBQUssa0JBQWtCLEtBQUssZ0JBQWdCO0FBQzlDLGdCQUFNLGFBQWEsS0FBSyxNQUFNLEtBQUssQ0FBQyxNQUFNLENBQUMsRUFBRSxTQUFTLEVBQUUsS0FBSyxPQUFPLEtBQUssWUFBYSxFQUFFO0FBQ3hGLGNBQUksWUFBWTtBQUNkLGlCQUFLLFlBQVksS0FBSyxJQUFJLFVBQVU7QUFDcEM7QUFBQSxVQUNGO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxnQkFBZ0IsTUFBd0I7QUFDOUMsVUFBSSxLQUFLLGVBQWUsYUFBYSxLQUFLLGVBQWUsYUFBYSxLQUFLLFNBQVMsQ0FBQyxLQUFLLGFBQWE7QUFDckc7QUFBQSxNQUNGO0FBQ0EsVUFBSSxLQUFLLGFBQWEsT0FBTyxjQUFjLEdBQUc7QUFDNUMsYUFBSyxZQUFZLEtBQUssc0JBQXNCLEtBQUssYUFBYSxHQUFHLENBQUM7QUFDbEU7QUFBQSxNQUNGO0FBRUEsVUFBSSxLQUFLLEtBQUssT0FBTyxLQUFLLFlBQVksSUFBSTtBQUN4QyxhQUFLLFlBQVksVUFBVSxJQUFJO0FBQUEsTUFDakMsT0FBTztBQUNMLGFBQUssWUFBWSxVQUFVLElBQUk7QUFBQSxNQUNqQztBQUFBLElBQ0Y7QUFBQSxJQUVRLG9CQUFvQixHQUFXLEdBQVcsT0FBZSxRQUF1QjtBQUN0RixVQUFJLEtBQUssWUFBWSxXQUFXLEVBQUc7QUFDbkMsWUFBTSxNQUFNLEtBQUssWUFBWSxLQUFLLGdCQUFnQixLQUFLLFlBQVksTUFBTTtBQUN6RSxXQUFLLGlCQUFpQixLQUFLLGdCQUFnQixLQUFLLEtBQUssWUFBWTtBQUVqRSxXQUFLLE9BQU8sYUFBYSxHQUFHO0FBQzVCLFVBQ0csUUFBUSxLQUFLLEVBQ2IsWUFBWSxHQUFHLENBQUMsRUFDaEIsU0FBUyxDQUFDLEVBQ1YsU0FBUyxDQUFDLEVBQ1YsU0FBUyxTQUFTLGNBQUFBLFFBQU8sS0FBSyxhQUFhLElBQUksQ0FBQyxJQUFJLENBQUMsRUFDckQsbUJBQW1CLFNBQVMsWUFBWSxFQUFFLEVBQzFDLFdBQVcsU0FBUyxFQUFFLEdBQUcsR0FBRyxHQUFHLEVBQUUsSUFBSSxFQUFFLEdBQUcsR0FBRyxHQUFHLEVBQUUsQ0FBQyxFQUNuRCxVQUFVLFNBQVMsWUFBWSxXQUFXLFNBQVMsSUFBSSxDQUFDLEVBQ3hELFlBQVksU0FBUyxTQUFTLE1BQU0sRUFDcEMsV0FBVyxJQUFJO0FBRWxCLFdBQUssT0FBTyxJQUFJO0FBQUEsUUFDZCxTQUFTO0FBQUEsUUFDVCxHQUFHLEtBQUssU0FBUyxLQUFLO0FBQUEsUUFDdEIsT0FBTztBQUFBLFFBQ1AsT0FBTztBQUFBLFFBQ1AsVUFBVSxTQUFTLE1BQU07QUFBQSxRQUN6QixNQUFNO0FBQUEsUUFDTixZQUFZLE1BQU07QUFDaEIsY0FBSSxXQUFXLEtBQUs7QUFBQSxRQUN0QjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFBQSxJQUVRLFlBQVksS0FBb0IsV0FBNkI7QUFDbkUsWUFBTSxPQUFPLEtBQUssYUFBYSxHQUFHO0FBQ2xDLFdBQUssU0FBUztBQUNkLFdBQUssY0FBYztBQUVuQixXQUFLLE1BQU0sVUFBVTtBQUNyQixXQUFLLE1BQU0sU0FBUztBQUNwQixnQkFBVSxVQUFVLEVBQUU7QUFHdEIsV0FBSyxpQkFBaUIsS0FBSyxVQUFVLE9BQU8sVUFBVSxPQUFPLElBQUk7QUFHakUsV0FBSyxZQUFZLFVBQVUsUUFBUSxVQUFVLE9BQU8sQ0FBQztBQUNyRCxXQUFLLG9CQUFvQixVQUFVLE9BQU8sVUFBVSxPQUFPLHlDQUFXLElBQUk7QUFFMUUsVUFBSSxRQUFRLFVBQVU7QUFDcEIsYUFBSyx3QkFBd0I7QUFDN0IsYUFBSyxZQUFZLEtBQUssc0JBQXNCLEtBQUssYUFBYSxHQUFHLENBQUM7QUFDbEUsY0FBTSxVQUFVLGNBQUFBLFFBQU8sTUFBTSxNQUFNLFVBQVUsQ0FBQyxXQUFXLFNBQVMsTUFBTSxDQUFVO0FBQ2xGLGFBQUssaUJBQWlCLFNBQVMsR0FBRyxHQUFHO0FBQUEsTUFDdkMsT0FBTztBQUNMLGFBQUssaUJBQWlCLEtBQUssR0FBRyxHQUFHO0FBQ2pDLGFBQUssY0FBYyxLQUFLLGNBQUFBLFFBQU8sTUFBTSxNQUFNLFVBQVUsS0FBSyxTQUFTLENBQUM7QUFBQSxNQUN0RTtBQUFBLElBQ0Y7QUFBQSxJQUVRLFlBQVksUUFBdUIsTUFBd0I7QUFDakUsVUFBSSxLQUFLLFNBQVMsQ0FBQyxLQUFLLFlBQWE7QUFFckMsV0FBSyxRQUFRO0FBQ2IsV0FBSyxVQUFVO0FBQ2YsV0FBSyxPQUFPLG1CQUFtQjtBQUMvQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxhQUFhO0FBRWxCLFlBQU0sT0FBTyxLQUFLLGFBQWEsTUFBTTtBQUNyQyxXQUFLLFNBQVM7QUFDZCxXQUFLLGtCQUFrQjtBQUV2QixVQUFJLFlBQVk7QUFDaEIsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLE1BQU0sUUFBUSxLQUFLO0FBQzFDLFlBQUksQ0FBQyxLQUFLLE1BQU0sQ0FBQyxFQUFFLE1BQU87QUFBQSxNQUM1QjtBQUNBLFdBQUssUUFBUSxZQUFZLFdBQVcsaUJBQWlCLEtBQUssVUFBVTtBQUdwRSxXQUFLLE1BQU0sVUFBVTtBQUNyQixXQUFLLEtBQUssWUFBWSxJQUFJLE1BQU07QUFDOUIsYUFBSyxNQUFNLFNBQVM7QUFDcEIsWUFBSSxXQUFXLFVBQVU7QUFDdkIsZUFBSyxNQUFNLFlBQVk7QUFDdkIsb0JBQVUsVUFBVSxFQUFFO0FBQUEsUUFDeEIsT0FBTztBQUNMLGVBQUssTUFBTSxZQUFZO0FBQUEsUUFDekI7QUFBQSxNQUNGLENBQUM7QUFHRCxXQUFLLE9BQU8sb0JBQW9CLEtBQUssWUFBWSxjQUFjLEtBQUssV0FBVyxXQUFXLFFBQVE7QUFHbEcsWUFBTSxtQkFDSixXQUFXLFdBQVcsNkRBQWdCLEdBQUcsS0FBSyxJQUFJO0FBQ3BELFdBQUssUUFBUTtBQUFBLFFBQ1g7QUFBQSxRQUNBO0FBQUEsUUFDQSxTQUFJLEtBQUssWUFBWSxLQUFLO0FBQUEsUUFDMUIsMkJBQU8sS0FBSyxZQUFZLElBQUksU0FBSSxLQUFLLFlBQVksSUFBSTtBQUFBLFFBQ3JEO0FBQUEsUUFDQSxLQUFLLFlBQVk7QUFBQSxRQUNqQixFQUFFLE1BQU0sS0FBSyxZQUFZLE1BQU0sU0FBUyxLQUFLLFlBQVksYUFBYSxVQUFVLEtBQUssWUFBWSxTQUFTO0FBQUEsTUFDNUc7QUFHQSxXQUFLLGlCQUFpQixRQUFRLEtBQUssT0FBTyxLQUFLLE9BQU8sS0FBSztBQUczRCxXQUFLLGtCQUFrQixLQUFLLE9BQU8sS0FBSyxPQUFPLFdBQVcsUUFBUTtBQUdsRSxZQUFNLE9BQU8sS0FBSyxxQkFBcUIsTUFBTTtBQUM3QyxXQUFLLE9BQU8sU0FBUyxFQUFFO0FBQ3ZCLFdBQUssT0FBTyxhQUFhLEtBQUssTUFBTTtBQUNwQyxXQUFLLE9BQU8sSUFBSTtBQUFBLFFBQ2QsU0FBUyxLQUFLO0FBQUEsUUFDZCxHQUFHLEtBQUs7QUFBQSxRQUNSLEdBQUcsS0FBSztBQUFBLFFBQ1IsUUFBUSxLQUFLLFlBQVk7QUFBQSxRQUN6QixRQUFRLEtBQUssWUFBWTtBQUFBLFFBQ3pCLE9BQU8sS0FBSyxZQUFZLGNBQUFBLFFBQU8sS0FBSyxRQUFRLEtBQUssRUFBRTtBQUFBLFFBQ25ELE9BQU87QUFBQSxRQUNQLE9BQU87QUFBQSxRQUNQLFVBQVU7QUFBQSxRQUNWLE1BQU07QUFBQSxRQUNOLFlBQVksTUFBTTtBQUNoQixlQUFLLE9BQU8sV0FBVyxLQUFLO0FBQUEsUUFDOUI7QUFBQSxNQUNGLENBQUM7QUFHRCxXQUFLO0FBQUEsUUFDSCxLQUFLO0FBQUEsUUFDTCxLQUFLLFFBQVE7QUFBQSxRQUNiLFdBQVcsV0FBVyw2QkFBUyxHQUFHLEtBQUssU0FBUztBQUFBLFFBQ2hEO0FBQUEsTUFDRjtBQUdBLGlCQUFXLE1BQU0sQ0FBQyxXQUFXLFNBQVMsTUFBTSxHQUFZO0FBQ3RELFlBQUksT0FBTyxRQUFRO0FBQ2pCLGVBQUssaUJBQWlCLElBQUksR0FBRyxJQUFJO0FBQ2pDLGVBQUssY0FBYyxJQUFJLGNBQUFBLFFBQU8sTUFBTSxNQUFNLFVBQVUsS0FBSyxhQUFhLEVBQUUsRUFBRSxRQUFRLENBQUM7QUFBQSxRQUNyRixPQUFPO0FBQ0wsZUFBSyxpQkFBaUIsSUFBSSxHQUFHLEdBQUc7QUFDaEMsY0FBSSxXQUFXLFlBQVksS0FBSyxPQUFPLElBQUksTUFBTTtBQUMvQyxpQkFBSyxjQUFjLElBQUksY0FBQUEsUUFBTyxNQUFNLE1BQU0sVUFBVSxLQUFLLGFBQWEsRUFBRSxFQUFFLFVBQVUsQ0FBQztBQUFBLFVBQ3ZGO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxpQkFBaUIsS0FBb0IsU0FBaUIsU0FBaUIsUUFBdUI7QUFDcEcsWUFBTSxPQUFPLEtBQUssU0FBUyxHQUFHO0FBQzlCLFVBQUksQ0FBQyxLQUFNO0FBRVgsWUFBTSxRQUFRLEtBQUsscUJBQXFCLEdBQUc7QUFDM0MsWUFBTSxXQUFXLEtBQUssTUFBTSxVQUFVLE1BQU0sR0FBRyxVQUFVLE1BQU0sQ0FBQztBQUNoRSxZQUFNLFdBQVcsV0FBVyxLQUFLLEtBQUs7QUFFdEMsV0FBSyxPQUFPLGFBQWEsSUFBSTtBQUM3QixXQUNHLFlBQVksTUFBTSxHQUFHLE1BQU0sQ0FBQyxFQUM1QixZQUFZLFFBQVEsRUFDcEIsU0FBUyxLQUFLLElBQUksTUFBTSxLQUFLLElBQUksTUFBTSxLQUFLLE1BQU0sU0FBUyxJQUFJLENBQUMsQ0FBQyxFQUNqRSxTQUFTLENBQUMsRUFDVixXQUFXLElBQUk7QUFFbEIsV0FBSyxPQUFPLElBQUk7QUFBQSxRQUNkLFNBQVM7QUFBQSxRQUNULEdBQUc7QUFBQSxRQUNILEdBQUc7QUFBQSxRQUNILFVBQVUsU0FBUyxNQUFNO0FBQUEsUUFDekIsTUFBTTtBQUFBLFFBQ04sWUFBWSxNQUFNO0FBQ2hCLGVBQUssT0FBTyxJQUFJO0FBQUEsWUFDZCxTQUFTO0FBQUEsWUFDVCxHQUFHLE1BQU07QUFBQSxZQUNULEdBQUcsTUFBTTtBQUFBLFlBQ1QsT0FBTztBQUFBLFlBQ1AsT0FBTyxTQUFTLEtBQUs7QUFBQSxZQUNyQixVQUFVO0FBQUEsWUFDVixNQUFNO0FBQUEsWUFDTixZQUFZLE1BQU07QUFDaEIsbUJBQUssV0FBVyxLQUFLO0FBQUEsWUFDdkI7QUFBQSxVQUNGLENBQUM7QUFBQSxRQUNIO0FBQUEsTUFDRixDQUFDO0FBQUEsSUFDSDtBQUFBLElBRVEsa0JBQWtCLEdBQVcsR0FBVyxVQUF5QjtBQUN2RSxZQUFNLFFBQVEsV0FBVyxJQUFJO0FBQzdCLFVBQUksVUFBVTtBQUNkLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxVQUFVLFVBQVUsVUFBVSxPQUFPLEtBQUs7QUFDakUsY0FBTSxLQUFLLEtBQUssVUFBVSxDQUFDO0FBQzNCLFlBQUksR0FBRyxPQUFRO0FBRWYsY0FBTSxNQUFPLEtBQUssS0FBSyxJQUFJLFVBQVcsUUFBUSxjQUFBQSxRQUFPLEtBQUssYUFBYSxPQUFPLElBQUk7QUFDbEYsY0FBTSxRQUFRLGNBQUFBLFFBQU8sS0FBSyxhQUFhLEtBQUssR0FBRztBQUMvQyxXQUFHLFNBQVM7QUFDWixXQUFHLEtBQUssS0FBSyxJQUFJLEdBQUcsSUFBSTtBQUN4QixXQUFHLEtBQUssS0FBSyxJQUFJLEdBQUcsSUFBSTtBQUN4QixXQUFHLE9BQU8sY0FBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxHQUFHO0FBQzVDLFdBQUcsT0FBTztBQUNWLFdBQUcsVUFBVSxjQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUk7QUFDaEQsV0FBRyxhQUFhLGNBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sSUFBSTtBQUVuRCxXQUFHLE9BQ0EsWUFBWSxHQUFHLENBQUMsRUFDaEIsWUFBWSxjQUFBQSxRQUFPLEtBQUssYUFBYSxHQUFHLEtBQUssS0FBSyxDQUFDLENBQUMsRUFDcEQsU0FBUyxDQUFDLEVBQ1YsU0FBUyxHQUFHLFVBQVUsRUFDdEIsV0FBVyxJQUFJO0FBRWxCO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFBQSxJQUVRLGlCQUFpQixJQUFzQyxPQUF3QixhQUEyQjtBQUNoSCxZQUFNLE9BQU8sS0FBSyxhQUFhLEVBQUU7QUFDakMsWUFBTSxTQUFTLEtBQUssV0FBVyxFQUFFO0FBQ2pDLFVBQUksQ0FBQyxRQUFRLENBQUMsT0FBUTtBQUV0QixXQUFLLGFBQWE7QUFDbEIsV0FBSyxrQkFBa0I7QUFDdkIsYUFBTyxTQUFTLFNBQVMsS0FBSztBQUU5QixVQUFJLFVBQVUsR0FBRztBQUNmLGFBQUssT0FBTyxhQUFhLE9BQU8sUUFBUTtBQUN4QyxlQUFPLFNBQVMsSUFBSTtBQUNwQixhQUFLLE9BQU8sSUFBSTtBQUFBLFVBQ2QsU0FBUyxPQUFPO0FBQUEsVUFDaEIsR0FBRztBQUFBLFVBQ0gsVUFBVTtBQUFBLFVBQ1YsTUFBTTtBQUFBLFVBQ04sUUFBUTtBQUFBLFVBQ1IsTUFBTTtBQUFBLFFBQ1IsQ0FBQztBQUFBLE1BQ0gsV0FBVyxVQUFVLEtBQUssVUFBVSxHQUFHO0FBQ3JDLGFBQUssWUFBWSxPQUFPLFdBQVcsT0FBTyxPQUFPLENBQUM7QUFBQSxNQUNwRDtBQUFBLElBQ0Y7QUFBQSxJQUVRLGNBQWMsSUFBc0MsTUFBb0I7QUFDOUUsWUFBTSxTQUFTLEtBQUssV0FBVyxFQUFFO0FBQ2pDLFVBQUksQ0FBQyxPQUFRO0FBRWIsYUFBTyxXQUFXLFFBQVEsSUFBSTtBQUM5QixZQUFNLE9BQU87QUFDYixZQUFNLE9BQU87QUFDYixZQUFNLEtBQUssS0FBSyxJQUFJLElBQUksT0FBTyxXQUFXLFFBQVEsT0FBTyxDQUFDO0FBQzFELFlBQU0sS0FBSyxPQUFPLFdBQVcsU0FBUyxPQUFPO0FBQzdDLGFBQU8sU0FBUyxlQUFlLElBQUksRUFBRTtBQUVyQyxXQUFLLE9BQU8sYUFBYSxPQUFPLGVBQWU7QUFDL0MsYUFBTyxnQkFBZ0IsV0FBVyxJQUFJLEVBQUUsU0FBUyxDQUFDLEVBQUUsU0FBUyxJQUFJO0FBQ2pFLFdBQUssT0FBTyxJQUFJO0FBQUEsUUFDZCxTQUFTLE9BQU87QUFBQSxRQUNoQixPQUFPO0FBQUEsUUFDUCxVQUFVO0FBQUEsUUFDVixNQUFNO0FBQUEsUUFDTixZQUFZLE1BQU07QUFDaEIsZUFBSyxPQUFPLElBQUk7QUFBQSxZQUNkLFNBQVMsT0FBTztBQUFBLFlBQ2hCLE9BQU87QUFBQSxZQUNQLE9BQU87QUFBQSxZQUNQLFVBQVU7QUFBQSxZQUNWLFlBQVksTUFBTTtBQUNoQixxQkFBTyxnQkFBZ0IsV0FBVyxLQUFLO0FBQUEsWUFDekM7QUFBQSxVQUNGLENBQUM7QUFBQSxRQUNIO0FBQUEsTUFDRixDQUFDO0FBQUEsSUFDSDtBQUFBLElBRVEsWUFDTixRQUNBLE9BQ0EsV0FDTTtBQUNOLFdBQUssT0FBTyxhQUFhLE1BQU07QUFDL0IsYUFBTyxJQUFJO0FBQ1gsV0FBSyxPQUFPLElBQUk7QUFBQSxRQUNkLFNBQVM7QUFBQSxRQUNULEdBQUcsUUFBUTtBQUFBLFFBQ1gsVUFBVTtBQUFBLFFBQ1YsTUFBTTtBQUFBLFFBQ04sUUFBUTtBQUFBLFFBQ1IsWUFBWSxNQUFNO0FBQ2hCLGlCQUFPLElBQUk7QUFBQSxRQUNiO0FBQUEsTUFDRixDQUFDO0FBQUEsSUFDSDtBQUFBLElBRVEsb0JBQTBCO0FBQ2hDLFdBQUssaUJBQWlCLFFBQVEsMkJBQU8sS0FBSyxhQUFhLE9BQU8sS0FBSyxRQUFHO0FBQ3RFLFdBQUssd0JBQXdCO0FBRTdCLGlCQUFXLE1BQU0sQ0FBQyxXQUFXLFNBQVMsTUFBTSxHQUFZO0FBQ3RELGNBQU0sSUFBSSxLQUFLLFdBQVcsRUFBRTtBQUM1QixZQUFJLEdBQUc7QUFDTCxZQUFFLFVBQVUsUUFBUSxHQUFHLEtBQUssYUFBYSxFQUFFLEVBQUUsS0FBSyxRQUFHO0FBQUEsUUFDdkQ7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsMEJBQWdDO0FBQ3RDLFVBQUksQ0FBQyxLQUFLLGlCQUFrQjtBQUM1QixZQUFNLEtBQUssS0FBSyxhQUFhLE9BQU87QUFDcEMsWUFBTSxXQUNKLEtBQUssSUFBSSx5Q0FBVyxHQUFHLFFBQVEsQ0FBQyxDQUFDLFlBQU87QUFDMUMsVUFBSSxhQUFhLEtBQUssb0JBQXFCO0FBRTNDLFdBQUssc0JBQXNCO0FBQzNCLFdBQUssaUJBQWlCLFFBQVEsUUFBUTtBQUN0QyxXQUFLLGlCQUFpQixTQUFTLEtBQUssSUFBSSxZQUFZLFNBQVM7QUFBQSxJQUMvRDtBQUFBLElBRVEsY0FBb0I7QUFDMUIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssYUFBYTtBQUNsQixXQUFLLGNBQWM7QUFDbkIsV0FBSyxPQUFPLE9BQU87QUFDbkIsV0FBSyxNQUFNLFlBQVk7QUFHdkIsZUFBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFDMUIsYUFBSyxLQUFLLFlBQVksSUFBSSxLQUFLLE1BQU07QUFDbkMsY0FBSSxLQUFLLGVBQWUsV0FBWTtBQUNwQyxlQUFLO0FBQUEsWUFDSCxjQUFBQSxRQUFPLEtBQUssUUFBUSxJQUFJLEtBQUssSUFBSSxLQUFLLEtBQUssTUFBTSxRQUFRLEVBQUUsQ0FBQztBQUFBLFlBQzVELGNBQUFBLFFBQU8sS0FBSyxRQUFRLElBQUksS0FBSyxJQUFJLEtBQUssS0FBSyxNQUFNLFNBQVMsRUFBRSxDQUFDO0FBQUEsWUFDN0Q7QUFBQSxVQUNGO0FBQUEsUUFDRixDQUFDO0FBQUEsTUFDSDtBQUVBLFlBQU0sV0FBVyxPQUFPLE9BQU8sS0FBSyxZQUFZLEVBQUUsS0FBSyxDQUFDLEdBQUcsTUFBTTtBQUMvRCxZQUFJLEVBQUUsVUFBVSxFQUFFLE1BQU8sUUFBTyxFQUFFLFFBQVEsRUFBRTtBQUM1QyxlQUFPLEVBQUUsUUFBUSxFQUFFO0FBQUEsTUFDckIsQ0FBQztBQUVELFdBQUssUUFBUSxlQUFlLFVBQVU7QUFDdEMsV0FBSyxRQUFRLFdBQVcsVUFBVSxLQUFLLFVBQVU7QUFBQSxJQUNuRDtBQUFBLElBRVEscUJBQXFCLEtBQThDO0FBQ3pFLFVBQUksUUFBUSxVQUFVO0FBQ3BCLGVBQU8sRUFBRSxHQUFHLEtBQUssYUFBYSxHQUFHLEdBQUcsS0FBSyxhQUFhLEVBQUU7QUFBQSxNQUMxRDtBQUNBLFlBQU0sSUFBSSxLQUFLLFdBQVcsR0FBRztBQUM3QixhQUFPLElBQUksRUFBRSxHQUFHLEVBQUUsT0FBTyxHQUFHLEVBQUUsTUFBTSxJQUFJLEVBQUUsR0FBRyxLQUFLLE1BQU0sUUFBUSxHQUFHLEdBQUcsRUFBRTtBQUFBLElBQzFFO0FBQUEsSUFFUSxPQUFPLE9BQWUsUUFBc0I7QUFDbEQsVUFBSSxDQUFDLEtBQUssV0FBVyxTQUFTLEtBQUssVUFBVSxFQUFHO0FBR2hELFlBQU0sVUFBVSxLQUFLLElBQUksUUFBUSxNQUFNLFNBQVMsSUFBSTtBQUNwRCxXQUFLLFFBQVEsWUFBWSxRQUFRLEdBQUcsU0FBUyxDQUFDLEVBQUUsU0FBUyxPQUFPO0FBR2hFLFlBQU0sYUFBYSxLQUFLLFdBQVc7QUFDbkMsWUFBTSxhQUFhLEtBQUssSUFBSSxPQUFPLE1BQU0sSUFBSTtBQUM3QyxlQUFTLElBQUksR0FBRyxJQUFJLFlBQVksS0FBSztBQUNuQyxjQUFNLElBQUksSUFBSSxLQUFLLElBQUksR0FBRyxhQUFhLENBQUMsSUFBSTtBQUM1QyxjQUFNLEtBQUssUUFBUSxJQUFJLElBQUksS0FBSyxJQUFJLFFBQVEsTUFBTSxHQUFHO0FBQ3JELGNBQU0sS0FBSyxTQUFTLE9BQU8sS0FBSyxJQUFJLENBQUMsSUFBSTtBQUN6QyxhQUFLLFdBQVcsQ0FBQyxFQUNkLFlBQVksSUFBSSxFQUFFLEVBQ2xCLFNBQVMsS0FBSyxJQUFJLE1BQU0sVUFBVSxDQUFDLEVBQ25DLFNBQVMsSUFBSSxFQUFFO0FBQUEsTUFDcEI7QUFFQSxZQUFNLGFBQWEsU0FBUztBQUM1QixZQUFNLG1CQUFtQixDQUFDLGNBQWMsU0FBUztBQUdqRCxZQUFNLGlCQUFpQixhQUFhLEtBQUssbUJBQW1CLEtBQUs7QUFDakUsWUFBTSxnQkFBaUIsaUJBQWlCLElBQUs7QUFFN0MsWUFBTSxXQUFXLEtBQUssV0FBVztBQUNqQyxZQUFNLFNBQVMsS0FBSyxXQUFXO0FBQy9CLFlBQU0sUUFBUSxLQUFLLFdBQVc7QUFFOUIsWUFBTSxjQUFjLENBQUMsR0FBMEIsR0FBVyxHQUFXLGtCQUEwQjtBQUM3RixZQUFJLENBQUMsRUFBRztBQUNSLFVBQUUsUUFBUTtBQUNWLFVBQUUsUUFBUTtBQUNWLFVBQUUsVUFBVSxZQUFZLEdBQUcsQ0FBQztBQUM1QixVQUFFLFNBQVMsU0FBUyxhQUFhO0FBRWpDLGNBQU0sZ0JBQWdCLGlCQUFpQixLQUFLO0FBQzVDLFVBQUUsS0FBSyxlQUFlLGNBQWMsWUFBWTtBQUVoRCxjQUFNLFNBQVMsYUFBYSxLQUFLO0FBQ2pDLGNBQU0sU0FBUyxpQkFBaUI7QUFDaEMsVUFBRSxVQUFVLFlBQVksR0FBRyxNQUFNLEVBQUUsZUFBZSxRQUFRLEVBQUU7QUFDNUQsVUFBRSxTQUFTLFlBQVksR0FBRyxNQUFNLEVBQUUsWUFBWSxhQUFhLFNBQVMsTUFBTTtBQUMxRSxVQUFFLFVBQVUsWUFBWSxpQkFBaUIsTUFBTSxDQUFDLGlCQUFpQixJQUFJLEVBQUUsWUFBWSxhQUFhLFNBQVMsTUFBTTtBQUMvRyxVQUFFLGdCQUFnQixZQUFZLEdBQUcsYUFBYTtBQUFBLE1BQ2hEO0FBRUEsVUFBSTtBQUNKLFVBQUk7QUFDSixVQUFJO0FBQ0osVUFBSTtBQUNKLFVBQUk7QUFDSixVQUFJO0FBRUosVUFBSSxZQUFZO0FBQ2QsY0FBTSxPQUFPO0FBQ2Isb0JBQVksVUFBVSxRQUFRLEtBQUssTUFBTSxFQUFFO0FBQzNDLG9CQUFZLFFBQVEsUUFBUSxLQUFLLE1BQU0sRUFBRTtBQUN6QyxvQkFBWSxPQUFPLFFBQVEsS0FBSyxNQUFNLEVBQUU7QUFFeEMsYUFBSyxlQUFlLEVBQUUsR0FBRyxRQUFRLEdBQUcsR0FBRyxTQUFTLEdBQUc7QUFDbkQsZUFBTztBQUNQLGVBQU87QUFDUCxtQkFBVztBQUNYLG9CQUFZLFFBQVE7QUFDcEIsa0JBQVU7QUFDVixxQkFBYSxTQUFTO0FBQUEsTUFDeEIsV0FBVyxrQkFBa0I7QUFDM0Isb0JBQVksUUFBUSxJQUFJLEtBQUssR0FBRztBQUNoQyxvQkFBWSxVQUFVLElBQUksS0FBSyxHQUFHO0FBQ2xDLG9CQUFZLE9BQU8sUUFBUSxJQUFJLEtBQUssR0FBRztBQUV2QyxhQUFLLGVBQWUsRUFBRSxHQUFHLFFBQVEsR0FBRyxHQUFHLFNBQVMsR0FBRztBQUNuRCxlQUFPO0FBQ1AsZUFBTztBQUNQLG1CQUFXO0FBQ1gsb0JBQVksUUFBUTtBQUNwQixrQkFBVTtBQUNWLHFCQUFhLFNBQVM7QUFBQSxNQUN4QixPQUFPO0FBQ0wsY0FBTSxRQUFRLEtBQUssSUFBSSxJQUFJLEtBQUssSUFBSSxLQUFLLFFBQVEsS0FBSyxDQUFDO0FBQ3ZELG9CQUFZLFVBQVUsT0FBTyxTQUFTLE1BQU0sR0FBRztBQUMvQyxvQkFBWSxPQUFPLFFBQVEsT0FBTyxTQUFTLE1BQU0sR0FBRztBQUNwRCxvQkFBWSxRQUFRLE9BQU8sS0FBSyxJQUFJLEtBQUssU0FBUyxJQUFJLEdBQUcsRUFBRTtBQUUzRCxhQUFLLGVBQWUsRUFBRSxHQUFHLFFBQVEsR0FBRyxHQUFHLFNBQVMsR0FBRztBQUNuRCxlQUFPO0FBQ1AsZUFBTztBQUNQLG1CQUFXLFFBQVE7QUFDbkIsb0JBQVksUUFBUSxRQUFRO0FBQzVCLGtCQUFVO0FBQ1YscUJBQWEsU0FBUztBQUFBLE1BQ3hCO0FBR0EsWUFBTSxTQUFTLG1CQUFtQixNQUFNLEtBQUssSUFBSSxLQUFLLFFBQVEsRUFBRTtBQUNoRSxZQUFNLFNBQVMsbUJBQW1CLEtBQUs7QUFDdkMsV0FBSyxxQkFBcUIsWUFBWSxLQUFLLGFBQWEsR0FBRyxLQUFLLGFBQWEsQ0FBQztBQUM5RSxXQUFLLGNBQWMsZUFBZSxRQUFRLE1BQU07QUFFaEQsVUFBSSxrQkFBa0I7QUFDcEIsYUFBSyxnQkFBZ0IsWUFBWSxHQUFHLENBQUMsRUFBRSxZQUFZLE1BQU07QUFDekQsYUFBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQUEsTUFDeEMsT0FBTztBQUNMLGFBQUssZ0JBQWdCLFlBQVksR0FBRyxFQUFFLEVBQUUsWUFBWSxNQUFNO0FBQzFELGFBQUssaUJBQWlCLFlBQVksR0FBRyxFQUFFLEVBQUUsV0FBVyxJQUFJO0FBQUEsTUFDMUQ7QUFHQSxVQUFJLEtBQUssTUFBTSxTQUFTLEdBQUc7QUFDekIsY0FBTSxTQUFTLEtBQUssSUFBSSxLQUFLLFlBQVksUUFBUTtBQUNqRCxjQUFNLFNBQVMsS0FBSyxJQUFJLEtBQUssYUFBYSxPQUFPO0FBQ2pELGNBQU0sT0FBTyxhQUFhLElBQUksbUJBQW1CLElBQUk7QUFDckQsY0FBTSxPQUFPLGFBQWEsSUFBSSxtQkFBbUIsSUFBSTtBQUVyRCxjQUFNLFNBQVMsU0FBUyxRQUFRLE9BQU8sTUFBTTtBQUM3QyxjQUFNLFNBQVMsU0FBUyxRQUFRLE9BQU8sTUFBTTtBQUM3QyxjQUFNLFFBQVEsS0FBSyxJQUFJLFFBQVEsUUFBUSxRQUFRLE1BQU07QUFFckQsY0FBTSxhQUFhLFFBQVEsU0FBUyxVQUFVLE9BQU8sS0FBSztBQUMxRCxjQUFNLGFBQWEsUUFBUSxTQUFTLFVBQVUsT0FBTyxLQUFLO0FBQzFELGNBQU0sU0FBUyxZQUFZLFNBQVMsY0FBYyxJQUFLLFNBQVMsUUFBUztBQUN6RSxjQUFNLFNBQVMsV0FBVyxTQUFTLGNBQWMsSUFBSyxTQUFTLFFBQVM7QUFFeEUsaUJBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxNQUFNLFFBQVEsS0FBSztBQUMxQyxnQkFBTSxPQUFPLEtBQUssTUFBTSxDQUFDO0FBQ3pCLGdCQUFNLE1BQU0sS0FBSyxZQUFZO0FBQzdCLGdCQUFNLE1BQU0sS0FBSyxNQUFNLEtBQUssWUFBWSxJQUFJO0FBQzVDLGdCQUFNLEtBQUssU0FBUyxPQUFPLFNBQVMsUUFBUTtBQUM1QyxnQkFBTSxLQUFLLFNBQVMsT0FBTyxTQUFTLFFBQVE7QUFFNUMsZUFBSyxRQUFRO0FBQ2IsZUFBSyxRQUFRO0FBQ2IsZUFBSyxZQUFZO0FBRWpCLGNBQUksQ0FBQyxLQUFLLE9BQU87QUFDZixpQkFBSyxPQUFPLFlBQVksSUFBSSxFQUFFLEVBQUUsU0FBUyxLQUFLLEVBQUUsU0FBUyxLQUFLLFNBQVM7QUFBQSxVQUN6RTtBQUFBLFFBQ0Y7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7OztBTDFpREEsTUFBTSxZQUFpRTtBQUFBLElBQ3JFLE1BQU07QUFBQSxNQUNKLE9BQU87QUFBQSxNQUNQLE1BQU07QUFBQSxJQUNSO0FBQUEsSUFDQSxRQUFRO0FBQUEsTUFDTixPQUFPO0FBQUEsTUFDUCxNQUFNO0FBQUEsSUFDUjtBQUFBLElBQ0EsTUFBTTtBQUFBLE1BQ0osT0FBTztBQUFBLE1BQ1AsTUFBTTtBQUFBLElBQ1I7QUFBQSxFQUNGO0FBSUEsV0FBUyxnQkFBZ0IsVUFBMEI7QUFDakQsVUFBTSxPQUFPO0FBQ2IsVUFBTSxPQUFPO0FBQ2IsVUFBTSxRQUFRLE9BQU87QUFDckIsVUFBTSxRQUFTLFdBQVcsUUFBUyxTQUFTO0FBQzVDLFVBQU0sTUFBTSxPQUFPO0FBQ25CLFVBQU0sTUFBTSxLQUFLLE1BQU0sT0FBTyxJQUFJO0FBQ2xDLFVBQU0sT0FBUSxPQUFPLE9BQU8sS0FBTTtBQUNsQyxVQUFNLE9BQVEsT0FBTyxPQUFPLEtBQU07QUFDbEMsV0FBTyxHQUFHLElBQUksS0FBSyxJQUFJO0FBQUEsRUFDekI7QUFFQSxXQUFTLFdBQVcsS0FBcUI7QUFDdkMsV0FBTyxJQUNKLFFBQVEsTUFBTSxPQUFPLEVBQ3JCLFFBQVEsTUFBTSxNQUFNLEVBQ3BCLFFBQVEsTUFBTSxNQUFNLEVBQ3BCLFFBQVEsTUFBTSxRQUFRO0FBQUEsRUFDM0I7QUFFQSxXQUFTLDhCQUE4QixNQUFvQjtBQUN6RCxVQUFNLE9BQU8sS0FBSyxTQUFTO0FBQzNCLFVBQU0sT0FBTyxXQUFXLEtBQUssWUFBWSxNQUFNLEdBQUcsSUFBSSxDQUFDO0FBQ3ZELFVBQU0sT0FBTyxXQUFXLEtBQUssWUFBWSxNQUFNLElBQUksQ0FBQztBQUNwRCxXQUFPLDBCQUEwQixJQUFJLFVBQVUsSUFBSTtBQUFBLEVBQ3JEO0FBRUEsV0FBUyx1QkFBdUIsTUFBYyxVQUEwQjtBQUN0RSxRQUFJLENBQUMsU0FBVSxRQUFPLFdBQVcsSUFBSTtBQUNyQyxVQUFNLE1BQU0sS0FBSyxRQUFRLFFBQVE7QUFDakMsUUFBSSxPQUFPLEdBQUc7QUFDWixZQUFNLE1BQU0sV0FBVyxLQUFLLE1BQU0sR0FBRyxHQUFHLENBQUM7QUFDekMsWUFBTSxNQUFNLFdBQVcsS0FBSyxNQUFNLEtBQUssTUFBTSxTQUFTLE1BQU0sQ0FBQztBQUM3RCxZQUFNLE9BQU8sV0FBVyxLQUFLLE1BQU0sTUFBTSxTQUFTLE1BQU0sQ0FBQztBQUN6RCxhQUFPLEdBQUcsR0FBRywwQkFBMEIsR0FBRyxVQUFVLElBQUk7QUFBQSxJQUMxRDtBQUNBLFdBQU8sV0FBVyxJQUFJO0FBQUEsRUFDeEI7QUFFQSxXQUFTLE9BQWE7QUFDcEIsVUFBTSxRQUFRLElBQUksWUFBWTtBQUM5QixVQUFNLFNBQVMsSUFBSSxhQUFhO0FBQ2hDLFVBQU0sUUFBUSxJQUFJLFlBQVk7QUFFOUIsUUFBSSxxQkFBaUM7QUFHckMsVUFBTSxlQUFlLFNBQVMsZUFBZSxlQUFlO0FBQzVELFVBQU0sYUFBYSxTQUFTLGVBQWUsYUFBYTtBQUN4RCxVQUFNLGVBQWUsU0FBUyxlQUFlLGVBQWU7QUFDNUQsVUFBTSxlQUFlLFNBQVMsZUFBZSxlQUFlO0FBQzVELFVBQU0sbUJBQW1CLFNBQVMsZUFBZSxvQkFBb0I7QUFDckUsVUFBTSxtQkFBbUIsU0FBUyxlQUFlLG9CQUFvQjtBQUNyRSxVQUFNLGlCQUFpQixTQUFTLGVBQWUsaUJBQWlCO0FBQ2hFLFVBQU0sY0FBYyxTQUFTLGVBQWUsY0FBYztBQUMxRCxVQUFNLGNBQWMsU0FBUyxlQUFlLGNBQWM7QUFDMUQsVUFBTSx1QkFBdUIsU0FBUyxlQUFlLHdCQUF3QjtBQUM3RSxVQUFNLG1CQUFtQixTQUFTLGVBQWUsb0JBQW9CO0FBQ3JFLFVBQU0sY0FBYyxTQUFTLGVBQWUsY0FBYztBQUMxRCxVQUFNLGdCQUFnQixTQUFTLGVBQWUsZ0JBQWdCO0FBRTlELFVBQU0sZUFBZSxTQUFTLGVBQWUsZUFBZTtBQUM1RCxVQUFNLGVBQWUsU0FBUyxlQUFlLGdCQUFnQjtBQUM3RCxVQUFNLFdBQVcsU0FBUyxlQUFlLFdBQVc7QUFDcEQsVUFBTSxjQUFjLE1BQU0sS0FBSyxTQUFTLGlCQUFvQyxXQUFXLENBQUM7QUFDeEYsVUFBTSxXQUFXLFNBQVMsZUFBZSxXQUFXO0FBQ3BELFVBQU0sZUFBZSxTQUFTLGVBQWUsZ0JBQWdCO0FBQzdELFVBQU0sY0FBYyxTQUFTLGVBQWUsY0FBYztBQUUxRCxVQUFNLFdBQVcsU0FBUyxlQUFlLFdBQVc7QUFDcEQsVUFBTSxVQUFVLFNBQVMsZUFBZSxVQUFVO0FBQ2xELFVBQU0sZUFBZSxTQUFTLGVBQWUsZ0JBQWdCO0FBRTdELFVBQU0sZ0JBQWdCLFNBQVMsZUFBZSxnQkFBZ0I7QUFDOUQsVUFBTSxZQUFZLFNBQVMsZUFBZSxZQUFZO0FBQ3RELFVBQU0sY0FBYyxTQUFTLGVBQWUsY0FBYztBQUMxRCxVQUFNLGlCQUFpQixTQUFTLGVBQWUsa0JBQWtCO0FBQ2pFLFVBQU0sbUJBQW1CLFNBQVMsZUFBZSxvQkFBb0I7QUFDckUsVUFBTSxpQkFBaUIsU0FBUyxlQUFlLGtCQUFrQjtBQUdqRSxVQUFNLGVBQWUsU0FBUyxlQUFlLGVBQWU7QUFDNUQsVUFBTSxZQUFZLFNBQVMsZUFBZSxZQUFZO0FBQ3RELFVBQU0sY0FBYyxTQUFTLGVBQWUsY0FBYztBQUMxRCxVQUFNLGtCQUFrQixTQUFTLGVBQWUsbUJBQW1CO0FBQ25FLFVBQU0sZ0JBQWdCLFNBQVMsZUFBZSxpQkFBaUI7QUFDL0QsVUFBTSxrQkFBa0IsTUFBTSxLQUFLLFNBQVMsaUJBQW9DLG1CQUFtQixDQUFDO0FBRXBHLFFBQUksb0JBQWlDO0FBQ3JDLFFBQUkscUJBQW9DO0FBQ3hDLFFBQUksbUJBQW1CO0FBQ3ZCLFFBQUksbUJBQWtDO0FBQ3RDLFFBQUksZ0JBQW9DO0FBR3hDLFFBQUksT0FBTyxhQUFhLG1CQUFtQixFQUFFLFNBQVM7QUFDcEQsa0JBQVksY0FBYztBQUFBLElBQzVCO0FBRUEsVUFBTSxtQkFBbUIsTUFBTTtBQUM3QixZQUFNLFFBQVEsTUFBTSxRQUFRO0FBQzVCLGNBQVEsWUFBWSxRQUNoQix5REFDQTtBQUNKLFlBQU0sVUFBVSxPQUFPLFVBQVU7QUFDakMsZUFBUyxZQUFZLFVBQ2pCLGlFQUNBO0FBQUEsSUFDTjtBQUNBLHFCQUFpQjtBQUdqQixVQUFNLDBCQUEwQixNQUFNO0FBQ3BDLFlBQU0sUUFBUSxVQUFVLGlCQUE4QixnQkFBZ0I7QUFDdEUsaUJBQVcsUUFBUSxPQUFPO0FBQ3hCLGNBQU0sS0FBSyxPQUFPLEtBQUssUUFBUSxNQUFNO0FBQ3JDLGNBQU0sWUFBWSx1QkFBdUI7QUFDekMsYUFBSyxVQUFVLE9BQU8sY0FBYyxTQUFTO0FBQzdDLGNBQU0sTUFBTSxLQUFLLGNBQWlDLGNBQWM7QUFDaEUsWUFBSSxLQUFLO0FBQ1AsY0FBSSxVQUFVLE9BQU8sV0FBVyxTQUFTO0FBQ3pDLGNBQUksY0FBYyxZQUFZLGdEQUFhO0FBQUEsUUFDN0M7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUVBLFVBQU0sa0JBQWtCLENBQUMsUUFBUSxVQUFVO0FBQ3pDLFlBQU0sSUFBSSxZQUFZLE1BQU0sS0FBSyxFQUFFLFlBQVk7QUFDL0MsWUFBTSxZQUFZLEdBQUcsaUJBQWlCLElBQUksQ0FBQztBQUMzQyxVQUFJLENBQUMsU0FBUyxjQUFjLGlCQUFrQjtBQUM5Qyx5QkFBbUI7QUFFbkIsWUFBTSxXQUFXLGVBQWUsT0FBTyxDQUFDLFNBQVM7QUFDL0MsWUFBSSxzQkFBc0IsT0FBTyxLQUFLLFNBQVMsV0FBVyxFQUFHLFFBQU87QUFDcEUsWUFBSSxzQkFBc0IsT0FBTyxLQUFLLFNBQVMsV0FBVyxFQUFHLFFBQU87QUFDcEUsWUFBSSxzQkFBc0IsT0FBTyxLQUFLLFNBQVMsV0FBVyxFQUFHLFFBQU87QUFDcEUsWUFBSSxzQkFBc0IsV0FBVyxLQUFLLFNBQVMsU0FBUyxFQUFHLFFBQU87QUFFdEUsWUFBSSxDQUFDLEVBQUcsUUFBTztBQUNmLGNBQU0sV0FDSixHQUFHLEtBQUssRUFBRSxJQUFJLEtBQUssSUFBSSxJQUFJLEtBQUssSUFBSSxJQUFJLEtBQUssV0FBVyxJQUFJLEtBQUssS0FBSyxJQUFJLEtBQUssWUFBWSxJQUFJLEtBQUssUUFBUSxJQUFJLEtBQUssSUFBSSxJQUFJLEtBQUssV0FBVyxHQUFHLFlBQVk7QUFDOUosZUFBTyxTQUFTLFNBQVMsQ0FBQztBQUFBLE1BQzVCLENBQUM7QUFFRCxzQkFBZ0IsY0FDZCxTQUFTLFdBQVcsZUFBZSxTQUMvQixTQUFJLGVBQWUsTUFBTSxXQUN6QixHQUFHLFNBQVMsTUFBTSxNQUFNLGVBQWUsTUFBTTtBQUVuRCxVQUFJLFNBQVMsV0FBVyxHQUFHO0FBQ3pCLGtCQUFVLFlBQVk7QUFDdEI7QUFBQSxNQUNGO0FBRUEsWUFBTSxPQUFPLFNBQVMsdUJBQXVCO0FBQzdDLGlCQUFXLFFBQVEsVUFBVTtBQUMzQixjQUFNLE9BQU8sU0FBUyxjQUFjLFNBQVM7QUFDN0MsYUFBSyxZQUFZLGdCQUFnQix1QkFBdUIsS0FBSyxLQUFLLGdCQUFnQixFQUFFO0FBQ3BGLGFBQUssUUFBUSxTQUFTLE9BQU8sS0FBSyxFQUFFO0FBRXBDLGNBQU0sWUFBWSx1QkFBdUIsS0FBSztBQUM5QyxjQUFNLFFBQVEsZ0JBQWdCLEtBQUssUUFBUTtBQUUzQyxhQUFLLFlBQVk7QUFBQTtBQUFBO0FBQUEseUNBR2EsS0FBSyxFQUFFO0FBQUEsb0JBQ3ZCLFdBQVcsS0FBSyxJQUFJLENBQUM7QUFBQTtBQUFBLHlFQUVPLFdBQVcsS0FBSyxRQUFRLENBQUMsU0FBSSxLQUFLLFNBQVMsTUFBTTtBQUFBO0FBQUE7QUFBQSw0REFHckMsS0FBSztBQUFBO0FBQUE7QUFBQTtBQUFBLHFDQUk1QixXQUFXLEtBQUssSUFBSSxDQUFDO0FBQUEsMENBQ2hCLDhCQUE4QixJQUFJLENBQUM7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLDZDQUtoQyxXQUFXLEtBQUssS0FBSyxDQUFDO0FBQUEsNkNBQ3RCLFdBQVcsS0FBSyxXQUFXLEtBQUssVUFBSyxDQUFDLENBQUM7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsMENBUzFDLHVCQUF1QixLQUFLLE1BQU0sS0FBSyxRQUFRLENBQUM7QUFBQSwwQ0FDaEQsV0FBVyxLQUFLLFdBQVcsQ0FBQztBQUFBO0FBQUE7QUFBQSxvREFHbEIsWUFBWSxhQUFhLEVBQUUsbUJBQW1CLEtBQUssRUFBRTtBQUFBLGNBQzNGLFlBQVksZ0RBQWEsc0RBQVk7QUFBQTtBQUFBO0FBQUE7QUFJN0MsYUFBSyxZQUFZLElBQUk7QUFBQSxNQUN2QjtBQUVBLGdCQUFVLFlBQVk7QUFDdEIsZ0JBQVUsWUFBWSxJQUFJO0FBQUEsSUFDNUI7QUFFQSxjQUFVLGlCQUFpQixTQUFTLENBQUMsT0FBTztBQUMxQyxZQUFNLE1BQU8sR0FBRyxRQUF3QixRQUEyQixjQUFjO0FBQ2pGLFVBQUksQ0FBQyxJQUFLO0FBQ1YsWUFBTSxTQUFTLE9BQU8sSUFBSSxRQUFRLE1BQU07QUFDeEMsWUFBTSxPQUFPLGVBQWUsS0FBSyxDQUFDLE1BQU0sRUFBRSxPQUFPLE1BQU07QUFDdkQsVUFBSSxDQUFDLEtBQU07QUFFWCxXQUFLLE1BQU0sY0FBYztBQUN6QixhQUFPLE9BQU87QUFDZCxZQUFNLFVBQVU7QUFFaEIsVUFBSSx1QkFBdUIsS0FBSyxJQUFJO0FBQ2xDLDZCQUFxQjtBQUNyQixlQUFPLE9BQU87QUFDZCxnQ0FBd0I7QUFDeEI7QUFBQSxNQUNGO0FBR0EsVUFBSSxDQUFDLE9BQU8sVUFBVSxHQUFHO0FBQ3ZCLGVBQU8sV0FBVyxJQUFJO0FBQ3RCLHlCQUFpQjtBQUFBLE1BQ25CO0FBRUEsMkJBQXFCLEtBQUs7QUFDMUIsOEJBQXdCO0FBQ3hCLGFBQU8sU0FBUyxLQUFLLGFBQWEsS0FBSyxjQUFjO0FBQUEsUUFDbkQsS0FBSyxTQUFTLEtBQUssRUFBRTtBQUFBLFFBQ3JCLFVBQVUsTUFBTTtBQUNkLGNBQUksdUJBQXVCLEtBQUssSUFBSTtBQUNsQyxpQ0FBcUI7QUFDckIsb0NBQXdCO0FBQUEsVUFDMUI7QUFBQSxRQUNGO0FBQUEsTUFDRixDQUFDO0FBQUEsSUFDSCxDQUFDO0FBRUQsVUFBTSxZQUFZLE1BQU07QUFDdEIsV0FBSyxNQUFNLGNBQWM7QUFDekIsYUFBTyxPQUFPO0FBQ2QsWUFBTSxVQUFVO0FBQ2hCLG1CQUFhLFVBQVUsT0FBTyxRQUFRO0FBRXRDLHFCQUFlLEtBQUssTUFBTTtBQUMxQixzQkFBZ0I7QUFBQSxJQUNsQjtBQUVBLFVBQU0sYUFBYSxNQUFNO0FBQ3ZCLFVBQUksYUFBYSxVQUFVLFNBQVMsUUFBUSxFQUFHO0FBQy9DLFlBQU0sVUFBVTtBQUNoQixVQUFJLHVCQUF1QixNQUFNO0FBQy9CLDZCQUFxQjtBQUNyQixlQUFPLE9BQU87QUFBQSxNQUNoQjtBQUNBLG1CQUFhLFVBQVUsSUFBSSxRQUFRO0FBQ25DLFVBQUksQ0FBQyxTQUFTLFFBQVE7QUFDcEIsdUJBQWUsS0FBSyxLQUFLO0FBQUEsTUFDM0I7QUFBQSxJQUNGO0FBRUEsaUJBQWEsaUJBQWlCLFNBQVMsU0FBUztBQUNoRCxtQkFBZSxpQkFBaUIsU0FBUyxTQUFTO0FBQ2xELGtCQUFjLGlCQUFpQixTQUFTLFVBQVU7QUFDbEQsaUJBQWEsaUJBQWlCLFNBQVMsQ0FBQyxPQUFPO0FBQzdDLFVBQUksR0FBRyxXQUFXLGNBQWM7QUFDOUIsbUJBQVc7QUFBQSxNQUNiO0FBQUEsSUFDRixDQUFDO0FBQ0QsV0FBTyxpQkFBaUIsV0FBVyxDQUFDLE9BQU87QUFDekMsVUFBSSxHQUFHLFFBQVEsWUFBWSxDQUFDLGFBQWEsVUFBVSxTQUFTLFFBQVEsR0FBRztBQUNyRSxtQkFBVztBQUFBLE1BQ2I7QUFBQSxJQUNGLENBQUM7QUFFRCxnQkFBWSxpQkFBaUIsU0FBUyxNQUFNO0FBQzFDLFVBQUkscUJBQXFCLE1BQU07QUFDN0IsZUFBTyxhQUFhLGdCQUFnQjtBQUFBLE1BQ3RDO0FBQ0EseUJBQW1CLE9BQU8sV0FBVyxNQUFNO0FBQ3pDLDJCQUFtQjtBQUNuQix3QkFBZ0I7QUFBQSxNQUNsQixHQUFHLEVBQUU7QUFBQSxJQUNQLENBQUM7QUFFRCxlQUFXLFFBQVEsaUJBQWlCO0FBQ2xDLFdBQUssaUJBQWlCLFNBQVMsTUFBTTtBQUNuQyxjQUFNLFVBQVU7QUFDaEIsY0FBTSxJQUFLLEtBQUssUUFBUSxVQUEwQjtBQUNsRCw0QkFBb0I7QUFDcEIsbUJBQVcsS0FBSyxpQkFBaUI7QUFDL0IsWUFBRSxVQUFVLE9BQU8sVUFBVSxNQUFNLElBQUk7QUFBQSxRQUN6QztBQUNBLHdCQUFnQjtBQUFBLE1BQ2xCLENBQUM7QUFBQSxJQUNIO0FBR0EsZUFBVyxPQUFPLGFBQWE7QUFDN0IsVUFBSSxpQkFBaUIsU0FBUyxNQUFNO0FBQ2xDLGFBQUssTUFBTSxjQUFjO0FBQ3pCLGVBQU8sT0FBTztBQUNkLGNBQU0sVUFBVTtBQUNoQixjQUFNLE9BQU8sSUFBSSxRQUFRO0FBQ3pCLFlBQUksUUFBUSxVQUFVLElBQUksR0FBRztBQUMzQiwrQkFBcUI7QUFDckIscUJBQVcsS0FBSyxhQUFhO0FBQzNCLGNBQUUsVUFBVSxPQUFPLFVBQVUsTUFBTSxHQUFHO0FBQUEsVUFDeEM7QUFDQSxtQkFBUyxjQUFjLFVBQVUsSUFBSSxFQUFFO0FBQUEsUUFDekM7QUFBQSxNQUNGLENBQUM7QUFBQSxJQUNIO0FBR0EsUUFBSSxhQUFhO0FBQ2pCLGFBQVMsV0FBVztBQUVwQixVQUFNLG9CQUFvQixNQUFNO0FBQzlCLFVBQUksQ0FBQyxXQUFZO0FBQ2pCLGlCQUFXO0FBQ1gsV0FBSyxNQUFNLGNBQWM7QUFDekIsYUFBTyxPQUFPO0FBQ2QsWUFBTSxXQUFXLGtCQUFrQjtBQUFBLElBQ3JDO0FBRUEsYUFBUyxpQkFBaUIsU0FBUyxpQkFBaUI7QUFDcEQscUJBQWlCLGlCQUFpQixTQUFTLGlCQUFpQjtBQUU1RCxpQkFBYSxpQkFBaUIsU0FBUyxNQUFNO0FBQzNDLFlBQU0sVUFBVTtBQUNoQixZQUFNLGNBQWM7QUFBQSxJQUN0QixDQUFDO0FBRUQsbUJBQWUsaUJBQWlCLFNBQVMsTUFBTTtBQUM3QyxZQUFNLFVBQVU7QUFDaEIsWUFBTSxjQUFjO0FBQUEsSUFDdEIsQ0FBQztBQUVELFlBQVEsaUJBQWlCLFNBQVMsTUFBTTtBQUN0QyxXQUFLLE1BQU0sY0FBYztBQUN6QixZQUFNLFdBQVc7QUFDakIsdUJBQWlCO0FBQUEsSUFDbkIsQ0FBQztBQUVELGFBQVMsaUJBQWlCLFNBQVMsTUFBTTtBQUN2QyxhQUFPLE9BQU87QUFDZCxZQUFNLFVBQVU7QUFDaEIsdUJBQWlCO0FBQUEsSUFDbkIsQ0FBQztBQUdELFFBQUksY0FBYztBQUNsQixRQUFJLG1CQUFtQjtBQUN2QixRQUFJLGVBQWU7QUFDbkIsUUFBSSxjQUFjO0FBQ2xCLFFBQUksbUJBQW1CO0FBQ3ZCLFFBQUksbUJBQThDO0FBQ2xELFFBQUksa0JBQWtCO0FBQ3RCLFFBQUksbUJBQW1CO0FBQ3ZCLFFBQUksY0FBYztBQUdsQixRQUFJLHNCQUFzQjtBQUMxQixVQUFNLFVBQVUsT0FBTyxRQUFRO0FBQUEsTUFDN0IsZUFBZSxRQUFvQjtBQUNqQyxxQkFBYTtBQUNiLGlCQUFTLFdBQVc7QUFDcEIsWUFBSSxDQUFDLHFCQUFxQjtBQUN4QixnQ0FBc0I7QUFDdEIsZ0JBQU0sT0FBTyxJQUFJLE1BQU07QUFDdkIsZUFBSyxXQUFXO0FBQ2hCLGVBQUssTUFBTTtBQUFBLFFBQ2I7QUFDQSxxQkFBYSxVQUFVLE9BQU8sVUFBVSxXQUFXLE9BQU87QUFDMUQsbUJBQVcsVUFBVSxPQUFPLFVBQVUsV0FBVyxTQUFTO0FBQzFELHFCQUFhLFVBQVUsT0FBTyxVQUFVLFdBQVcsU0FBUztBQUM1RCxzQkFBYyxVQUFVLE9BQU8sVUFBVSxXQUFXLFVBQVU7QUFBQSxNQUNoRTtBQUFBLE1BQ0EsWUFBWSxXQUFtQixRQUFnQixNQUFrQjtBQUMvRCxZQUFJLGNBQWMsa0JBQWtCO0FBQ2xDLDZCQUFtQjtBQUNuQix1QkFBYSxjQUFjLE9BQU8sU0FBUztBQUFBLFFBQzdDO0FBQ0EsY0FBTSxZQUFZLFVBQVUsSUFBSSxFQUFFO0FBQ2xDLFlBQUksY0FBYyxhQUFhO0FBQzdCLHdCQUFjO0FBQ2QsdUJBQWEsY0FBYztBQUFBLFFBQzdCO0FBQUEsTUFDRjtBQUFBLE1BQ0EsaUJBQ0UsS0FDQSxjQUNBLFVBQ0EsS0FDQSxVQUNBLFVBQ0EsTUFDQTtBQUNBLFlBQUksUUFBUSxhQUFhO0FBQ3ZCLHdCQUFjO0FBQ2Qsc0JBQVksY0FBYztBQUFBLFFBQzVCO0FBQ0EsWUFBSSxpQkFBaUIsa0JBQWtCO0FBQ3JDLDZCQUFtQjtBQUNuQiwrQkFBcUIsY0FBYztBQUFBLFFBQ3JDO0FBQ0EsWUFBSSxhQUFhLGNBQWM7QUFDN0IseUJBQWU7QUFDZiwyQkFBaUIsY0FBYztBQUFBLFFBQ2pDO0FBQ0EsWUFBSSxRQUFRLGFBQWE7QUFDdkIsd0JBQWM7QUFDZCxzQkFBWSxjQUFjO0FBQUEsUUFDNUI7QUFDQSxZQUFJLGFBQWEsa0JBQWtCO0FBQ2pDLDZCQUFtQjtBQUNuQix5QkFBZSxVQUFVLE9BQU8sWUFBWSxRQUFRO0FBQUEsUUFDdEQ7QUFDQSxjQUFNLGdCQUFnQixPQUFPLGFBQWEsV0FBVyxXQUFXO0FBQ2hFLFlBQUksa0JBQWtCLGtCQUFrQjtBQUN0Qyw2QkFBbUI7QUFDbkIsY0FBSSxrQkFBa0IsTUFBTTtBQUMxQix3QkFBWSxNQUFNLHFCQUFxQixnQkFBZ0IsYUFBYTtBQUNwRSx3QkFBWSxVQUFVLE9BQU8sUUFBUTtBQUFBLFVBQ3ZDLE9BQU87QUFDTCx3QkFBWSxVQUFVLElBQUksUUFBUTtBQUFBLFVBQ3BDO0FBQUEsUUFDRjtBQUNBLGNBQU0sVUFBVSxRQUFRLEtBQUssT0FBTyxHQUFHLEtBQUssUUFBUSxJQUFJLEtBQUssSUFBSSxJQUFJLEtBQUssV0FBVyxFQUFFLEtBQUs7QUFDNUYsWUFBSSxZQUFZLGlCQUFpQjtBQUMvQiw0QkFBa0I7QUFDbEIsY0FBSSxRQUFRLEtBQUssTUFBTTtBQUNyQiw2QkFBaUIsWUFBWSx1QkFBdUIsS0FBSyxNQUFNLEtBQUssUUFBUTtBQUM1RSw2QkFBaUIsY0FBYyxLQUFLLFdBQVc7QUFDL0MsNkJBQWlCLFVBQVUsT0FBTyxVQUFVLENBQUMsS0FBSyxPQUFPO0FBQ3pELHlCQUFhLFVBQVUsT0FBTyxRQUFRO0FBQUEsVUFDeEMsT0FBTztBQUNMLDZCQUFpQixjQUFjO0FBQy9CLDZCQUFpQixjQUFjO0FBQy9CLDZCQUFpQixVQUFVLElBQUksUUFBUTtBQUN2Qyx5QkFBYSxVQUFVLElBQUksUUFBUTtBQUFBLFVBQ3JDO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFBQSxNQUNBLFdBQVcsVUFBOEIsTUFBa0I7QUFDekQsY0FBTSxhQUFhLFNBQVMsVUFBVSxDQUFDLE1BQU0sRUFBRSxPQUFPLFFBQVEsSUFBSTtBQUNsRSxZQUFJLGVBQWUsR0FBRztBQUNwQix3QkFBYyxjQUFjO0FBQzVCLG9CQUFVLGNBQWMscUhBQXNCLFVBQVUsSUFBSSxFQUFFLEtBQUs7QUFBQSxRQUNyRSxXQUFXLGVBQWUsR0FBRztBQUMzQix3QkFBYyxjQUFjO0FBQzVCLG9CQUFVLGNBQWMsdUZBQWlCLFVBQVUsSUFBSSxFQUFFLEtBQUs7QUFBQSxRQUNoRSxPQUFPO0FBQ0wsd0JBQWMsY0FBYyx1Q0FBUyxVQUFVO0FBQy9DLG9CQUFVLGNBQWMsaUlBQXdCLFVBQVUsSUFBSSxFQUFFLEtBQUs7QUFBQSxRQUN2RTtBQUVBLG9CQUFZLFlBQVk7QUFDeEIsaUJBQVMsUUFBUSxDQUFDLE9BQU8sUUFBUTtBQUMvQixnQkFBTSxNQUFNLFNBQVMsY0FBYyxLQUFLO0FBQ3hDLGNBQUksWUFBWSxXQUFXLE1BQU0sT0FBTyxXQUFXLGVBQWUsRUFBRTtBQUNwRSxjQUFJLFlBQVk7QUFBQTtBQUFBLHVDQUVlLE1BQU0sQ0FBQztBQUFBLG9CQUMxQixNQUFNLElBQUk7QUFBQTtBQUFBO0FBQUEsdUNBR1MsTUFBTSxLQUFLO0FBQUEsZ0VBQ04sTUFBTSxLQUFLO0FBQUE7QUFBQTtBQUcvQyxzQkFBWSxZQUFZLEdBQUc7QUFBQSxRQUM3QixDQUFDO0FBQUEsTUFDSDtBQUFBLElBQ0YsQ0FBQztBQUdELFVBQU0sYUFBYSxJQUFJLGVBQUFDLFFBQU8sS0FBSztBQUFBLE1BQ2pDLE1BQU0sZUFBQUEsUUFBTztBQUFBLE1BQ2IsUUFBUTtBQUFBLE1BQ1IsT0FBTyxPQUFPO0FBQUEsTUFDZCxRQUFRLE9BQU87QUFBQSxNQUNmLGlCQUFpQjtBQUFBLE1BQ2pCLE9BQU87QUFBQSxRQUNMLE1BQU0sZUFBQUEsUUFBTyxNQUFNO0FBQUEsUUFDbkIsWUFBWSxlQUFBQSxRQUFPLE1BQU07QUFBQSxNQUMzQjtBQUFBLE1BQ0EsS0FBSztBQUFBLFFBQ0gsUUFBUTtBQUFBLFFBQ1IsT0FBTztBQUFBLE1BQ1Q7QUFBQSxNQUNBLFFBQVE7QUFBQSxRQUNOLFdBQVc7QUFBQSxRQUNYLGFBQWE7QUFBQSxRQUNiLGFBQWE7QUFBQSxRQUNiLGFBQWE7QUFBQSxRQUNiLG1CQUFtQjtBQUFBLFFBQ25CLGlCQUFpQjtBQUFBLFFBQ2pCLGNBQWM7QUFBQSxRQUNkLFdBQVc7QUFBQSxNQUNiO0FBQUEsTUFDQSxPQUFPLENBQUMsS0FBSztBQUFBLElBQ2YsQ0FBQztBQUNELG9CQUFnQjtBQUdoQixlQUFXLFFBQVEsaUJBQWlCLG9CQUFvQixDQUFDLE1BQU07QUFDN0QsUUFBRSxlQUFlO0FBQUEsSUFDbkIsQ0FBQztBQUdELGFBQVMsaUJBQWlCLG9CQUFvQixNQUFNO0FBQ2xELFVBQUksU0FBUyxRQUFRO0FBQ25CLGVBQU8sT0FBTztBQUNkLGNBQU0sVUFBVSxJQUFJO0FBQ3BCLG1CQUFXLEtBQUssTUFBTTtBQUFBLE1BQ3hCLE9BQU87QUFDTCxZQUFJLGFBQWEsVUFBVSxTQUFTLFFBQVEsR0FBRztBQUM3QyxxQkFBVyxLQUFLLEtBQUs7QUFBQSxRQUN2QjtBQUNBLGNBQU0sVUFBVSxLQUFLO0FBQUEsTUFDdkI7QUFBQSxJQUNGLENBQUM7QUFHRCxXQUFPLE9BQU87QUFBQSxNQUNaLElBQUksUUFBUTtBQUNWLGVBQU8sTUFBTSxTQUFTO0FBQUEsTUFDeEI7QUFBQSxNQUNBLElBQUksU0FBaUI7QUFDbkIsY0FBTSxRQUFRLEtBQUssSUFBSSxHQUFHLEtBQUssS0FBSyxVQUFVLElBQUksQ0FBQztBQUNuRCxjQUFNLEtBQUssVUFBVTtBQUNyQixpQkFBUyxJQUFJLEdBQUcsSUFBSSxPQUFPLEtBQUs7QUFDOUIsZ0JBQU0sZUFBZSxFQUFFO0FBQUEsUUFDekI7QUFBQSxNQUNGO0FBQUEsTUFDQSxRQUFRO0FBQ04sY0FBTSxVQUFVLElBQUk7QUFBQSxNQUN0QjtBQUFBLE1BQ0EsU0FBUztBQUNQLGNBQU0sVUFBVSxLQUFLO0FBQUEsTUFDdkI7QUFBQSxNQUNBLFdBQVcsTUFBbUI7QUFDNUIsWUFBSSxLQUFNLHNCQUFxQjtBQUMvQixZQUFJLFlBQVk7QUFDZCxxQkFBVztBQUNYLGdCQUFNLFdBQVcsa0JBQWtCO0FBQUEsUUFDckM7QUFBQSxNQUNGO0FBQUEsTUFDQSxnQkFBZ0I7QUFDZCxtQkFBVztBQUNYLGNBQU0sY0FBYztBQUFBLE1BQ3RCO0FBQUEsTUFDQSxZQUFZO0FBQ1Ysa0JBQVU7QUFBQSxNQUNaO0FBQUEsTUFDQSxhQUFhO0FBQ1gsbUJBQVc7QUFBQSxNQUNiO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFFQSxNQUFJLFNBQVMsZUFBZSxXQUFXO0FBQ3JDLGFBQVMsaUJBQWlCLG9CQUFvQixJQUFJO0FBQUEsRUFDcEQsT0FBTztBQUNMLFNBQUs7QUFBQSxFQUNQOyIsCiAgIm5hbWVzIjogWyJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJQaGFzZXIiXQp9Cg==
