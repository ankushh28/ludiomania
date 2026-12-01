import Link from 'next/link';
import { GuidePage } from '@/components/GuidePage';
import { guideMetadata } from '@/lib/guides';

export const metadata = guideMetadata('ludo-strategy-tips');

const FAQ = [
  ['Is Ludo luck or skill?', 'Both. The dice decide what you can do on a turn, but choosing which token to move, when to take risks and how to use safe squares decides who uses the luck better over a whole game.'],
  ['Should I always capture when I can?', 'Usually yes, because a capture sends the opponent back to the yard and gives you another turn. The exception is when the capturing token would land within reach of several opponents with nothing safe nearby.'],
  ['Is it better to bring all tokens out or run one token?', 'A balance works best. Get a second token out early so a roll is never wasted, but do not spread so thin that you cannot protect them.'],
] as const;

export default function Strategy() {
  return (
    <GuidePage slug="ludo-strategy-tips" faq={FAQ}>
      <p>Ludo looks like pure luck, but the players who win most often are the ones who make a few good decisions every turn. These ten tips are the habits that matter most. If you are new, read <Link href="/how-to-play-ludo">how to play Ludo</Link> first.</p>

      <h2>1. Get a second token out early</h2>
      <p>A single token on the board means every roll must move it, even into danger. With two tokens out, you choose. When you roll a 6, usually bring out a new token before you move one that is already running.</p>

      <h2>2. Use safe squares as stepping stones</h2>
      <p>Start squares and star squares cannot be captured. Move from safe square to safe square when opponents are behind you, and rest a token on one when its next move would land it in range of an opponent.</p>

      <h2>3. Count the distance behind you</h2>
      <p>An opponent token 1 to 6 squares behind yours can hit you with a single roll. Tokens further back need a combination of rolls, which is much less likely. Before moving, count how many opponents sit one to six squares behind your landing square.</p>

      <h2>4. Capture when it also helps you</h2>
      <p>A capture sends the token back to the yard and gives you another roll, so it is usually the best move. Prefer the capture that removes the most advanced opponent token, because that costs them the most progress.</p>

      <h2>5. Do not chase a capture into a trap</h2>
      <p>If the square you would land on is not safe and two opponents are close behind, you may lose the token you just advanced. A smaller safe move can be worth more than a risky capture.</p>

      <h2>6. Protect your most advanced token</h2>
      <p>A token near your home column has taken the most rolls to get there. Move it into the home column as soon as you can, because inside the column it can no longer be captured.</p>

      <h2>7. Keep a token near your start for defence</h2>
      <p>Opponent tokens must pass your start area. A token waiting on or near your start square can capture them as they pass, and it is protected while it stands on the start square.</p>

      <h2>8. Plan the exact finish</h2>
      <p>You need an exact roll to reach the centre. When a token is a few squares from home, avoid parking it on a square where only one specific number lets it finish if you have other useful moves, and keep other tokens moving so no roll is wasted while you wait.</p>

      <h2>9. Use extra turns well</h2>
      <p>After a 6, a capture or a token reaching home, you roll again. Before making the first move, think about what you want to do if the next roll is also high, so the first move sets up the second.</p>

      <h2>10. Adapt to the number of players</h2>
      <p>In a two-player game, racing is usually better than fighting: there are fewer opponents to hit you. In a four-player game, safe squares and defence matter more because there are more tokens on the track. In <Link href="/ludo-master-mode">Master mode</Link>, you also need a capture before your tokens can enter home, so hunting becomes part of the plan.</p>

      <h2>Practise against the computer</h2>
      <p>The fastest way to improve is to play many games. You can start an instant practice game against bots on <Link href="/play-ludo-online">Ludomania</Link>, with no waiting and no cost.</p>
    </GuidePage>
  );
}
