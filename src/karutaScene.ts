import Phaser from 'phaser';
import { HYAKUNIN_ISSHU, computeDynamicKimarijiLen } from './poems';
import type { KarutaAudio } from './audio';
import type { KarutaSpeech } from './speech';
import type {
  Difficulty,
  ExpressionIndex,
  GameHandleState,
  ParticipantId,
  ParticipantState,
  Poem,
  ScreenMode,
} from './types';

export interface UIHooks {
  onScreenChange: (screen: ScreenMode) => void;
  onHudUpdate: (remaining: number, total: number, difficulty: Difficulty) => void;
  onYomifudaUpdate: (
    tag: string,
    kimarijiText: string,
    restText: string,
    sub: string,
    captured: boolean,
    artIndex?: number | null,
    goro?: { text: string; reading?: string; kimariji: string } | null,
  ) => void;
  onMatchEnd: (rankings: ParticipantState[], difficulty: Difficulty) => void;
}

interface CardEntity {
  poem: Poem;
  slotIndex: number;
  sprite: Phaser.GameObjects.Image;
  taken: boolean;
  hovered: boolean;
  hoverAmount: number;
  baseX: number;
  baseY: number;
  baseScale: number;
  baseAngle: number;
}

interface CpuWidget {
  id: Exclude<ParticipantId, 'player'>;
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Image;
  portrait: Phaser.GameObjects.Sprite;
  namePlate: Phaser.GameObjects.Image;
  nameText: Phaser.GameObjects.Text;
  scoreText: Phaser.GameObjects.Text;
  bubbleContainer: Phaser.GameObjects.Container;
  bubbleBg: Phaser.GameObjects.Image;
  bubbleText: Phaser.GameObjects.Text;
  baseX: number;
  baseY: number;
}

interface CpuPlan {
  id: Exclude<ParticipantId, 'player'>;
  triggerElapsed: number;
  willFoul: boolean;
  foulElapsed: number;
  fouledThisRound: boolean;
}

interface PetalParticle {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  vRot: number;
  swayPhase: number;
  swayAmp: number;
}

interface BurstParticle {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  vRot: number;
  life: number;
  maxLife: number;
  startScale: number;
}

type RoundPhase = 'idle' | 'intro' | 'reading' | 'captured' | 'finished';

const CARDS_PER_MATCH = 24;
const CHARS_PER_SEC = 5.4;

// Single 1024x1024 Power-of-Two texture atlas packing all 24 dealt cards + baked drop shadows.
// Uses 4MB VRAM (4x less than 2048x2048), enables WebGL1 hardware trilinear mipmaps, and draws all 24 cards in 1 GPU batch!
const CARD_ATLAS_KEY = 'karuta_cards_atlas';
const ATLAS_SIZE = 1024;
const ATLAS_COLS = 6;
const CARD_W = 164;
const CARD_H = 240;
const SHADOW_OX = 4;
const SHADOW_OY = 5;
const CELL_W = CARD_W + SHADOW_OX + 2; // 170
const CELL_H = CARD_H + SHADOW_OY + 3; // 248
const STRIDE_X = 170; // 6 * 170 = 1020 <= 1024
const STRIDE_Y = 250; // 4 * 250 = 1000 <= 1024

// Single 512x256 Power-of-Two UI sprite atlas (replaces all Graphics/Shape objects to prevent WebGL batch flushes)
const UI_ATLAS_KEY = 'karuta_ui_atlas';

const TITLE_DECOR_INDICES = [0, 1, 8, 16, 56, 76, 99];

const BURST_POOL_SIZE = 24;
const AMBIENT_PETAL_COUNT = 5;

export class KarutaScene extends Phaser.Scene {
  private audio!: KarutaAudio;
  private speech!: KarutaSpeech;
  private uiHooks!: UIHooks;

  private screenMode: ScreenMode = 'title';
  private difficulty: Difficulty = 'normal';
  private roundPhase: RoundPhase = 'idle';
  private paused = false;
  private idlePetalAcc = 0;

  private bgImage!: Phaser.GameObjects.Image;
  private petals: PetalParticle[] = [];
  private burstPool: BurstParticle[] = [];
  private handPool: Partial<Record<ParticipantId, Phaser.GameObjects.Image>> = {};
  private calloutPool: Phaser.GameObjects.Text[] = [];
  private calloutCursor = 0;
  private decorCards: Phaser.GameObjects.Image[] = [];

  private participants!: Record<ParticipantId, ParticipantState>;
  private cpuWidgets: Partial<Record<Exclude<ParticipantId, 'player'>, CpuWidget>> = {};
  private playerBadgeContainer!: Phaser.GameObjects.Container;
  private playerBadgeBg!: Phaser.GameObjects.Image;
  private playerScoreText!: Phaser.GameObjects.Text;
  private playerStatusText!: Phaser.GameObjects.Text;
  private lastPlayerStatusStr = '';
  private playerAnchor = { x: 0, y: 0 };

  private cards: CardEntity[] = [];
  private readingQueue: Poem[] = [];
  private roundIndex = 0;
  private currentPoem: Poem | null = null;
  private phaseTimer = 0;
  private readingElapsed = 0;
  private lastRevealedChars = -1;
  private cpuPlans: CpuPlan[] = [];

  private resizeHandler?: (gameSize: Phaser.Structs.Size) => void;

  constructor() {
    super('KarutaScene');
  }

  public configure(audio: KarutaAudio, speech: KarutaSpeech, uiHooks: UIHooks): void {
    this.audio = audio;
    this.speech = speech;
    this.uiHooks = uiHooks;
  }

