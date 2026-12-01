import { useEffect, useRef, useState } from 'react';

export interface SettingsModalProps {
  roomId: string;
  turnSoundEnabled: boolean;
  compactLandscape: boolean;
  onToggleTurnSound: (enabled: boolean) => void;
  onTestTurnSound: () => void;
  onToggleCompactLandscape: (enabled: boolean) => void;
  onClose: () => void;
}

export function SettingsModal({
  roomId,
  turnSoundEnabled,
  compactLandscape,
  onToggleTurnSound,
  onTestTurnSound,
  onToggleCompactLandscape,
  onClose,
}: SettingsModalProps) {
  const [copied, setCopied] = useState(false);
  const backdropPressed = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function copyRoomId() {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(roomId).then(() => setCopied(true)).catch(() => {});
  }

  return <div
    className="settings-overlay"
    onMouseDown={event => { backdropPressed.current = event.target === event.currentTarget; }}
    onClick={event => {
      const shouldClose = backdropPressed.current && event.target === event.currentTarget;
      backdropPressed.current = false;
      if (shouldClose) onClose();
    }}
  >
    <section
      className="settings-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={event => event.stopPropagation()}
    >
      <div className="settings-header">
        <div>
          <span className="eyebrow">SETTINGS</span>
          <h2 id="settings-title">设置</h2>
        </div>
        <button type="button" className="settings-close" aria-label="关闭设置" onClick={onClose}>×</button>
      </div>

      <div className="settings-list">
        <div className="settings-item">
          <div className="settings-item-text">
            <strong>房间号</strong>
            <small>分享房间号邀请好友加入</small>
          </div>
          <div className="settings-roomcode">
            <strong className="roomid">{roomId}</strong>
            <button type="button" className="settings-sub-button" onClick={copyRoomId}>
              {copied ? '已复制' : '复制'}
            </button>
          </div>
        </div>

        <div className="settings-item">
          <div className="settings-item-text">
            <strong>出牌音效提醒</strong>
            <small>轮到你出牌时播放短促提示音（托管时不提示）</small>
          </div>
          <div className="settings-item-actions">
            <button type="button" className="settings-sub-button" onClick={onTestTurnSound}>试听</button>
            <button
              type="button"
              role="switch"
              aria-checked={turnSoundEnabled}
              aria-label="出牌音效提醒"
              className="settings-switch"
              onClick={() => onToggleTurnSound(!turnSoundEnabled)}
            >
              {turnSoundEnabled ? '已开启' : '已关闭'}
            </button>
          </div>
        </div>

        <div className="settings-item">
          <div className="settings-item-text">
            <strong>紧凑横屏显示</strong>
            <small>横屏时隐藏牌桌中央提示文字并压缩牌桌高度</small>
          </div>
          <div className="settings-item-actions">
            <button
              type="button"
              role="switch"
              aria-checked={compactLandscape}
              aria-label="紧凑横屏显示"
              className="settings-switch"
              onClick={() => onToggleCompactLandscape(!compactLandscape)}
            >
              {compactLandscape ? '已开启' : '已关闭'}
            </button>
          </div>
        </div>
      </div>

      <div className="settings-actions">
        <button type="button" className="primary" onClick={onClose}>完成</button>
      </div>
    </section>
  </div>;
}
