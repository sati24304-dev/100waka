import Phaser from 'phaser';
import { KarutaAudio } from './audio';
import { KarutaSpeech } from './speech';
import { KarutaScene } from './karutaScene';
import { HYAKUNIN_ISSHU } from './poems';
import type { Difficulty, ParticipantState, Poem, ScreenMode } from './types';

const DIFF_INFO: Record<Difficulty, { label: string; desc: string }> = {
  easy: {
    label: 'やさしい',
    desc: '決まり字が赤く表示され、CPUの反応もゆったり。初めての方におすすめ！',
  },
  normal: {
    label: 'ふつう',
    desc: '標準的なスピードで3人の達人と競い合います。素早く下の句を見つけよう！',
  },
  hard: {
    label: 'むずかしい',
    desc: 'CPUが「決まり字」を先読みして電光石火で札を取りに来ます。本気の勝負！',
  },
};

type StudyFilter = 'all' | '1' | '2' | '3' | '4plus';

function getPoetArtBgPos(artIndex: number): string {
  const cols = 10;
  const rows = 10;
  const total = cols * rows;
  const safe = ((artIndex % total) + total) % total;
  const col = safe % cols;
  const row = Math.floor(safe / cols);
  const posX = (col / (cols - 1)) * 100;
  const posY = (row / (rows - 1)) * 100;
  return `${posX}% ${posY}%`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatKamiReadingWithKimariji(poem: Poem): string {
  const kLen = poem.kimariji.length;
  const head = escapeHtml(poem.kamiReading.slice(0, kLen));
  const tail = escapeHtml(poem.kamiReading.slice(kLen));
  return `<span class="kimariji">${head}</span>${tail}`;
}

function formatGoroWithKimariji(goro: string, kimariji: string): string {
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

function boot(): void {
  const audio = new KarutaAudio();
  const speech = new KarutaSpeech();
  const scene = new KarutaScene();

  let selectedDifficulty: Difficulty = 'normal';

  // DOM elements
  const titleOverlay = document.getElementById('title-overlay')!;
  const hudOverlay = document.getElementById('hud-overlay')!;
  const yomifudaWrap = document.getElementById('yomifuda-wrap')!;
  const yomifudaGoro = document.getElementById('yomifuda-goro')!;
  const yomifudaGoroText = document.getElementById('yomifuda-goro-text')!;
  const yomifudaGoroKana = document.getElementById('yomifuda-goro-kana')!;
  const yomifudaBanner = document.getElementById('yomifuda-banner')!;
  const yomifudaArt = document.getElementById('yomifuda-art')!;
  const yomifudaTag = document.getElementById('yomifuda-tag')!;
  const yomifudaTextKimariji = document.getElementById('yomifuda-text-kimariji')!;
  const yomifudaTextRest = document.getElementById('yomifuda-text-rest')!;
  const yomifudaSub = document.getElementById('yomifuda-sub')!;
  const resultOverlay = document.getElementById('result-overlay')!;

  const hudRemaining = document.getElementById('hud-remaining')!;
  const hudDiffBadge = document.getElementById('hud-diff-badge')!;
  const diffDesc = document.getElementById('diff-desc')!;
  const diffButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.diff-btn'));
  const startBtn = document.getElementById('start-btn') as HTMLButtonElement;
  const btnOpenStudy = document.getElementById('btn-open-study') as HTMLButtonElement;
  const controlHint = document.getElementById('control-hint')!;

  const btnVoice = document.getElementById('btn-voice') as HTMLButtonElement;
  const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  const btnBackTitle = document.getElementById('btn-back-title') as HTMLButtonElement;

  const resultHeading = document.getElementById('result-heading')!;
  const resultMsg = document.getElementById('result-msg')!;
  const rankingList = document.getElementById('ranking-list')!;
  const btnResultTitle = document.getElementById('btn-result-title') as HTMLButtonElement;
  const btnResultRematch = document.getElementById('btn-result-rematch') as HTMLButtonElement;
  const btnResultStudy = document.getElementById('btn-result-study') as HTMLButtonElement;

  // Study Mode DOM elements
  const studyOverlay = document.getElementById('study-overlay')!;
  const studyList = document.getElementById('study-list')!;
  const studySearch = document.getElementById('study-search') as HTMLInputElement;
  const studyCountBadge = document.getElementById('study-count-badge')!;
  const btnCloseStudy = document.getElementById('btn-close-study') as HTMLButtonElement;
  const studyFilterBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.study-filter-btn'));

  let activeStudyFilter: StudyFilter = 'all';
  let playingStudyPoemId: number | null = null;
  let studyRenderedKey = '';
  let studySearchTimer: number | null = null;
  let phaserGameRef: Phaser.Game | null = null;

  // Device-aware touch/mouse prompt
  if (window.matchMedia?.('(pointer: coarse)').matches) {
    controlHint.textContent = '札をタップして素早く獲得 ／ お手つきに注意！';
  }

  const syncAudioButtons = () => {
    const muted = audio.isMuted();
    btnMute.innerHTML = muted
      ? '🔇<span class="btn-text"> 消音</span>'
      : '🔊<span class="btn-text"> 音ON</span>';
    const voiceOn = speech.isEnabled();
    btnVoice.innerHTML = voiceOn
      ? '🗣️<span class="btn-text"> 音声ON</span>'
      : '🤫<span class="btn-text"> 音声OFF</span>';
  };
  syncAudioButtons();

  // ================= STUDY MODE (読み札一覧) =================
  const syncStudyPlayingVisuals = () => {
    const cards = studyList.querySelectorAll<HTMLElement>('.yomifuda-card');
    for (const card of cards) {
      const id = Number(card.dataset.poemId);
      const isPlaying = playingStudyPoemId === id;
      card.classList.toggle('is-playing', isPlaying);
      const btn = card.querySelector<HTMLButtonElement>('.yc-play-btn');
      if (btn) {
        btn.classList.toggle('playing', isPlaying);
        btn.textContent = isPlaying ? '⏹ 読み上げ停止' : '🔊 読み上げを聞く';
      }
    }
  };

  const renderStudyList = (force = false) => {
    const q = studySearch.value.trim().toLowerCase();
    const renderKey = `${activeStudyFilter}|${q}`;
    if (!force && renderKey === studyRenderedKey) return;
    studyRenderedKey = renderKey;

    const filtered = HYAKUNIN_ISSHU.filter((poem) => {
      if (activeStudyFilter === '1' && poem.kimariji.length !== 1) return false;
      if (activeStudyFilter === '2' && poem.kimariji.length !== 2) return false;
      if (activeStudyFilter === '3' && poem.kimariji.length !== 3) return false;
      if (activeStudyFilter === '4plus' && poem.kimariji.length < 4) return false;

      if (!q) return true;
      const haystack =
        `${poem.id} ${poem.poet} ${poem.kami} ${poem.kamiReading} ${poem.shimo} ${poem.shimoReading} ${poem.kimariji} ${poem.goro} ${poem.goroReading}`.toLowerCase();
      return haystack.includes(q);
    });

    studyCountBadge.textContent =
      filtered.length === HYAKUNIN_ISSHU.length
        ? `全${HYAKUNIN_ISSHU.length}首`
        : `${filtered.length} / ${HYAKUNIN_ISSHU.length}首`;

    if (filtered.length === 0) {
      studyList.innerHTML = '<div class="study-empty">該当する歌が見つかりませんでした</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const poem of filtered) {
      const card = document.createElement('article');
      card.className = `yomifuda-card${playingStudyPoemId === poem.id ? ' is-playing' : ''}`;
      card.dataset.poemId = String(poem.id);

      const isPlaying = playingStudyPoemId === poem.id;
      const bgPos = getPoetArtBgPos(poem.artIndex);

      card.innerHTML = `
        <div class="yc-top">
          <div class="yc-meta">
            <span class="yc-num">第${poem.id}番</span>
            <span>${escapeHtml(poem.poet)}</span>
          </div>
          <span class="yc-kimariji-pill">決まり字：${escapeHtml(poem.kimariji)}（${poem.kimariji.length}字）</span>
        </div>
        <div class="yc-body">
          <div class="yc-art" style="background-position: ${bgPos}" aria-hidden="true"></div>
          <div class="yc-poems">
            <div>
              <span class="yc-block-label">上の句</span>
              <div class="yc-kami">${escapeHtml(poem.kami)}</div>
              <div class="yc-kami-kana">${formatKamiReadingWithKimariji(poem)}</div>
            </div>
            <div class="yc-shimo-row">
              <div>
                <span class="yc-block-label">下の句（取り札）</span>
                <div class="yc-shimo-text">${escapeHtml(poem.shimo)}</div>
                <div class="yc-shimo-kana">${escapeHtml(poem.shimoLines.join(' ／ '))}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="yc-footer">
          <div class="yc-goro">
            <span class="yc-goro-label">語呂</span>
            <div class="yc-goro-body">
              <div class="yc-goro-text">${formatGoroWithKimariji(poem.goro, poem.kimariji)}</div>
              <div class="yc-goro-kana">${escapeHtml(poem.goroReading)}</div>
            </div>
          </div>
          <button type="button" class="yc-play-btn${isPlaying ? ' playing' : ''}" data-play-id="${poem.id}">
            ${isPlaying ? '⏹ 読み上げ停止' : '🔊 読み上げを聞く'}
          </button>
        </div>
      `;
      frag.appendChild(card);
    }

    studyList.innerHTML = '';
    studyList.appendChild(frag);
  };

  studyList.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement)?.closest<HTMLButtonElement>('.yc-play-btn');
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

    // Ensure voice is enabled when user explicitly taps "読み上げを聞く"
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
      },
    });
  });

  const openStudy = () => {
    void audio.unlockAndLoad();
    speech.unlock();
    audio.playClick();
    studyOverlay.classList.remove('hidden');
    // Sleep WebGL canvas loop while full-screen study modal is open (0% background GPU load)
    phaserGameRef?.loop.sleep();
    renderStudyList();
  };

  const closeStudy = () => {
    if (studyOverlay.classList.contains('hidden')) return;
    audio.playClick();
    if (playingStudyPoemId !== null) {
      playingStudyPoemId = null;
      speech.cancel();
    }
    studyOverlay.classList.add('hidden');
    if (!document.hidden) {
      phaserGameRef?.loop.wake();
    }
  };

  btnOpenStudy.addEventListener('click', openStudy);
  btnResultStudy.addEventListener('click', openStudy);
  btnCloseStudy.addEventListener('click', closeStudy);
  studyOverlay.addEventListener('click', (ev) => {
    if (ev.target === studyOverlay) {
      closeStudy();
    }
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !studyOverlay.classList.contains('hidden')) {
      closeStudy();
    }
  });

  studySearch.addEventListener('input', () => {
    if (studySearchTimer !== null) {
      window.clearTimeout(studySearchTimer);
    }
    studySearchTimer = window.setTimeout(() => {
      studySearchTimer = null;
      renderStudyList();
    }, 80);
  });

  for (const fBtn of studyFilterBtns) {
    fBtn.addEventListener('click', () => {
      audio.playClick();
      const f = (fBtn.dataset.filter as StudyFilter) || 'all';
      activeStudyFilter = f;
      for (const b of studyFilterBtns) {
        b.classList.toggle('active', b === fBtn);
      }
      renderStudyList();
    });
  }

  // Difficulty selector
  for (const btn of diffButtons) {
    btn.addEventListener('click', () => {
      void audio.unlockAndLoad();
      speech.unlock();
      audio.playClick();
      const diff = btn.dataset.diff as Difficulty;
      if (diff && DIFF_INFO[diff]) {
        selectedDifficulty = diff;
        for (const b of diffButtons) {
          b.classList.toggle('active', b === btn);
        }
        diffDesc.textContent = DIFF_INFO[diff].desc;
      }
    });
  }

  // Gate start button until Phaser scene is ready
  let sceneReady = false;
  startBtn.disabled = true;

  const startCurrentMatch = () => {
    if (!sceneReady) return;
    closeStudy();
    void audio.unlockAndLoad();
    speech.unlock();
    scene.startMatch(selectedDifficulty);
  };

  startBtn.addEventListener('click', startCurrentMatch);
  btnResultRematch.addEventListener('click', startCurrentMatch);

  btnBackTitle.addEventListener('click', () => {
    audio.playClick();
    scene.returnToTitle();
  });

  btnResultTitle.addEventListener('click', () => {
    audio.playClick();
    scene.returnToTitle();
  });

  btnMute.addEventListener('click', () => {
    void audio.unlockAndLoad();
    audio.toggleMute();
    syncAudioButtons();
  });

  btnVoice.addEventListener('click', () => {
    speech.toggle();
    audio.playClick();
    syncAudioButtons();
  });

  // DOM state caches to eliminate redundant reflows/repaints during 5.4 chars/sec reading
  let lastYomiTag = '';
  let lastYomiKimariji = '';
  let lastYomiRest = '';
  let lastYomiSub = '';
  let lastYomiCaptured = false;
  let lastYomiArtIndex: number | null | undefined = undefined;
  let lastYomiGoroKey = '';
  let lastHudRemaining = -1;
  let lastHudDiff = '';

  // Wire UI hooks into Phaser scene
  let poetSheetPrefetched = false;
  scene.configure(audio, speech, {
    onScreenChange(screen: ScreenMode) {
      sceneReady = true;
      startBtn.disabled = false;
      if (!poetSheetPrefetched) {
        poetSheetPrefetched = true;
        const warm = new Image();
        warm.decoding = 'async';
        warm.src = 'assets/sprites/yomifuda_poets_10x10.png';
      }
      titleOverlay.classList.toggle('hidden', screen !== 'title');
      hudOverlay.classList.toggle('hidden', screen !== 'playing');
      yomifudaWrap.classList.toggle('hidden', screen !== 'playing');
      resultOverlay.classList.toggle('hidden', screen !== 'gameover');
    },
    onHudUpdate(remaining: number, _total: number, diff: Difficulty) {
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
    onYomifudaUpdate(
      tag: string,
      kimarijiText: string,
      restText: string,
      sub: string,
      captured: boolean,
      artIndex?: number | null,
      goro?: { text: string; reading?: string; kimariji: string } | null,
    ) {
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
        yomifudaBanner.classList.toggle('captured', captured);
      }
      const normalizedArt = typeof artIndex === 'number' ? artIndex : null;
      if (normalizedArt !== lastYomiArtIndex) {
        lastYomiArtIndex = normalizedArt;
        if (normalizedArt !== null) {
          yomifudaArt.style.backgroundPosition = getPoetArtBgPos(normalizedArt);
          yomifudaArt.classList.remove('hidden');
        } else {
          yomifudaArt.classList.add('hidden');
        }
      }
      const goroKey = goro && goro.text ? `${goro.kimariji}|${goro.text}|${goro.reading ?? ''}` : '';
      if (goroKey !== lastYomiGoroKey) {
        lastYomiGoroKey = goroKey;
        if (goro && goro.text) {
          yomifudaGoroText.innerHTML = formatGoroWithKimariji(goro.text, goro.kimariji);
          yomifudaGoroKana.textContent = goro.reading ?? '';
          yomifudaGoroKana.classList.toggle('hidden', !goro.reading);
          yomifudaGoro.classList.remove('hidden');
        } else {
          yomifudaGoroText.textContent = '';
          yomifudaGoroKana.textContent = '';
          yomifudaGoroKana.classList.add('hidden');
          yomifudaGoro.classList.add('hidden');
        }
      }
    },
    onMatchEnd(rankings: ParticipantState[], diff: Difficulty) {
      const playerRank = rankings.findIndex((r) => r.id === 'player') + 1;
      if (playerRank === 1) {
        resultHeading.textContent = '祝・優勝！';
        resultMsg.textContent = `おめでとうございます！新春かるた合戦（${DIFF_INFO[diff].label}）を制しました！`;
      } else if (playerRank === 2) {
        resultHeading.textContent = '惜しくも第2位！';
        resultMsg.textContent = `あと一歩の好勝負！（難易度：${DIFF_INFO[diff].label}）`;
      } else {
        resultHeading.textContent = `試合終了（第${playerRank}位）`;
        resultMsg.textContent = `達人たちは手強い！もう一度挑戦してみよう（${DIFF_INFO[diff].label}）`;
      }

      rankingList.innerHTML = '';
      rankings.forEach((entry, idx) => {
        const row = document.createElement('div');
        row.className = `rank-row${entry.id === 'player' ? ' is-player' : ''}`;
        row.innerHTML = `
          <div class="rank-left">
            <span class="rank-medal">${idx + 1}</span>
            <span>${entry.name}</span>
          </div>
          <div>
            <span class="rank-score">${entry.score}枚</span>
            <span class="rank-fouls">お手つき ${entry.fouls}</span>
          </div>
        `;
        rankingList.appendChild(row);
      });
    },
  });

  // Boot Phaser 4 with GPU-accelerated WebGL, high-performance preference, large sprite batching, and 60fps cap
  const phaserGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: '#2b241c',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    fps: {
      target: 60,
      limit: 60,
    },
    render: {
      antialias: false,
      antialiasGL: false,
      roundPixels: true,
      transparent: false,
      clearBeforeRender: false,
      powerPreference: 'high-performance',
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
      batchSize: 4096,
    },
    scene: [scene],
  });
  phaserGameRef = phaserGame;

  // Handle WebGL context loss gracefully
  phaserGame.canvas?.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Pause simulation, cancel stray speech & sleep GPU loop when tab is backgrounded
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      speech.cancel();
      scene.setPaused(true);
      phaserGame.loop.sleep();
    } else {
      if (studyOverlay.classList.contains('hidden')) {
        phaserGame.loop.wake();
      }
      scene.setPaused(false);
    }
  });

  // Expose typed window.game handle for deterministic testing & debugging
  window.game = {
    get state() {
      return scene.getState();
    },
    sim(seconds: number) {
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
    startMatch(diff?: Difficulty) {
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
    },
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
