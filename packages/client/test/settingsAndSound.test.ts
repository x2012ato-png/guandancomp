import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SettingsModal } from '../src/SettingsModal.tsx';
import {
  TURN_SOUND_STORAGE_KEY,
  loadTurnSoundEnabled,
  saveTurnSoundEnabled,
  shouldPlayTurnSound,
  turnSoundKey,
  type TurnSoundInput,
} from '../src/turnSound.ts';

function baseTurn(overrides: Partial<TurnSoundInput> = {}): TurnSoundInput {
  return {
    roomId: '666888',
    handNo: 1,
    phase: 'playing',
    myDuty: 'play',
    turn: 0,
    isHuman: true,
    autoPlay: false,
    dealing: false,
    historyLength: 0,
    ...overrides,
  };
}

describe('turn alert sound logic', () => {
  it('generates a key only when it is an active human play turn outside dealing/autoPlay', () => {
    expect(turnSoundKey(baseTurn())).toBe('666888:1:0:0');
    expect(turnSoundKey(baseTurn({ dealing: true }))).toBeNull();
    expect(turnSoundKey(baseTurn({ autoPlay: true }))).toBeNull();
    expect(turnSoundKey(baseTurn({ isHuman: false }))).toBeNull();
    expect(turnSoundKey(baseTurn({ myDuty: null }))).toBeNull();
    expect(turnSoundKey(baseTurn({ phase: 'tribute', myDuty: 'tribute' }))).toBeNull();
  });

  it('fires once per turn transition and respects the sound toggle', () => {
    const firstTurn = turnSoundKey(baseTurn({ historyLength: 0 }));
    const nextTurn = turnSoundKey(baseTurn({ historyLength: 3 }));
    expect(shouldPlayTurnSound(null, firstTurn, true)).toBe(true);
    expect(shouldPlayTurnSound(firstTurn, firstTurn, true)).toBe(false);
    expect(shouldPlayTurnSound(firstTurn, null, true)).toBe(false);
    expect(shouldPlayTurnSound(null, nextTurn, true)).toBe(true);
    expect(shouldPlayTurnSound(firstTurn, nextTurn, true)).toBe(true);
    expect(shouldPlayTurnSound(null, firstTurn, false)).toBe(false);
  });

  it('persists turn sound setting and defaults to enabled', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    expect(loadTurnSoundEnabled(storage)).toBe(true);
    saveTurnSoundEnabled(false, storage);
    expect(store.get(TURN_SOUND_STORAGE_KEY)).toBe('off');
    expect(loadTurnSoundEnabled(storage)).toBe(false);
    saveTurnSoundEnabled(true, storage);
    expect(store.get(TURN_SOUND_STORAGE_KEY)).toBe('on');
    expect(loadTurnSoundEnabled(storage)).toBe(true);
  });
});

describe('SettingsModal', () => {
  it('renders room code, turn sound toggle, and compact landscape toggle', () => {
    const html = renderToStaticMarkup(createElement(SettingsModal, {
      roomId: '666888',
      turnSoundEnabled: true,
      compactLandscape: false,
      onToggleTurnSound: () => {},
      onTestTurnSound: () => {},
      onToggleCompactLandscape: () => {},
      onClose: () => {},
    }));
    expect(html).toContain('设置');
    expect(html).toContain('房间号');
    expect(html).toContain('666888');
    expect(html).toContain('出牌音效提醒');
    expect(html).toContain('试听');
    expect(html).toContain('紧凑横屏显示');
    expect(html).toContain('aria-label="出牌音效提醒"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-label="紧凑横屏显示"');
    expect(html).toContain('aria-checked="false"');
  });
});