  public preload(): void {
    this.load.image('tatami_arena', 'assets/backgrounds/tatami_arena.png');
    this.load.image('torifuda_base', 'assets/sprites/torifuda_base.png');
    this.load.image('hand_reach', 'assets/sprites/hand_reach.png');
    this.load.image('ume_blossom', 'assets/sprites/ume_blossom.png');

    this.load.spritesheet('cpu_kitsune', 'assets/sprites/cpu_kitsune_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('cpu_tengu', 'assets/sprites/cpu_tengu_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('cpu_neko', 'assets/sprites/cpu_neko_4x1.png', {
      frameWidth: 256,
      frameHeight: 256,
    });
  }

  public create(): void {
    this.screenMode = 'title';
    this.roundPhase = 'idle';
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
    this.lastPlayerStatusStr = '';

    this.initParticipants();

    // Full-bleed tatami background
    this.bgImage = this.add.image(0, 0, 'tatami_arena').setOrigin(0.5, 0.5).setDepth(0);

    // Subtle floating New Year's plum blossoms (lightweight batched sprites)
    for (let i = 0; i < AMBIENT_PETAL_COUNT; i++) {
      const sp = this.add
        .image(
          Phaser.Math.Between(0, Math.max(100, this.scale.width)),
          Phaser.Math.Between(0, Math.max(100, this.scale.height)),
          'ume_blossom',
        )
        .setDepth(2)
        .setAlpha(Phaser.Math.FloatBetween(0.28, 0.48))
        .setScale(Phaser.Math.FloatBetween(0.08, 0.14));
      this.petals.push({
        sprite: sp,
        vx: Phaser.Math.FloatBetween(-12, 12),
        vy: Phaser.Math.FloatBetween(12, 24),
        vRot: Phaser.Math.FloatBetween(-0.55, 0.55),
        swayPhase: Phaser.Math.FloatBetween(0, Math.PI * 2),
        swayAmp: Phaser.Math.FloatBetween(10, 20),
      });
    }

    // Pre-allocate pooled burst petals (0 runtime allocations or GC spikes)
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const sp = this.add.image(-100, -100, 'ume_blossom').setDepth(30).setVisible(false);
      this.burstPool.push({
        sprite: sp,
        active: false,
        vx: 0,
        vy: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.55,
        startScale: 0.12,
      });
    }

    // Pre-allocate pooled reaching hands (1 per participant)
    const handTints: Record<ParticipantId, number> = {
      player: 0xffffff,
      kitsune: 0xffe2c6,
      tengu: 0xd8e4ff,
      neko: 0xd9f7e4,
    };
    for (const id of ['player', 'kitsune', 'tengu', 'neko'] as ParticipantId[]) {
      this.handPool[id] = this.add
        .image(-200, -200, 'hand_reach')
        .setOrigin(0.5, 0.22)
        .setTint(handTints[id])
        .setDepth(28)
        .setVisible(false);
    }

    // Pre-allocate 2 pooled floating callout texts (avoids runtime Canvas text uploads)
    for (let i = 0; i < 2; i++) {
      const txt = this.add
        .text(-200, -200, '', {
          fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#fffaf0',
          stroke: '#8e1e15',
          strokeThickness: 5,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(36)
        .setVisible(false);
      this.calloutPool.push(txt);
    }

    // Bake lightweight 512x256 POT UI atlas once (replaces all Graphics/Shape batch breakers)
    this.bakeUiAtlas();

    // Build ONE single 1024x1024 POT texture atlas (24 slots) and bake title decor poems
    this.bakeCardAtlas(TITLE_DECOR_INDICES.map((idx) => HYAKUNIN_ISSHU[idx]));

    // Decorative fanned cards for Title Screen background (all 7 share 1 GPU draw call!)
    this.createTitleDecorCards();

    // Create CPU widgets & player badge (hidden on title screen)
    this.createCpuWidgets();
    this.createPlayerBadge();
    this.setArenaActorsVisible(false);

    // Responsive layout
    this.layout(this.scale.width, this.scale.height);
    this.resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.layout(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      if (this.resizeHandler) {
        this.scale.off('resize', this.resizeHandler);
      }
      this.speech?.cancel();
    });

    this.uiHooks?.onScreenChange('title');
  }

  private initParticipants(): void {
    this.participants = {
      player: {
        id: 'player',
        name: 'あなた',
        shortName: 'あなた',
        score: 0,
        fouls: 0,
        cooldownSec: 0,
        expression: 0,
        expressionTimer: 0,
        accentColor: 0xd93829,
        accentHex: '#d93829',
        winLines: ['お見事！', 'やったぁ！', '完璧！'],
        shockLines: [],
        foulLines: ['お手つき！', 'あっ！'],
      },
      kitsune: {
        id: 'kitsune',
        name: 'お稲荷キツネ',
        shortName: 'キツネ',
        score: 0,
        fouls: 0,
        cooldownSec: 0,
        expression: 0,
        expressionTimer: 0,
        accentColor: 0xe66a2e,
        accentHex: '#e66a2e',
        winLines: ['コン♪ いただき！', 'ふふっ、早いよ！', 'やったコン！'],
        shockLines: ['コンっ！？はやっ！', 'あっ、取られた！', 'うそでしょ！？'],
        foulLines: ['あわわ、お手つき！', 'コンッ…間違えた！'],
      },
      tengu: {
        id: 'tengu',
        name: '天狗の達人',
        shortName: '天狗',
        score: 0,
        fouls: 0,
        cooldownSec: 0,
        expression: 0,
        expressionTimer: 0,
        accentColor: 0x2c4a8a,
        accentHex: '#2c4a8a',
        winLines: ['わっはっは！見事！', 'まだまだ甘いな！', '電光石火じゃ！'],
        shockLines: ['ぬわっ！？先を越された！', 'な、何ィ！？', 'おのれ、速い！'],
        foulLines: ['むっ、お手つきじゃ！', 'くっ…焦ったわい！'],
      },
      neko: {
        id: 'neko',
        name: '招き猫の若旦那',
        shortName: '招き猫',
        score: 0,
        fouls: 0,
        cooldownSec: 0,
        expression: 0,
        expressionTimer: 0,
        accentColor: 0x1f6e48,
        accentHex: '#1f6e48',
        winLines: ['いただきニャ！', '福が来たニャ♪', 'お先に失礼ニャ！'],
        shockLines: ['ニャッ！？取られた！', 'ひゃあ、速いニャ！', 'しまったニャ！'],
        foulLines: ['ニャア！お手つき！', 'やっちゃったニャ…'],
      },
    };
  }

  private getSlotFrameName(slotIndex: number): string {
    return `slot_${slotIndex}`;
  }

  /**
   * Bakes static UI shapes (CPU portrait rings, nameplates, speech bubble, player badge)
   * into a single 512x256 Power-of-Two texture atlas once at startup.
   * Eliminates all Phaser.GameObjects.Graphics and Rectangle objects so WebGL never flushes sprite batches!
   */
  private bakeUiAtlas(): void {
    if (this.textures.exists(UI_ATLAS_KEY)) return;
    const tex = this.textures.createCanvas(UI_ATLAS_KEY, 512, 256);
    if (!tex) return;

    const ctx = tex.getContext();
    ctx.clearRect(0, 0, 512, 256);

    const drawRoundedRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      r: number,
      fill: string,
      stroke: string,
      lineW: number,
    ) => {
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

    // Row 1 (y: 0..128): 3 CPU portrait rings (128x128 each)
    const ringDefs: Array<{ name: string; color: string; x: number }> = [
      { name: 'ring_kitsune', color: '#e66a2e', x: 0 },
      { name: 'ring_tengu', color: '#2c4a8a', x: 128 },
      { name: 'ring_neko', color: '#1f6e48', x: 256 },
    ];
    for (const rd of ringDefs) {
      const cx = rd.x + 64;
      const cy = 64;
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 243, 224, 0.94)';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = rd.color;
      ctx.stroke();
      tex.add(rd.name, 0, rd.x, 0, 128, 128);
    }

    // Nameplate (120x32 at x:388, y:8)
    drawRoundedRect(390, 10, 116, 28, 4, 'rgba(35, 25, 20, 0.9)', '#d9a441', 2.5);
    tex.add('nameplate', 0, 388, 8, 120, 32);

    // Speech bubble background (240x48 at x:4, y:136)
    drawRoundedRect(6, 138, 236, 44, 10, 'rgba(255, 250, 240, 0.96)', '#231914', 2.5);
    tex.add('bubble_bg', 0, 4, 136, 240, 48);

    // Player bottom badge (320x56 at x:4, y:192)
    drawRoundedRect(6, 194, 316, 52, 12, 'rgba(35, 25, 20, 0.88)', '#d9a441', 2.5);
    tex.add('player_badge', 0, 4, 192, 320, 56);

    tex.refresh();
  }

