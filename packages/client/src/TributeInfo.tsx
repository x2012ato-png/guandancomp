import { cardLabel, type AntiTributeJoker, type Seat, type TributeView } from '@guandan/engine';

interface TributeInfoProps {
  tribute: TributeView;
  seat: Seat;
  publicReturnCard: boolean;
  seats: readonly { readonly nickname: string | null }[];
}

export function TributeInfo({ tribute, seat, publicReturnCard, seats }: TributeInfoProps) {
  return <div className="tribute-info" aria-label="进贡和还贡记录">
    {tribute.links.length > 0 ? tribute.links.map(link => <p key={link.from}>
      {seats[link.from]?.nickname} 向 {seats[link.to]?.nickname} 进贡 {cardLabel(link.card)}
      {link.returned && link.returnCard !== null && (publicReturnCard || seat === link.from || seat === link.to) &&
        <>；{seats[link.to]?.nickname} 向 {seats[link.from]?.nickname} 还贡 {cardLabel(link.returnCard)}</>}
    </p>) : tribute.paid.length > 0 ? tribute.paid.map(p => <p key={p.from}>
      {seats[p.from]?.nickname} 进贡 {cardLabel(p.card)}（等待确定接收方）
    </p>) : <p>等待进贡</p>}
  </div>;
}

interface AntiTributeInfoProps {
  antiTribute: readonly Seat[];
  antiTributeJokers?: readonly AntiTributeJoker[] | null;
  seats: readonly { readonly nickname: string | null }[];
}

export function AntiTributeInfo({ antiTribute, antiTributeJokers, seats }: AntiTributeInfoProps) {
  const names = antiTribute.map(seat => seats[seat]?.nickname).join('、');
  const jokers = antiTributeJokers?.filter(item => item.count > 0) ?? [];
  const jokerText = jokers.length > 0
    ? jokers.map(item => `${seats[item.seat]?.nickname} ${item.count}张`).join('、')
    : antiTribute.length === 1
      ? `${names} 2张`
      : '';
  return <div className="tribute-info" aria-label="抗贡记录">
    <p>{names} 抗贡{jokerText ? `（大王：${jokerText}）` : ''}</p>
  </div>;
}
