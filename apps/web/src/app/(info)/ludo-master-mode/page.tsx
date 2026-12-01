import Link from 'next/link';
import { GuidePage } from '@/components/GuidePage';
import { guideMetadata } from '@/lib/guides';

export const metadata = guideMetadata('ludo-master-mode');

const FAQ = [
  ['What is Master mode in Ludo?', 'Master mode is a variation where a token may only enter its home column after it has captured at least one opponent token. Without a capture, it keeps circling the board.'],
  ['Does every token need its own capture?', 'Yes. In Ludomania each token must have made a capture itself before it can enter the home column. If that token is later captured, it goes back to the yard and loses its status.'],
  ['Can a Master mode game get stuck?', 'It can in rare cases, for example when no one can capture any more. If a long run of rolls passes with no legal move, the game ends and the players are ranked by how far their tokens travelled.'],
] as const;

export default function Master() {
  return (
    <GuidePage slug="ludo-master-mode" faq={FAQ}>
      <p>Master mode keeps everything you know about Ludo and adds one demanding rule. It turns the quiet race into a hunt, and it is popular with experienced players who find classic games too predictable. New to the base game? Start with <Link href="/how-to-play-ludo">the standard rules</Link>.</p>

      <h2>The one rule that changes everything</h2>
      <p>In Master mode, a token may only enter its home column after <strong>that token</strong> has captured an opponent’s token. A token that has not made a capture keeps going around the track instead of turning into the home column. When it does capture, it is “armed” and can turn home on its next lap.</p>
      <p>Everything else is the same as classic Ludo: you need a 6 to leave the yard, safe squares protect tokens, a 6 or a capture gives another turn, three sixes in a row lose the turn, and you need an exact roll to finish.</p>

      <h2>How the strategy changes</h2>
      <ul>
        <li><strong>You must hunt.</strong> Every token needs a victim, so staying out of reach of opponents is not enough. Plan where your tokens will meet theirs.</li>
        <li><strong>Captures matter twice.</strong> A capture still sends the opponent back to the yard and gives you another roll, and now it also unlocks your token’s way home.</li>
        <li><strong>Do not waste a capture on the wrong token.</strong> Try to make the capture with a token that is closest to completing a lap.</li>
        <li><strong>Losing a token resets it.</strong> If your armed token is captured, it goes back to the yard and must capture again.</li>
        <li><strong>Defence is harder.</strong> Opponents are looking for targets too, so safe squares and moving in pairs matter more than ever.</li>
      </ul>

      <h2>Stalemates</h2>
      <p>Because tokens may be unable to ever go home, a game can occasionally stop making progress. If many rolls in a row pass with no legal move for anyone, Ludomania ends the game and ranks players by how far their tokens have travelled, so a match never hangs forever.</p>

      <h2>Try it</h2>
      <p>Pick <strong>Master</strong> in the mode selector before you tap play. A relaxed way to learn it is a practice game against the computer. Looking for more advice? See our <Link href="/ludo-strategy-tips">ten strategy tips</Link>, then <Link href="/play-ludo-online">play Ludo online</Link>.</p>
    </GuidePage>
  );
}
