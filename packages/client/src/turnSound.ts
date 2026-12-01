import type { PendingDuty, Phase, Seat } from '@guandan/engine';

export const TURN_SOUND_STORAGE_KEY = 'guandan-turn-sound';

export interface TurnSoundInput {
  readonly roomId: string | null;
  readonly handNo: number | null;
  readonly phase: Phase | null;
  readonly myDuty: PendingDuty;
  readonly turn: Seat | null;
  readonly isHuman: boolean;
  readonly autoPlay: boolean;
  readonly dealing: boolean;
  readonly historyLength: number;
}

/** 读取本地存储的出牌音效开关，默认开启。 */
export function loadTurnSoundEnabled(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    return store?.getItem(TURN_SOUND_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveTurnSoundEnabled(enabled: boolean, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(TURN_SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // 忽略隐私模式等存储受限错误
  }
}

/** 生成当前“轮到真人玩家出牌”的唯一标识；非本人出牌回合返回 null。 */
export function turnSoundKey(input: TurnSoundInput): string | null {
  if (
    !input.roomId ||
    input.handNo === null ||
    input.phase !== 'playing' ||
    input.myDuty !== 'play' ||
    input.turn === null ||
    !input.isHuman ||
    input.autoPlay ||
    input.dealing
  ) {
    return null;
  }
  return `${input.roomId}:${input.handNo}:${input.turn}:${input.historyLength}`;
}

export function shouldPlayTurnSound(prevKey: string | null, nextKey: string | null, enabled: boolean): boolean {
  return enabled && nextKey !== null && nextKey !== prevKey;
}

type AudioContextCtor = typeof AudioContext;

let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const ctor: AudioContextCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!ctor) return null;
  if (!sharedContext || sharedContext.state === 'closed') {
    sharedContext = new ctor();
  }
  return sharedContext;
}

/** 在首次用户交互时解锁浏览器音频上下文。 */
export function unlockTurnAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // 忽略音频环境不可用的错误
  }
}

function scheduleChime(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const notes = [
    { freq: 784, start: 0, duration: 0.08, peak: 0.13 },
    { freq: 1046.5, start: 0.065, duration: 0.12, peak: 0.15 },
  ];
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(note.freq, now + note.start);
    gain.gain.setValueAtTime(0.0001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(note.peak, now + note.start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.01);
  }
}

/** 播放短促、柔和的轮到出牌提示音（约 0.19 秒）。 */
export function playTurnAlertSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => scheduleChime(ctx)).catch(() => {});
      return;
    }
    scheduleChime(ctx);
  } catch {
    // 忽略浏览器自动播放限制或无音频设备错误
  }
}
