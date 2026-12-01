import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import { beats, cardLabel, cardOf, comboLabel, interpret, isWild, rankLabel, sortHand, suitLabel, validReturnCards, validTributeCards, type CardId, type Play, type Seat } from '@guandan/engine';
import { CHAT_HISTORY_LIMIT, CHAT_MESSAGE_MAX_LENGTH, DEAL_ANIMATION, DEFAULT_ROOM_ID, type BotKind, type ChatMessage, type ExternalAISettings, type Ack, type ClientToServerEvents, type ServerToClientEvents, type RoomSnapshot, type GameUpdate, type SessionInfo, type ClientGameAction } from '@guandan/protocol';
import { displayPlayCards, trickPassesBySeat, trickPlaysBySeat } from './trickPlays.ts';
import { canArrangeHand, groupHand, layoutHand, layoutSixRowHand, orderedHand, straightFlushCards } from './handLayout.ts';
import { AntiTributeInfo, TributeInfo } from './TributeInfo.tsx';
import { ReadyButton } from './ReadyButton.tsx';
import { Fireworks } from './Fireworks.tsx';
import { ExternalAIForm } from './ExternalAIForm.tsx';
import { CoachAdvice } from './CoachAdvice.tsx';
import { applyCoachAdvice } from './coachAdviceState.ts';
import { SettingsModal } from './SettingsModal.tsx';
import { loadTurnSoundEnabled, playTurnAlertSound, saveTurnSoundEnabled, shouldPlayTurnSound, turnSoundKey, unlockTurnAudio } from './turnSound.ts';
import './style.css';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:3001` : location.origin), { autoConnect: false, auth: { token: localStorage.getItem('guandan-token') || undefined } });
function cardRowStyle(count: number) {
 return { gridTemplateColumns: count > 1 ? `repeat(${count - 1}, minmax(0, 1fr)) var(--card-width)` : 'var(--card-width)', width: `min(100%, calc(${Math.max(count - 1, 0)} * var(--card-step, 26px) + var(--card-width)))`, '--card-count': count };
}
function CardCorner({ card, wild = false, compactJoker = false }: { card: CardId; wild?: boolean; compactJoker?: boolean }) {
 const { rank, suit } = cardOf(card);
 return <span className={`card-corner suit-${suit}`} aria-hidden="true"><span className={`card-rank ${suit === 'J' ? 'joker' : rank === 10 ? 'ten' : ''}`}>{suit === 'J' ? (compactJoker ? 'JKR' : 'JOKER') : rankLabel(rank)}</span>{suit !== 'J' && <span className="card-suit">{suitLabel(suit)}</span>}{wild && <span className="card-wild">配</span>}</span>;
}
function ChatPanel({ roomId, playerId, connected, open, onUnread, onTouchStart, onTouchEnd, onTouchCancel }: { roomId: string; playerId: string; connected: boolean; open: boolean; onUnread: (roomId: string) => void; onTouchStart: (event: React.TouchEvent) => void; onTouchEnd: (event: React.TouchEvent) => void; onTouchCancel: () => void }) {
 const [messages,setMessages]=useState<ChatMessage[]>([]), [draft,setDraft]=useState(''), [error,setError]=useState(''), [sending,setSending]=useState(false);
 const endRef=useRef<HTMLDivElement>(null);
 const openRef=useRef(open); openRef.current=open;
 useEffect(()=>{
  let active=true, initialized=false;
  const known=new Set<string>();
  const onMessage=(message:ChatMessage)=>{
   if(message.roomId!==roomId || known.has(message.id))return;
   known.add(message.id);
   if(!openRef.current && message.playerId!==playerId)onUnread(roomId);
   setMessages(old=>old.some(m=>m.id===message.id)?old:[...old,message].slice(-CHAT_HISTORY_LIMIT));
  };
  const sync=()=>socket.emit('chat:history',result=>{
   if(!active || !result.ok)return;
   if(initialized && !openRef.current && result.data.some(message=>!known.has(message.id) && message.playerId!==playerId))onUnread(roomId);
   for(const message of result.data)known.add(message.id);
   initialized=true;
   setMessages(old=>[...result.data,...old.filter(message=>!result.data.some(item=>item.id===message.id))].slice(-CHAT_HISTORY_LIMIT));
  });
  socket.on('chat:message',onMessage); socket.on('connect',sync); if(socket.connected)sync();
  return()=>{active=false;socket.off('chat:message',onMessage);socket.off('connect',sync);};
 },[roomId,playerId,onUnread]);
 useEffect(()=>{if(open)endRef.current?.scrollIntoView({block:'nearest'});},[messages,open]);
 useEffect(()=>{if(!connected)setSending(false);},[connected]);
 function send(event:React.FormEvent){
  event.preventDefault(); const text=draft.trim(); if(!text || !connected || sending)return;
  setSending(true); setError('');
  socket.timeout(5000).emit('chat:send',{text},(err,result)=>{
   setSending(false);
   if(err){setError('发送失败，请重试');return;}
   if(!result.ok){setError(result.error.message);return;}
   setDraft(current=>current.trim()===text?'':current);
  });
 }
 return <aside id="room-chat" className={`chat-panel ${open?'':'chat-closed'}`} aria-label="房间群聊" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}>
  <div className="chat-messages" role="log" aria-label="聊天消息" aria-live="polite">{messages.length===0&&<p className="chat-empty">还没有消息，和牌友打个招呼吧。</p>}{messages.map(message=><div className={`chat-message ${message.playerId===playerId?'chat-mine':''}`} key={message.id}><div className="chat-meta"><strong>{message.playerId===playerId?'你':message.nickname}</strong><time dateTime={new Date(message.sentAt).toISOString()}>{new Date(message.sentAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time></div><p>{message.text}</p></div>)}<div ref={endRef}/></div>
  <form className="chat-compose" onSubmit={send}><div><input id="chat-input" aria-label="发送消息" value={draft} maxLength={CHAT_MESSAGE_MAX_LENGTH} onChange={e=>setDraft(e.target.value)} placeholder="输入消息…" autoComplete="off"/><button className="primary" type="submit" aria-label="发送消息" disabled={!connected||!draft.trim()||sending}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 5v4a4 4 0 0 1-4 4H4m0 0 4-4m-4 4 4 4"/></svg></button></div>{error&&<p role="alert">{error}</p>}{!connected&&<p>正在重连，暂时无法发送</p>}</form>
 </aside>;
}
function App() {
 const [session,setSession]=useState<SessionInfo|null>(null), [room,setRoom]=useState<RoomSnapshot|null>(null), [game,setGame]=useState<GameUpdate|null>(null), [selected,setSelected]=useState<CardId[]>([]), [choice,setChoice]=useState(0), [nickname,setNickname]=useState(''), [roomId,setRoomId]=useState(DEFAULT_ROOM_ID), [error,setError]=useState(''), [connected,setConnected]=useState(false);
 const [externalSeat,setExternalSeat]=useState<Seat|null>(null), [externalSaving,setExternalSaving]=useState(false), [externalError,setExternalError]=useState('');
 const [mobilePortrait,setMobilePortrait]=useState(()=>window.matchMedia('(orientation: portrait) and (max-width: 700px)').matches);
 useEffect(()=>{const media=window.matchMedia('(orientation: portrait) and (max-width: 700px)');const update=()=>setMobilePortrait(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
 const [pendingAction,setPendingAction]=useState<'play'|'pass'|null>(null);
 const pendingActionRef=useRef(false);
 const actionRequest=useRef(0);
 const sixRowLayout=true;
 const [compactLandscape,setCompactLandscape]=useState(()=>localStorage.getItem('guandan-landscape-layout')==='compact');
 const [turnSoundEnabled,setTurnSoundEnabled]=useState(()=>loadTurnSoundEnabled());
 const [settingsOpen,setSettingsOpen]=useState(false);
 useEffect(()=>{
  const unlock=()=>unlockTurnAudio();
  window.addEventListener('pointerdown',unlock,{passive:true});
  window.addEventListener('keydown',unlock);
  return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);};
 },[]);
 useEffect(()=>{ const onConnect=()=>{setConnected(true); socket.emit('game:sync',r=>{if(r.ok && r.data) setGame(r.data);});}; const onDisconnect=()=>{setConnected(false);if(pendingActionRef.current){actionRequest.current++;pendingActionRef.current=false;setPendingAction(null);setError('连接中断，操作结果将在重连后同步');}}; const onSession=(s:SessionInfo)=>{localStorage.setItem('guandan-token',s.token);socket.auth={token:s.token};setSession(s);setNickname(s.nickname);setRoom(old=>old?.roomId===s.roomId?old:null);setGame(old=>old?.roomId===s.roomId?old:null);}; const onRoom=(r:RoomSnapshot)=>setRoom(r); const onLeft=()=>{setRoom(null);setGame(null);setSelected([]);setUnreadRoom(null);setExternalSeat(null);setSettingsOpen(false);}; const onGame=(g:GameUpdate)=>{setGame(old=> old && old.roomId===g.roomId && old.version>g.version ? old : g);setSelected([]);setChoice(0);}; const onAdvice:ServerToClientEvents['coach:advice']=(u)=>setGame(old=>applyCoachAdvice(old,u)); const onNotice:ServerToClientEvents['notice']=(notice)=>setError(notice.message); socket.on('notice',onNotice);socket.on('coach:advice',onAdvice); socket.on('connect',onConnect);socket.on('disconnect',onDisconnect);socket.on('session',onSession);socket.on('room:state',onRoom);socket.on('room:left',onLeft);socket.on('game:update',onGame);socket.connect();return()=>{socket.off('connect',onConnect);socket.off('disconnect',onDisconnect);socket.off('session',onSession);socket.off('room:state',onRoom);socket.off('room:left',onLeft);socket.off('game:update',onGame);socket.off('coach:advice',onAdvice);socket.off('notice',onNotice);socket.disconnect();}; },[]);
 const [chatOpen,setChatOpen]=useState(()=>window.matchMedia('(min-width: 901px) and (min-height: 551px)').matches);
 const [unreadRoom,setUnreadRoom]=useState<string|null>(null);
 const swipeStart=useRef<{x:number;y:number}|null>(null);
 function openChat(open:boolean){setChatOpen(open);if(open)setUnreadRoom(null);}
 function startChatSwipe(event:React.TouchEvent){
  if(event.touches.length!==1 || (event.target instanceof Element && event.target.closest('input, textarea, select'))) {swipeStart.current=null;return;}
  const touch=event.touches[0]!;swipeStart.current={x:touch.clientX,y:touch.clientY};
 }
 function endChatSwipe(event:React.TouchEvent){
  const start=swipeStart.current;swipeStart.current=null;
  if(!start || event.changedTouches.length!==1)return;
  const touch=event.changedTouches[0]!, dx=touch.clientX-start.x, dy=touch.clientY-start.y;
  if(Math.abs(dx)<60 || Math.abs(dx)<Math.abs(dy)*1.3)return;
  if(!chatOpen && dx<0)openChat(true);
  else if(chatOpen && dx>0)openChat(false);
 }
 const [dealClock,setDealClock]=useState<{startedAt:number; elapsed:number}|null>(null);
 useEffect(()=>{
  const deal=game?.dealing; if(!deal){setDealClock(null);return;}
  const receivedAt=performance.now();
  const tick=()=>setDealClock({startedAt:deal.startedAt,elapsed:Math.max(0,deal.serverNow-deal.startedAt+performance.now()-receivedAt)});
  tick(); const timer=window.setInterval(tick,50); return()=>window.clearInterval(timer);
 },[game?.dealing?.startedAt,game?.dealing?.serverNow]);
 const ack=(r:Ack<any>)=>{if(!r.ok)setError(r.error.message);else setError('');};
 function saveExternalAI(settings:ExternalAISettings){
  if(externalSeat===null || !room || room.status!=='lobby' || game)return;
  const seat=externalSeat, existing=room.seats[seat].kind==='bot';
  setExternalSaving(true);setExternalError('');
  const done=(err:Error|null,result?:Ack)=>{setExternalSaving(false);if(err||!result){setExternalError('保存失败，请检查连接后重试');return;}if(!result.ok){setExternalError(result.error.message);return;}setExternalSeat(null);};
  if(existing)socket.timeout(10000).emit('room:configureBot',{seat,externalAI:settings},done);
  else socket.timeout(10000).emit('room:addBot',{seat,botKind:'external',externalAI:settings},done);
 }
 const view=game?.view;
 const displayedHandResult=view && (view.phase==='handOver'||view.phase==='matchOver') ? view.lastResult : null;
 const displayedLevel=displayedHandResult?.level ?? view?.level;
 const displayedLevelTeam=displayedHandResult ? displayedHandResult.levelTeam : view?.levelTeam;
 const dealing=game?.dealing ?? null;
 const mySeatInfo=view && room ? room.seats[view.seat] : null;
 const currentTurnSoundKey=turnSoundKey({
  roomId:game?.roomId ?? null,
  handNo:view?.handNo ?? null,
  phase:view?.phase ?? null,
  myDuty:view?.myDuty ?? null,
  turn:view?.turn ?? null,
  isHuman:mySeatInfo?.kind==='human',
  autoPlay:mySeatInfo?.autoPlay ?? false,
  dealing:!!dealing,
  historyLength:view?.publicHistory?.length ?? view?.trick?.history.length ?? 0,
 });
 const lastTurnSoundKey=useRef<string|null>(null);
 useEffect(()=>{
  if(shouldPlayTurnSound(lastTurnSoundKey.current,currentTurnSoundKey,turnSoundEnabled))playTurnAlertSound();
  lastTurnSoundKey.current=currentTurnSoundKey;
 },[currentTurnSoundKey,turnSoundEnabled]);
 function toggleTurnSound(next:boolean){
  setTurnSoundEnabled(next);
  saveTurnSoundEnabled(next);
  if(next)playTurnAlertSound();
 }
 function toggleCompactLandscape(next:boolean){
  setCompactLandscape(next);
  localStorage.setItem('guandan-landscape-layout',next?'compact':'normal');
 }
 const dealElapsed=dealing ? (dealClock?.startedAt===dealing.startedAt ? dealClock.elapsed : Math.max(0,dealing.serverNow-dealing.startedAt)) : 0;
 const shuffling=!!dealing && dealElapsed<DEAL_ANIMATION.shuffleMs;
 const dealtCount=dealing ? Math.min(DEAL_ANIMATION.cardsPerPlayer,Math.max(0,Math.floor((dealElapsed-DEAL_ANIMATION.shuffleMs)/DEAL_ANIMATION.cardMs))) : 0;
 const visibleHand=view ? (dealing ? view.myHand.slice(0,dealtCount) : view.myHand) : [];
 const handKey=visibleHand.join(',');
 const manualHandLayout=(!mobilePortrait || sixRowLayout) && !dealing;
 const manualArrangeHand=manualHandLayout && view?.phase==='playing';
 const [arrangement,setArrangement]=useState<{order:CardId[];front:CardId[];groups:CardId[][]}>({order:[],front:[],groups:[]});
 useEffect(()=>{setArrangement({order:[],front:[],groups:[]});},[game?.roomId,view?.handNo,view?.seat,view?.phase,!!dealing]);
 const handLayout=useMemo(()=>{
  if(!view)return layoutHand([]);
  const cards=handKey ? handKey.split(',').map(Number) : [];
  const groups=dealing ? sortHand(cards,view.level).map(card=>({label:'',cards:[card]})) : manualHandLayout ? orderedHand(cards,view.level,manualArrangeHand ? arrangement.order : []).map(group=>manualArrangeHand ? group : {...group,label:''}) : groupHand(cards,view.level,view.config,view.phase==='playing');
  const frontCount=manualArrangeHand ? arrangement.front.filter(card=>cards.includes(card)).length : 0;
  return sixRowLayout && mobilePortrait ? layoutSixRowHand(groups,frontCount,manualArrangeHand ? arrangement.groups : []) : layoutHand(groups,frontCount);
 },[handKey,view?.level,view?.config,view?.phase,!!dealing,sixRowLayout,mobilePortrait,manualHandLayout,manualArrangeHand,arrangement]);
 const tributeFlushCards=useMemo(()=>{
  if(!view || dealing || (view.phase!=='tribute' && view.phase!=='return'))return new Set<CardId>();
  return straightFlushCards(view.myHand,view.level);
 },[handKey,view?.level,view?.phase,!!dealing]);
 const raisedArrangedCards=useMemo(()=>{
  const hand=new Set(handKey ? handKey.split(',').map(Number) : []);
  const groups=arrangement.groups.map(group=>group.filter(card=>hand.has(card))).filter(group=>group.length);
  return new Set(groups.flatMap((group,index)=>index%2===0 ? group : []));
 },[arrangement.groups,handKey]);
 const canArrange=!!view && manualArrangeHand && selected.every(card=>visibleHand.includes(card)) && canArrangeHand(selected,view.level,view.config);
 function arrangeSelected(){
  if(!canArrange)return;
  const order=handLayout.cards.map(item=>item.card);
  const front=order.filter(card=>selected.includes(card));
  const groups=[front,...arrangement.groups.map(group=>group.filter(card=>order.includes(card)&&!selected.includes(card))).filter(group=>group.length)];
  setArrangement({order:[...front,...order.filter(card=>!selected.includes(card))],front,groups});
  setSelected([]);setChoice(0);
 }
 const [showLastBotPlay,setShowLastBotPlay]=useState(false);
 useEffect(()=>{
  const remaining=(game?.lastBotPlayUntil ?? 0)-(game?.serverNow ?? 0);
  setShowLastBotPlay(remaining>0);
  if(remaining<=0)return;
  const timer=window.setTimeout(()=>setShowLastBotPlay(false),remaining);
  return()=>window.clearTimeout(timer);
 },[game?.lastBotPlayUntil,game?.serverNow]);
 const [showLastPlace,setShowLastPlace]=useState(false);
 useEffect(()=>{
  const reveal=game?.lastPlaceReveal;
  if(!reveal){setShowLastPlace(false);return;}
  if(reveal.until===null){setShowLastPlace(true);return;}
  const remaining=reveal.until-(game?.serverNow ?? 0);
  setShowLastPlace(remaining>0);
  if(remaining<=0)return;
  const timer=window.setTimeout(()=>setShowLastPlace(false),remaining);
  return()=>window.clearTimeout(timer);
 },[game?.lastPlaceReveal?.until,game?.serverNow]);
 const reveal=showLastPlace ? game?.lastPlaceReveal : null;
 const seatPlays=trickPlaysBySeat(view?.trick ?? null,view?.phase==='playing',showLastBotPlay);
 const seatPasses=trickPassesBySeat(view?.trick ?? null,view?.phase==='playing');
 const plays=useMemo(()=>{if(!view || !selected.length || view.myDuty!=='play')return []; const last=view.trick?.lastPlay?.play.combo; return interpret(selected,view.level,view.config).filter(p=>!last || beats(p.combo,last)).sort((a,b)=>(b.combo.type==='straightFlush'?1:0)-(a.combo.type==='straightFlush'?1:0));},[view,selected]);
 const chosen=plays[choice] ?? plays[0];
 function submitPlayAction(action:Extract<ClientGameAction,{type:'play'|'pass'}>){
  if(pendingActionRef.current)return;
  if(!mobilePortrait){socket.emit('game:action',action,ack);return;}
  if(!socket.connected)return;
  pendingActionRef.current=true; setPendingAction(action.type); setError('');
  const request=++actionRequest.current;
  const finish=()=>{if(request!==actionRequest.current)return false;pendingActionRef.current=false;setPendingAction(null);return true;};
  socket.timeout(5000).emit('game:action',action,(err,result)=>{
   if(request!==actionRequest.current)return;
   if(err){
    socket.timeout(5000).emit('game:sync',(syncErr,syncResult)=>{
     if(!finish())return;
     if(!syncErr && syncResult.ok && syncResult.data){const synced=syncResult.data;setGame(old=>old && old.roomId===synced.roomId && old.version>synced.version?old:synced);}
     setError('操作结果未确认，请查看牌桌后再操作');
    });
    return;
   }
   if(finish())ack(result);
  });
 }
 function play(p:Play){const action:Extract<ClientGameAction,{type:'play'}>={type:'play',cards:p.cards,combo:{type:p.combo.type,key:p.combo.key,...(p.combo.suit?{suit:p.combo.suit}:{})},wildAssignments:p.wildAssignments}; submitPlayAction(action);}
 const validDuty = view?.myDuty==='tribute'? validTributeCards(view.myHand,view.level):view?.myDuty==='return'?validReturnCards(view.myHand,view.level,view.config):[];
 const pos=(offset:number):Seat=>(((room?.you.seat ?? 0)+offset)%4) as Seat;
 function playedAtSeat(seat:Seat){
  const play=seatPlays[seat],passed=seatPasses[seat],active=view?.phase==='playing'&&view.turn===seat;
  const remaining=reveal?.hands.find(hand=>hand.seat===seat);
  if((!play&&!passed&&!active&&!remaining) || !view)return null;
  const offset=(seat-(room!.you.seat??0)+4)%4;
  const cards=remaining ? sortHand([...remaining.cards],displayedLevel!) : play ? displayPlayCards(play,displayedLevel!) : [];
  const place=remaining?.place===3?'三游':'末游';
  return <div className={`seat-play seat-play${offset} ${remaining?'seat-play-reveal':''} ${passed?'seat-play-passed':''} ${active?'seat-play-active':''}`} key={`play-${seat}`}>
   {remaining&&<span className="reveal-label">{room!.seats[seat].nickname} · {place}剩余手牌</span>}
   {(play||remaining)&&<div className="played card-row" aria-label={`${room!.seats[seat].nickname} ${remaining?`${place}剩余手牌`:'出牌'}：${cards.map(cardLabel).join('，')}`} style={{...cardRowStyle(cards.length), '--portrait-play-width': `${Math.max(cards.length - 1, 0) * 11}px`} as React.CSSProperties}>{cards.map(c=><span className={`mini-card ${cardOf(c).suit==='H'||cardOf(c).suit==='D'||cardOf(c).rank===17?'red':''}`} key={c}><CardCorner card={c} compactJoker/></span>)}</div>}
   {passed&&<span className="seat-pass" aria-label={`${room!.seats[seat].nickname} 不要`}>不要</span>}
  </div>;
 }
 function seatPanel(seat:Seat){const s=room!.seats[seat],turn=!dealing&&view?.turn===seat;return <div className={`seat seat${(seat-(room!.you.seat??0)+4)%4} ${!dealing&&view?.phase==='playing'&&turn?'seat-active':''}`} key={seat}><div className="seat-info"><strong>{s.nickname||`空座位 ${seat+1}`}</strong><small>{s.kind==='human'&&!s.connected?'离线 · ':''}{view?<><span className="seat-count">{dealing ? dealtCount : view.handCounts[seat]} 张</span>{turn&&<><span className="seat-turn-sep"> · </span><span className="seat-turn">行动中</span></>}</>:s.kind==='bot'?'已入座':s.kind==='human'?'已入座':'等待入座'}</small></div>{!game && s.kind==='empty' && <div className="seat-actions"><button onClick={()=>socket.emit('room:sit',{seat},ack)}>入座</button>{room!.hostId===session?.playerId&&<select className="bot-select" aria-label={`座位 ${seat+1} 添加 AI`} value="" onChange={e=>{const k=e.target.value as BotKind;if(k)socket.emit('room:addBot',{seat,botKind:k},ack);}}><option value="" disabled>添加 AI ▾</option><option value="beginner">初级AI</option><option value="coach">AI教练</option><option value="danzero">DanZero(快速)</option><option value="danzero-deep">DanZero(深度)</option></select>}</div>}{!game&&room!.status==='lobby'&&s.kind==='bot'&&room!.hostId===session?.playerId&&<div className="seat-actions"><select className="bot-select" aria-label={`座位 ${seat+1} AI 强度`} value={s.botKind ?? 'beginner'} onChange={e=>socket.emit('room:configureBot',{seat,botKind:e.target.value as BotKind},ack)}><option value="beginner">初级AI</option><option value="coach">AI教练</option><option value="danzero">DanZero(快速)</option><option value="danzero-deep">DanZero(深度)</option></select><button onClick={()=>socket.emit('room:removeBot',{seat},ack)}>移除</button></div>}</div>}
 const connectionStatus=<span className={`connection-dot ${connected?'online':''}`} role="status" aria-label={connected?'已连接':'正在重连'} title={connected?'已连接':'正在重连'}/>;
 return <main className={`${view ? 'in-game' : room ? 'in-room' : ''}${sixRowLayout ? ' six-row-layout' : ''}${compactLandscape ? ' compact-landscape' : ''}`}>{view?.phase==='matchOver'&&view.matchWinner===view.seat%2&&room?.seats[view.seat].kind==='human'&&<Fireworks/>}{error&&<div role="alert" className="error" onClick={()=>setError('')}>{error} ×</div>}{externalSeat!==null&&room&&room.status==='lobby'&&!game&&room.hostId===session?.playerId&&<ExternalAIForm key={externalSeat} seat={externalSeat} initial={room.seats[externalSeat].externalAI ?? null} saving={externalSaving} error={externalError} onSubmit={saveExternalAI} onCancel={()=>{if(!externalSaving)setExternalSeat(null);}}/>}{settingsOpen&&room&&<SettingsModal roomId={room.roomId} turnSoundEnabled={turnSoundEnabled} compactLandscape={compactLandscape} onToggleTurnSound={toggleTurnSound} onTestTurnSound={playTurnAlertSound} onToggleCompactLandscape={toggleCompactLandscape} onClose={()=>setSettingsOpen(false)}/>}
 {!room?<section className="welcome"><p className="eyebrow">FOUR PLAYERS · TWO TEAMS {connectionStatus}</p><h2>坐下来，<br/>打把掼蛋。</h2><p>与朋友组队，或邀请机器人补位。房间内的游戏由服务器裁定。</p><label>你的昵称<input value={nickname} maxLength={16} onChange={e=>setNickname(e.target.value)} onBlur={()=>socket.emit('profile:rename',{nickname},ack)}/></label><div className="actions"><button className="primary" disabled={!connected} onClick={()=>socket.emit('room:create',{},r=>{ack(r);if(r.ok)setRoom(r.data);})}>创建房间 →</button><input placeholder="输入房间号" value={roomId} onChange={e=>setRoomId(e.target.value.toUpperCase())}/><button disabled={!connected} onClick={()=>socket.emit('room:join',{roomId},r=>{ack(r);if(r.ok)setRoom(r.data);})}>加入房间</button></div></section>:<><div className={`room-layout ${chatOpen?'chat-visible':''}`}><div className="room-content"><div className="table">{[2,3,1,0].map(i=>seatPanel(pos(i)))}{view&&!dealing&&[2,3,1,0].map(i=>playedAtSeat(pos(i)))}{dealing&&<div className={`deal-animation ${shuffling?'shuffling':'dealing'}`} aria-hidden="true"><span className="deck-card deck-card1"/><span className="deck-card deck-card2"/><span className="deck-card deck-card3"/>{!shuffling&&[0,1,2,3].map(i=><span className={`flying-card flying-card${i}`} key={i}/>)}</div>}<div className="center">{view?<><span className="eyebrow"><span className="center-hand">第 {view.handNo} 局<span className="center-sep"> · </span></span><span className="center-level">{displayedLevelTeam == null ? '双方' : displayedLevelTeam === view.seat % 2 ? '我方' : '对方'}打 {rankLabel(displayedLevel!)}</span></span><h2>{dealing?(shuffling?'正在洗牌':'正在发牌'):view.trick?.lastPlay?`${room.seats[view.trick.lastPlay.seat].nickname} 出牌`:'等待首出'}</h2><p>{dealing?(shuffling?'请稍候':`${dealtCount} / ${DEAL_ANIMATION.cardsPerPlayer}`):view.trick?.lastPlay?comboLabel(view.trick.lastPlay.play.combo):view.phase==='tribute'?'进贡阶段':view.phase==='return'?'还贡阶段':'队友坐在对面'}</p></>:<><span className="eyebrow">THE TABLE IS READY</span><h2>好牌，慢慢打。</h2><p>选择座位，邀请好友或添加机器人</p></>}</div></div>
 {view&&<section className="hand"><div className="hand-head"><div><span className="eyebrow">YOUR HAND</span><h2>你的手牌 <small>{visibleHand.length} 张</small><span className="hand-level">{displayedLevelTeam == null ? '双方' : displayedLevelTeam === view.seat % 2 ? '我方' : '对方'}打 {rankLabel(displayedLevel!)}</span></h2></div><span>{dealing?(shuffling?'正在洗牌':'正在发牌'):view.myDuty==='play'?'轮到你出牌':view.myDuty==='tribute'?'请选择最大牌进贡':view.myDuty==='return'?'请选择还贡牌':'等待其他玩家'}</span></div><div className="cards card-row" style={{...cardRowStyle(visibleHand.length), '--hand-grid': cardRowStyle(handLayout.columns).gridTemplateColumns, '--card-count': handLayout.columns, '--hand-width': `${Math.max(handLayout.columns - 1, 0) * 26}px`} as React.CSSProperties}>{handLayout.cards.map(({card:c,group,label,row,column})=><button key={c} type="button" disabled={!!dealing} aria-label={`${cardLabel(c)}${isWild(c,view.level)?'，逢人配':''}${tributeFlushCards.has(c)?'，可组成同花顺':label?(manualArrangeHand?'，可组成同花顺':`，建议牌组：${label}`):''}`} aria-pressed={selected.includes(c)} style={{'--portrait-row':row,'--portrait-column':column} as React.CSSProperties} className={`card ${!dealing&&(manualHandLayout?manualArrangeHand&&raisedArrangedCards.has(c):group%2)?'group-raised':''} ${dealing?'arriving':''} ${selected.includes(c)?'selected':''} ${cardOf(c).suit==='H'||cardOf(c).suit==='D'||cardOf(c).rank===17?'red':''} ${validDuty.includes(c)?'eligible':''} ${!dealing&&((view.phase==='playing'&&label==='同花顺')||tributeFlushCards.has(c))?'straight-flush-hint':''}`} onClick={()=>{setChoice(0);setSelected(x=>x.includes(c)?x.filter(y=>y!==c):[...x,c]);}}><CardCorner card={c} wild={isWild(c,view.level)}/></button>)}</div>{!dealing&&<div className="controls">{(view.myDuty==='play'||manualArrangeHand)&&<>{view.myDuty==='play'&&selected.some(card=>isWild(card,view.level))&&<label className="wild-choice">万能牌变为：<select value={choice} onChange={e=>setChoice(Number(e.target.value))}>{plays.length===0?<option>无可出的牌</option>:plays.map((p,i)=><option key={i} value={i}>{comboLabel(p.combo)}{p.wildAssignments.length?' · '+p.wildAssignments.map(w=>`${cardLabel(w.cardId)} → ${suitLabel(w.suit)}${rankLabel(w.rank)}`).join(', '):''}</option>)}</select></label>}<div className={manualArrangeHand?'play-arrange-actions':undefined}><button type="button" className={`primary play-action ${pendingAction==='play'?'action-pending':''}`} disabled={(mobilePortrait&&!connected)||view.myDuty!=='play'||!chosen||!!pendingAction} onClick={()=>chosen&&play(chosen)}>{pendingAction==='play'?'出牌中…':'出牌'}</button>{manualArrangeHand&&<button type="button" className="play-action arrange-action" disabled={!canArrange} onClick={arrangeSelected}>理牌</button>}</div></>}{view.phase==='playing'&&<button type="button" className={`play-action ${pendingAction==='pass'?'action-pending':''}`} disabled={(mobilePortrait&&!connected)||!!pendingAction||view.myDuty!=='play'||!view.trick?.lastPlay} title={view.myDuty!=='play'?'请等待你的回合':!view.trick?.lastPlay?'首出时必须出牌':'跳过本次出牌'} onClick={()=>submitPlayAction({type:'pass'})}>{pendingAction==='pass'?'提交中…':'不要'}</button>}{(view.myDuty==='tribute'||view.myDuty==='return')&&<button className="primary" disabled={selected.length!==1||!validDuty.includes(selected[0]!)} onClick={()=>socket.emit('game:action',{type:view.myDuty==='tribute'?'tribute':'returnTribute',card:selected[0]!},ack)}>{view.myDuty==='tribute'?'确认进贡':'确认还贡'}</button>}<button onClick={()=>socket.emit('game:autoplay',{on:!room.seats[view.seat].autoPlay},ack)}>{room.seats[view.seat].autoPlay?'取消托管':'托管'}</button></div>}{pendingAction&&<span className="action-status" role="status">{pendingAction==='play'?'正在提交出牌':'正在提交不要'}</span>}{view.phase==='playing'&&room.seats[view.seat].kind==='human'&&room.seats[pos(2)].botKind==='coach'&&<CoachAdvice advice={game?.coachAdvice ?? null} dealing={!!dealing} myTurn={view.myDuty==='play'}/>}{!dealing&&view.antiTribute&&<AntiTributeInfo antiTribute={view.antiTribute} antiTributeJokers={view.antiTributeJokers} seats={room.seats}/>}{!dealing&&view.tribute&&<TributeInfo tribute={view.tribute} seat={view.seat} publicReturnCard={view.config.publicReturnCard} seats={room.seats}/>}{view.lastResult && (view.phase==='handOver'||view.phase==='matchOver')&&<div className="result"><h2>{view.phase==='matchOver'?`队伍 ${view.matchWinner!+1} 赢得比赛`:'本局结算'}</h2><p>名次：{view.lastResult.finishOrder.map(s=>room.seats[s].nickname).join(' → ')} · 队伍 {view.lastResult.winTeam+1} 升 {view.lastResult.upgrade} 级</p>{view.phase==='handOver'&&game?.deadline!=null&&<ReadyButton ready={room.seats[view.seat].readyForNext} deadline={game.deadline} serverNow={game.serverNow} onToggle={()=>socket.emit('game:ready',ack)}/>}</div>}</section>}</div><ChatPanel key={room.roomId} roomId={room.roomId} playerId={room.you.playerId} connected={connected} open={chatOpen} onUnread={setUnreadRoom} onTouchStart={startChatSwipe} onTouchEnd={endChatSwipe} onTouchCancel={()=>{swipeStart.current=null;}}/>{!chatOpen&&<div className="chat-swipe-edge" aria-hidden="true" onTouchStart={startChatSwipe} onTouchEnd={endChatSwipe} onTouchCancel={()=>{swipeStart.current=null;}}/>}</div><div className="roombar"><div className="roombar-status">{connectionStatus}<span>{connected?'已连接':'正在重连'}</span></div><div className="room-actions"><button type="button" className="settings-toggle" onClick={()=>setSettingsOpen(true)}>设置</button><button type="button" className="chat-toggle" aria-controls="room-chat" aria-expanded={chatOpen} aria-label={unreadRoom===room.roomId && !chatOpen?"群聊，有新消息":"群聊"} onClick={()=>openChat(!chatOpen)}>群聊{unreadRoom===room.roomId && !chatOpen && <span className="chat-unread" aria-hidden="true"/>}</button>{!view&&room.hostId===session?.playerId&&<button className="primary" onClick={()=>socket.emit('room:start',ack)}>开始游戏</button>}<button onClick={()=>socket.emit('room:leave',ack)}>离开房间</button></div></div></>}
 {!room&&<footer>掼蛋俱乐部 <span>·</span> 双副牌 · 四人对战</footer>}</main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
