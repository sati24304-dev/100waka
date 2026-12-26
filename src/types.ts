export type Difficulty = 'easy' | 'normal' | 'hard';

export type ParticipantId = 'player' | 'kitsune' | 'tengu' | 'neko';

/**
 * 0 = focused/normal, 1 = happy/triumphant, 2 = shocked/beaten, 3 = foul/flustered
 */
export type ExpressionIndex = 0 | 1 | 2 | 3;

export type ScreenMode = 'title' | 'playing' | 'gameover';

export interface Poem {
  id: number;
  poet: string;
  /** Display kami-no-ku (with kanji/kana) */
  kami: string;
  /** Pure hiragana kami-no-ku for voice reading & kimari-ji prediction */
  kamiReading: string;
  /** Display shimo-no-ku */
  shimo: string;
  /** Pure hiragana shimo-no-ku for TTS second-half callout */
  shimoReading: string;
  /** 3 vertical columns (right-to-left) for traditional torifuda calligraphy */
  shimoLines: [string, string, string];
  /** Classic kimari-ji prefix in hiragana */
  kimariji: string;
  /** Short mnemonic phrase linking kimari-ji to shimo-no-ku */
  goro: string;
  /** Hiragana reading of the mnemonic phrase */
  goroReading: string;
  /** Unique index (0..99) into assets/sprites/yomifuda_poets_10x10.png (10x10 grid) */
  artIndex: number;
}

export interface ParticipantState {
  id: ParticipantId;
  name: string;
  shortName: string;
  score: number;
  fouls: number;
  cooldownSec: number;
  expression: ExpressionIndex;
  expressionTimer: number;
  accentColor: number;
  accentHex: string;
  winLines: string[];
  shockLines: string[];
  foulLines: string[];
}

export interface GameHandleState {
  screen: ScreenMode;
  difficulty: Difficulty;
  score: number;
  lives: number;
  remainingCards: number;
  roundIndex: number;
  totalCards: number;
  currentPoemId: number | null;
  roundPhase: string;
  scores: Record<ParticipantId, number>;
  player: {
    score: number;
    fouls: number;
    cooldownSec: number;
  };
}

export interface GameHandle {
  state: GameHandleState;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startMatch(difficulty?: Difficulty): void;
  returnToTitle(): void;
  openStudy?(): void;
  closeStudy?(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