  /**
   * Bakes up to 24 dealt torifuda cards (base art + baked drop shadow + vertical calligraphy)
   * into a single 1024x1024 Power-of-Two WebGL CanvasTexture atlas.
   * Result: 4MB VRAM (4x smaller), 1 GPU upload per match, hardware mipmaps enabled, and 1 draw call for all 24 cards.
   */
  private bakeCardAtlas(poems: Poem[]): void {
    let canvasTex: Phaser.Textures.CanvasTexture | null;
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
      canvasTex = this.textures.get(CARD_ATLAS_KEY) as Phaser.Textures.CanvasTexture;
    }
    if (!canvasTex) return;

    const ctx = canvasTex.getContext();
    ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

    const baseSrc = this.textures.get('torifuda_base').getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const colXs = [118, 82, 46];
    const topY = 38;
    const bottomY = CARD_H - 26;
    const availH = bottomY - topY;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const countToBake = Math.min(CARDS_PER_MATCH, poems.length);
    for (let idx = 0; idx < countToBake; idx++) {
      const poem = poems[idx];
      const colIdx = idx % ATLAS_COLS;
      const rowIdx = Math.floor(idx / ATLAS_COLS);
      const ox = colIdx * STRIDE_X + 1;
      const oy = rowIdx * STRIDE_Y + 1;

      // Baked soft drop shadow directly in the atlas cell (eliminates 24 Rectangle draw calls!)
      ctx.fillStyle = 'rgba(26, 18, 12, 0.32)';
      ctx.fillRect(ox + SHADOW_OX, oy + SHADOW_OY, CARD_W, CARD_H);

      // Draw cropped torifuda_base (body sits at x0:12, y0:86, w:232, h:339 in 256x512 source)
      ctx.drawImage(baseSrc, 12, 86, 232, 339, ox, oy, CARD_W, CARD_H);

      // Subtle warm paper highlight inside border
      ctx.fillStyle = 'rgba(255, 250, 236, 0.16)';
      ctx.fillRect(ox + 13, oy + 13, CARD_W - 26, CARD_H - 26);

      // Traditional 3-column vertical hiragana (right-to-left)
      const cols = poem.shimoLines;
      for (let c = 0; c < 3; c++) {
        const chars = Array.from(cols[c] ?? '');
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

          ctx.fillStyle = 'rgba(30, 20, 12, 0.14)';
          ctx.fillText(ch, cx + 1, cy + 1);

          ctx.fillStyle = '#1b1410';
          ctx.fillText(ch, cx, cy);
        }
      }
    }

    canvasTex.refresh();
  }

  private createTitleDecorCards(): void {
    for (let i = 0; i < TITLE_DECOR_INDICES.length; i++) {
      const img = this.add
        .image(0, 0, CARD_ATLAS_KEY, this.getSlotFrameName(i))
        .setDepth(3)
        .setAlpha(0.88);
      this.decorCards.push(img);
    }
  }

  private createCpuWidgets(): void {
    const defs: Array<{ id: Exclude<ParticipantId, 'player'>; tex: string; ringFrame: string }> = [
      { id: 'kitsune', tex: 'cpu_kitsune', ringFrame: 'ring_kitsune' },
      { id: 'tengu', tex: 'cpu_tengu', ringFrame: 'ring_tengu' },
      { id: 'neko', tex: 'cpu_neko', ringFrame: 'ring_neko' },
    ];

    for (const def of defs) {
      const p = this.participants[def.id];
      const container = this.add.container(0, 0).setDepth(18);

      const ring = this.add.image(0, 0, UI_ATLAS_KEY, def.ringFrame).setOrigin(0.5, 0.5);
      const portrait = this.add.sprite(0, 0, def.tex, 0).setOrigin(0.5, 0.5);

      const namePlate = this.add.image(0, 44, UI_ATLAS_KEY, 'nameplate').setOrigin(0.5, 0.5);

      const nameText = this.add
        .text(0, 44, p.shortName, {
          fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#faf3e0',
        })
        .setOrigin(0.5, 0.5);

      const scoreText = this.add
        .text(36, -34, '0枚', {
          fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#fffaf0',
          backgroundColor: p.accentHex,
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5, 0.5);

      // Comical reaction speech bubble (hidden with visible=false when inactive to save draw calls)
      const bubbleContainer = this.add.container(0, -64).setDepth(26).setAlpha(0).setVisible(false);
      const bubbleBg = this.add.image(0, 0, UI_ATLAS_KEY, 'bubble_bg').setOrigin(0.5, 0.5);
      const bubbleText = this.add
        .text(0, 0, '', {
          fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#231914',
        })
        .setOrigin(0.5, 0.5);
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
        baseY: 0,
      };
    }
  }

  private createPlayerBadge(): void {
    this.playerBadgeContainer = this.add.container(0, 0).setDepth(18);
    this.playerBadgeBg = this.add.image(0, 0, UI_ATLAS_KEY, 'player_badge').setOrigin(0.5, 0.5);

    this.playerScoreText = this.add
      .text(0, -4, 'あなた：0枚', {
        fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#faf3e0',
      })
      .setOrigin(0.5, 0.5);

    this.playerStatusText = this.add
      .text(0, 15, '下の句の札をタップして取ろう！', {
        fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f6e2a1',
      })
      .setOrigin(0.5, 0.5);
    this.lastPlayerStatusStr = '下の句の札をタップして取ろう！';

    this.playerBadgeContainer.add([this.playerBadgeBg, this.playerScoreText, this.playerStatusText]);
  }

  private setArenaActorsVisible(visible: boolean): void {
    for (const id of ['kitsune', 'tengu', 'neko'] as const) {
      this.cpuWidgets[id]?.container.setVisible(visible);
    }
    this.playerBadgeContainer?.setVisible(visible);
    for (const dc of this.decorCards) {
      dc.setVisible(!visible && this.screenMode === 'title');
    }
  }

  private resetPooledVfx(): void {
    for (const bp of this.burstPool) {
      bp.active = false;
      bp.sprite.setVisible(false);
    }
    for (const id of ['player', 'kitsune', 'tengu', 'neko'] as ParticipantId[]) {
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

  public startMatch(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.screenMode = 'playing';
    this.roundPhase = 'intro';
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

    // Reset scores & expressions
    this.initParticipants();
    this.updateScoreLabels();
    for (const id of ['kitsune', 'tengu', 'neko'] as const) {
      this.setCpuExpression(id, 0, 0);
      const w = this.cpuWidgets[id];
      if (w) {
        this.tweens.killTweensOf(w.bubbleContainer);
        w.bubbleContainer.setAlpha(0).setVisible(false);
      }
    }

    // Clear previous cards
    for (const c of this.cards) {
      this.tweens.killTweensOf(c.sprite);
      c.sprite.destroy();
    }
    this.cards = [];

    // Sample & shuffle 24 poems from all 100 and bake them into the 24-slot POT atlas
    const shuffledPoems = Phaser.Utils.Array.Shuffle([...HYAKUNIN_ISSHU]).slice(0, CARDS_PER_MATCH);
    this.bakeCardAtlas(shuffledPoems);
    this.readingQueue = Phaser.Utils.Array.Shuffle([...shuffledPoems]);

    // Create interactive torifuda cards (all 24 share CARD_ATLAS_KEY -> 1 GPU batch!)
    for (let i = 0; i < shuffledPoems.length; i++) {
      const poem = shuffledPoems[i];
      const sprite = this.add
        .image(0, 0, CARD_ATLAS_KEY, this.getSlotFrameName(i))
        .setOrigin(0.5, 0.5)
        .setDepth(10);

      sprite.setInteractive({ useHandCursor: true });
      const cardEntity: CardEntity = {
        poem,
        slotIndex: i,
        sprite,
        taken: false,
        hovered: false,
        hoverAmount: 0,
        baseX: 0,
        baseY: 0,
        baseScale: 0.35,
        baseAngle: Phaser.Math.FloatBetween(-2.2, 2.2),
      };

      sprite.on('pointerdown', () => {
        this.onPlayerTapCard(cardEntity);
      });
      sprite.on('pointerover', () => {
        if (!cardEntity.taken && this.screenMode === 'playing' && this.roundPhase === 'reading') {
          cardEntity.hovered = true;
          sprite.setDepth(14);
        }
      });
      sprite.on('pointerout', () => {
        if (!cardEntity.taken) {
          cardEntity.hovered = false;
          sprite.setDepth(10);
        }
      });

      this.cards.push(cardEntity);
    }

    this.setArenaActorsVisible(true);
    this.layout(this.scale.width, this.scale.height);

    // Subtle deal-in animation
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
        ease: 'Back.easeOut',
      });
    }

    this.uiHooks.onScreenChange('playing');
    this.uiHooks.onHudUpdate(CARDS_PER_MATCH, CARDS_PER_MATCH, this.difficulty);
    this.uiHooks.onYomifudaUpdate('試合開始', '', 'まもなく読み上げます…', '耳を澄ませてお待ちください', false);
    this.audio.playRoundStart();
  }

  public returnToTitle(): void {
    this.speech.cancel();
    this.screenMode = 'title';
    this.roundPhase = 'idle';
    this.currentPoem = null;
    this.resetPooledVfx();

    for (const c of this.cards) {
      this.tweens.killTweensOf(c.sprite);
      c.sprite.destroy();
    }
    this.cards = [];

    // Reuse already-baked 1024x1024 atlas slots 0..6 for title decor cards (0ms baking, 0 GPU texture uploads)
    this.setArenaActorsVisible(false);
    this.layout(this.scale.width, this.scale.height);
    this.uiHooks.onScreenChange('title');
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public getState(): GameHandleState {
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
        neko: this.participants?.neko?.score ?? 0,
      },
      player: {
        score: this.participants?.player?.score ?? 0,
        fouls: this.participants?.player?.fouls ?? 0,
        cooldownSec: Number((this.participants?.player?.cooldownSec ?? 0).toFixed(2)),
      },
    };
  }

  public stepSimulation(dt: number): void {
    if (this.paused) return;

    const isPlaying = this.screenMode === 'playing';
    const w = this.scale.width;
    const h = this.scale.height;

    // Throttle drifting plum blossoms to ~30fps on idle title/result screens to save GPU/battery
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
          p.sprite.x = Phaser.Math.Between(0, Math.max(100, w));
        }
        if (p.sprite.x < -30) p.sprite.x = w + 30;
        if (p.sprite.x > w + 30) p.sprite.x = -30;
      }
    }

    // Update pooled capture burst particles (zero GC, zero tweens)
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

    // Zero-allocation smooth hover scale lerp for active cards
    const hoverStep = Math.min(1, dt * 18);
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (card.taken) continue;
      const target = card.hovered && this.roundPhase === 'reading' ? 1 : 0;
      if (card.hoverAmount !== target) {
        card.hoverAmount += (target - card.hoverAmount) * hoverStep;
        if (Math.abs(target - card.hoverAmount) < 0.01) {
          card.hoverAmount = target;
        }
        const s = card.baseScale * (1 + 0.07 * card.hoverAmount);
        card.sprite.setScale(s);
      }
    }

    // Update cooldowns & expression return-to-neutral timers
    const ids: ParticipantId[] = ['player', 'kitsune', 'tengu', 'neko'];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const part = this.participants[id];
      if (part.cooldownSec > 0) {
        part.cooldownSec = Math.max(0, part.cooldownSec - dt);
        if (id === 'player') {
          this.updatePlayerStatusLabel();
        }
      }
      if (part.expressionTimer > 0) {
        part.expressionTimer -= dt;
        if (part.expressionTimer <= 0 && id !== 'player') {
          this.setCpuExpression(id, 0, 0);
        }
      }
    }

    if (this.roundPhase === 'intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.beginNextPoem();
      }
    } else if (this.roundPhase === 'reading') {
      this.readingElapsed += dt;
      this.updateYomifudaReveal();
      this.updateCpuDecisions();
    } else if (this.roundPhase === 'captured') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.roundIndex >= this.readingQueue.length) {
          this.finishMatch();
        } else {
          this.roundPhase = 'intro';
          this.phaseTimer = 0.55;
          this.audio.playRoundStart();
          this.uiHooks.onYomifudaUpdate(
            `第 ${this.roundIndex + 1} 首`,
            '',
            '次の札を読み上げます…',
            '',
            false,
          );
        }
      }
    }
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(0.1, delta / 1000);
    this.stepSimulation(dt);
  }

  private beginNextPoem(): void {
    if (this.roundIndex >= this.readingQueue.length) {
      this.finishMatch();
      return;
    }

    this.currentPoem = this.readingQueue[this.roundIndex];
    this.roundIndex += 1;
    this.roundPhase = 'reading';
    this.readingElapsed = 0;
    this.lastRevealedChars = -1;

    // Schedule CPU AI plans using dynamic kimari-ji
    this.scheduleCpuPlans(this.currentPoem);

    // Speak aloud in Japanese
    this.speech.readPoem(this.currentPoem.kamiReading, this.currentPoem.shimoReading);
    this.updateYomifudaReveal();
  }

  private scheduleCpuPlans(poem: Poem): void {
    const remainingPoems = this.cards.filter((c) => !c.taken).map((c) => c.poem);
    const dynamicKimarijiLen = computeDynamicKimarijiLen(poem, remainingPoems);
    const kimarijiTimeSec = dynamicKimarijiLen / CHARS_PER_SEC;
    const kamiEndTimeSec = poem.kamiReading.length / CHARS_PER_SEC;

    const cpuIds: Array<Exclude<ParticipantId, 'player'>> = ['kitsune', 'tengu', 'neko'];
    this.cpuPlans = cpuIds.map((id) => {
      const speedBias = id === 'tengu' ? 0.9 : id === 'kitsune' ? 0.98 : 1.05;
      let triggerElapsed: number;
      let foulChance: number;

      if (this.difficulty === 'easy') {
        triggerElapsed = kamiEndTimeSec + Phaser.Math.FloatBetween(0.9, 2.9) * speedBias;
        foulChance = 0.12;
      } else if (this.difficulty === 'normal') {
        triggerElapsed = Math.max(1.5, kimarijiTimeSec + Phaser.Math.FloatBetween(1.45, 3.0) * speedBias);
        foulChance = 0.06;
      } else {
        const earlyGamble = id === 'tengu' && Math.random() < 0.2 ? -0.18 : 0;
        triggerElapsed = Math.max(
          0.55,
          kimarijiTimeSec + earlyGamble + Phaser.Math.FloatBetween(0.38, 1.08) * speedBias,
        );
        foulChance = 0.03;
      }

      const willFoul = remainingPoems.length > 2 && Math.random() < foulChance;
      const foulElapsed = willFoul
        ? Math.max(0.8, triggerElapsed - Phaser.Math.FloatBetween(0.35, 0.85))
        : 999;

      return {
        id,
        triggerElapsed,
        willFoul,
        foulElapsed,
        fouledThisRound: false,
      };
    });
  }

  private updateYomifudaReveal(): void {
    if (!this.currentPoem) return;
    const fullStr = `${this.currentPoem.kamiReading}　${this.currentPoem.shimoReading}`;
    const revealedCount = Math.min(fullStr.length, Math.max(1, Math.floor(this.readingElapsed * CHARS_PER_SEC) + 1));

    if (revealedCount === this.lastRevealedChars) return;
    this.lastRevealedChars = revealedCount;

    const visible = fullStr.slice(0, revealedCount);
    const kLen = this.currentPoem.kimariji.length;

    let kimarijiText = '';
    let restText = visible;
    if (this.difficulty === 'easy') {
      kimarijiText = visible.slice(0, Math.min(kLen, visible.length));
      restText = visible.slice(kimarijiText.length);
    }

    const sub =
      this.difficulty === 'easy'
        ? `決まり字：「${this.currentPoem.kimariji}」 ／ ${this.currentPoem.poet}`
        : `詠み人：${this.currentPoem.poet}`;

    this.uiHooks.onYomifudaUpdate(
      `第 ${this.roundIndex} 首・読み上げ中`,
      kimarijiText,
      restText,
      sub,
      false,
      this.currentPoem.artIndex,
      { text: this.currentPoem.goro, reading: this.currentPoem.goroReading, kimariji: this.currentPoem.kimariji },
    );
  }

  private updateCpuDecisions(): void {
    if (!this.currentPoem) return;
    for (let i = 0; i < this.cpuPlans.length; i++) {
      const plan = this.cpuPlans[i];
      const part = this.participants[plan.id];
      if (part.cooldownSec > 0) continue;

      if (plan.willFoul && !plan.fouledThisRound && this.readingElapsed >= plan.foulElapsed) {
        plan.fouledThisRound = true;
        const wrongCards = this.cards.filter((c) => !c.taken && c.poem.id !== this.currentPoem!.id);
        if (wrongCards.length > 0) {
          const wrong = Phaser.Utils.Array.GetRandom(wrongCards);
          this.triggerFoul(plan.id, wrong);
          continue;
        }
      }

      if (this.readingElapsed >= plan.triggerElapsed) {
        const targetCard = this.cards.find((c) => !c.taken && c.poem.id === this.currentPoem!.id);
        if (targetCard) {
          this.captureCard(plan.id, targetCard);
          return;
        }
      }
    }
  }

  private onPlayerTapCard(card: CardEntity): void {
    if (this.screenMode !== 'playing' || this.roundPhase !== 'reading' || card.taken || !this.currentPoem) {
      return;
    }
    if (this.participants.player.cooldownSec > 0) {
      this.shakeObject(this.playerBadgeContainer, this.playerAnchor.x, 6);
      return;
    }

    if (card.poem.id === this.currentPoem.id) {
      this.captureCard('player', card);
    } else {
      this.triggerFoul('player', card);
    }
  }

  private showFloatingCallout(x: number, y: number, label: string, isFoul: boolean): void {
    if (this.calloutPool.length === 0) return;
    const txt = this.calloutPool[this.calloutCursor % this.calloutPool.length];
    this.calloutCursor = (this.calloutCursor + 1) % this.calloutPool.length;

    this.tweens.killTweensOf(txt);
    txt
      .setText(label)
      .setPosition(x, y)
      .setAlpha(1)
      .setScale(1)
      .setAngle(isFoul ? Phaser.Math.FloatBetween(-8, 8) : 0)
      .setBackgroundColor(isFoul ? '#c93326' : '')
      .setPadding(isFoul ? { x: 8, y: 4 } : { x: 0, y: 0 })
      .setStroke(isFoul ? '#5c0e08' : '#8e1e15', isFoul ? 2 : 5)
      .setFontSize(isFoul ? '18px' : '22px')
      .setVisible(true);

    this.tweens.add({
      targets: txt,
      y: y - (isFoul ? 28 : 54),
      alpha: 0,
      scale: 1.16,
      duration: isFoul ? 900 : 1000,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        txt.setVisible(false);
      },
    });
  }

  private triggerFoul(who: ParticipantId, wrongCard: CardEntity): void {
    const part = this.participants[who];
    part.fouls += 1;
    part.cooldownSec = 1.6;

    this.audio.playSlide();
    this.audio.playFoul();
    navigator.vibrate?.(40);

    // Quick reaching hand that stops short in embarrassment
    this.animateHandReach(who, wrongCard.baseX, wrongCard.baseY, true);

    // Wobble the wrong card + pooled red "お手つき！" stamp
    this.shakeObject(wrongCard.sprite, wrongCard.baseX, 8);
    this.showFloatingCallout(wrongCard.baseX, wrongCard.baseY, '✕ お手つき！', true);

    if (who === 'player') {
      this.updatePlayerStatusLabel();
      this.shakeObject(this.playerBadgeContainer, this.playerAnchor.x, 8);
      const smirker = Phaser.Utils.Array.GetRandom(['kitsune', 'tengu', 'neko'] as const);
      this.setCpuExpression(smirker, 1, 0.9);
    } else {
      this.setCpuExpression(who, 3, 1.5);
      this.showCpuBubble(who, Phaser.Utils.Array.GetRandom(part.foulLines));
    }
  }

  private captureCard(winner: ParticipantId, card: CardEntity): void {
    if (card.taken || !this.currentPoem) return;

    card.taken = true;
    card.hovered = false;
    card.sprite.disableInteractive();
    this.roundPhase = 'captured';
    this.phaseTimer = 2.05;

    const part = this.participants[winner];
    part.score += 1;
    this.updateScoreLabels();

    let remaining = 0;
    for (let i = 0; i < this.cards.length; i++) {
      if (!this.cards[i].taken) remaining++;
    }
    this.uiHooks.onHudUpdate(remaining, CARDS_PER_MATCH, this.difficulty);

    // SFX: tatami slide "シュッ！" + crisp slap "パシッ！" + win chime
    this.audio.playSlide();
    this.time.delayedCall(90, () => {
      this.audio.playSlap();
      if (winner === 'player') {
        this.audio.playCapture();
        navigator.vibrate?.(20);
      } else {
        this.audio.playCpuTake();
      }
    });

    // Speak 2nd half (下の句) + celebratory winner callout
    this.speech.speakCaptureCallout(this.currentPoem.shimoReading, part.shortName, winner === 'player');

    // Update Yomifuda Banner with 2nd half (下の句) + winner
    const winnerBannerText =
      winner === 'player' ? '★ あなたが獲得！ ★' : `${part.name}が獲得！`;
    this.uiHooks.onYomifudaUpdate(
      winnerBannerText,
      '',
      `「${this.currentPoem.shimo}」`,
      `上の句：${this.currentPoem.kami}（${this.currentPoem.poet}）`,
      true,
      this.currentPoem.artIndex,
      { text: this.currentPoem.goro, reading: this.currentPoem.goroReading, kimariji: this.currentPoem.kimariji },
    );

    // Stylized reaching hand shoots across the tatami!
    this.animateHandReach(winner, card.baseX, card.baseY, false);

    // Celebratory pooled burst of plum blossoms at card impact
    this.spawnCaptureBurst(card.baseX, card.baseY, winner === 'player');

    // Fly card toward winner's stack after hand slaps it
    const dest = this.getParticipantAnchor(winner);
    card.sprite.setDepth(24);
    this.tweens.killTweensOf(card.sprite);
    this.tweens.add({
      targets: card.sprite,
      x: dest.x,
      y: dest.y,
      scaleX: card.baseScale * 0.48,
      scaleY: card.baseScale * 0.48,
      angle: card.baseAngle + Phaser.Math.Between(-35, 35),
      alpha: 0,
      delay: 140,
      duration: 460,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        card.sprite.setVisible(false);
      },
    });

    // Floating capture label (pooled)
    this.showFloatingCallout(
      card.baseX,
      card.baseY - 12,
      winner === 'player' ? 'お見事！' : `${part.shortName}獲得！`,
      false,
    );

    // Expressive CPU reactions!
    for (const id of ['kitsune', 'tengu', 'neko'] as const) {
      if (id === winner) {
        this.setCpuExpression(id, 1, 1.85);
        this.showCpuBubble(id, Phaser.Utils.Array.GetRandom(this.participants[id].winLines));
      } else {
        this.setCpuExpression(id, 2, 1.5);
        if (winner === 'player' || Math.random() < 0.55) {
          this.showCpuBubble(id, Phaser.Utils.Array.GetRandom(this.participants[id].shockLines));
        }
      }
    }
  }

  private animateHandReach(who: ParticipantId, targetX: number, targetY: number, isFoul: boolean): void {
    const hand = this.handPool[who];
    if (!hand) return;

    const start = this.getParticipantAnchor(who);
    const angleRad = Math.atan2(targetY - start.y, targetX - start.x);
    const rotation = angleRad + Math.PI / 2;

    this.tweens.killTweensOf(hand);
    hand
      .setPosition(start.x, start.y)
      .setRotation(rotation)
      .setScale(Math.min(0.62, Math.max(0.36, this.scale.height / 1350)))
      .setAlpha(1)
      .setVisible(true);

    this.tweens.add({
      targets: hand,
      x: targetX,
      y: targetY,
      duration: isFoul ? 115 : 130,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: hand,
          x: start.x,
          y: start.y,
          alpha: 0.2,
          delay: isFoul ? 90 : 170,
          duration: 210,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            hand.setVisible(false);
          },
        });
      },
    });
  }

  private spawnCaptureBurst(x: number, y: number, isPlayer: boolean): void {
    const count = isPlayer ? 9 : 5;
    let spawned = 0;
    for (let i = 0; i < this.burstPool.length && spawned < count; i++) {
      const bp = this.burstPool[i];
      if (bp.active) continue;

      const ang = (Math.PI * 2 * spawned) / count + Phaser.Math.FloatBetween(-0.22, 0.22);
      const speed = Phaser.Math.FloatBetween(120, 260);
      bp.active = true;
      bp.vx = Math.cos(ang) * speed;
      bp.vy = Math.sin(ang) * speed;
      bp.vRot = Phaser.Math.FloatBetween(-4.5, 4.5);
      bp.life = 0;
      bp.maxLife = Phaser.Math.FloatBetween(0.45, 0.62);
      bp.startScale = Phaser.Math.FloatBetween(0.08, 0.14);

      bp.sprite
        .setPosition(x, y)
        .setRotation(Phaser.Math.FloatBetween(0, Math.PI * 2))
        .setAlpha(1)
        .setScale(bp.startScale)
        .setVisible(true);

      spawned++;
    }
  }

  private setCpuExpression(id: Exclude<ParticipantId, 'player'>, frame: ExpressionIndex, durationSec: number): void {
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
        ease: 'Quad.easeOut',
      });
    } else if (frame === 2 || frame === 3) {
      this.shakeObject(widget.container, widget.baseX, 6);
    }
  }

  private showCpuBubble(id: Exclude<ParticipantId, 'player'>, text: string): void {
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
      ease: 'Back.easeOut',
      onComplete: () => {
        this.tweens.add({
          targets: widget.bubbleContainer,
          alpha: 0,
          delay: 1200,
          duration: 260,
          onComplete: () => {
            widget.bubbleContainer.setVisible(false);
          },
        });
      },
    });
  }

  private shakeObject(
    target: Phaser.GameObjects.Components.Transform,
    baseX: number,
    intensity: number,
  ): void {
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
      },
    });
  }

  private updateScoreLabels(): void {
    this.playerScoreText?.setText(`あなた：${this.participants.player.score}枚`);
    this.updatePlayerStatusLabel();

    for (const id of ['kitsune', 'tengu', 'neko'] as const) {
      const w = this.cpuWidgets[id];
      if (w) {
        w.scoreText.setText(`${this.participants[id].score}枚`);
      }
    }
  }

  private updatePlayerStatusLabel(): void {
    if (!this.playerStatusText) return;
    const cd = this.participants.player.cooldownSec;
    const nextText =
      cd > 0 ? `お手つき中… (${cd.toFixed(1)}秒)` : '下の句の札をタップして取ろう！';
    if (nextText === this.lastPlayerStatusStr) return;

    this.lastPlayerStatusStr = nextText;
    this.playerStatusText.setText(nextText);
    this.playerStatusText.setColor(cd > 0 ? '#ff8a80' : '#f6e2a1');
  }

  private finishMatch(): void {
    this.roundPhase = 'finished';
    this.screenMode = 'gameover';
    this.currentPoem = null;
    this.speech.cancel();
    this.audio.playFanfare();

    // Lightweight pooled celebratory blossom shower
    for (let i = 0; i < 6; i++) {
      this.time.delayedCall(i * 110, () => {
        if (this.screenMode !== 'gameover') return;
        this.spawnCaptureBurst(
          Phaser.Math.Between(60, Math.max(120, this.scale.width - 60)),
          Phaser.Math.Between(80, Math.max(140, this.scale.height - 80)),
          false,
        );
      });
    }

    const rankings = Object.values(this.participants).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.fouls - b.fouls;
    });

    this.uiHooks.onScreenChange('gameover');
    this.uiHooks.onMatchEnd(rankings, this.difficulty);
  }

  private getParticipantAnchor(who: ParticipantId): { x: number; y: number } {
    if (who === 'player') {
      return { x: this.playerAnchor.x, y: this.playerAnchor.y };
    }
    const w = this.cpuWidgets[who];
    return w ? { x: w.baseX, y: w.baseY } : { x: this.scale.width / 2, y: 0 };
  }

  private layout(width: number, height: number): void {
    if (!this.bgImage || width <= 0 || height <= 0) return;

    // Cover-scale tatami arena background
    const bgScale = Math.max(width / 2048, height / 1024);
    this.bgImage.setPosition(width / 2, height / 2).setScale(bgScale);

    // Position decorative fanned cards for Title screen
    const decorCount = this.decorCards.length;
    const decorScale = Math.min(width, height) / 930;
    for (let i = 0; i < decorCount; i++) {
      const t = i / Math.max(1, decorCount - 1) - 0.5;
      const cx = width / 2 + t * Math.min(width * 0.72, 680);
      const cy = height * 0.84 + Math.abs(t) * 44;
      this.decorCards[i]
        .setPosition(cx, cy)
        .setScale(Math.max(0.42, decorScale))
        .setAngle(t * 28);
    }

    const isPortrait = height > width;
    const isShortLandscape = !isPortrait && height < 480;

    // Position CPU widgets & player badge based on orientation
    const portraitRadius = isPortrait ? 30 : isShortLandscape ? 27 : 38;
    const portraitScale = (portraitRadius * 2) / 256;

    const kitsuneW = this.cpuWidgets.kitsune;
    const tenguW = this.cpuWidgets.tengu;
    const nekoW = this.cpuWidgets.neko;

    const styleWidget = (w: CpuWidget | undefined, x: number, y: number, bubbleOffsetY: number) => {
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
      w.nameText.setPosition(0, plateY).setFontSize(isPortrait ? '11px' : '12px');
      w.scoreText.setPosition(portraitRadius * 0.85, -portraitRadius * 0.78).setFontSize(isPortrait ? '12px' : '14px');
      w.bubbleContainer.setPosition(0, bubbleOffsetY);
    };

    let gridLeft: number;
    let gridRight: number;
    let gridTop: number;
    let gridBottom: number;
    let cols: number;
    let rows: number;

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

    // Position & size baked player bottom badge (0 vector redraws)
    const badgeW = isShortLandscape ? 230 : Math.min(310, width - 32);
    const badgeH = isShortLandscape ? 38 : 48;
    this.playerBadgeContainer.setPosition(this.playerAnchor.x, this.playerAnchor.y);
    this.playerBadgeBg.setDisplaySize(badgeW, badgeH);

    if (isShortLandscape) {
      this.playerScoreText.setPosition(0, 0).setFontSize('15px');
      this.playerStatusText.setVisible(false);
    } else {
      this.playerScoreText.setPosition(0, -8).setFontSize('17px');
      this.playerStatusText.setPosition(0, 12).setVisible(true);
    }

    // Position active torifuda cards in the central tatami arena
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
      const startX = gridLeft + (availW - totalGridW) / 2 + (CELL_W * scale) / 2;
      const startY = gridTop + (availH - totalGridH) / 2 + (CELL_H * scale) / 2;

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
}
