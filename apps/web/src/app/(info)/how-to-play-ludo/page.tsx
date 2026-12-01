import Link from 'next/link';
import { GuidePage } from '@/components/GuidePage';
import { guideMetadata } from '@/lib/guides';

export const metadata = guideMetadata('how-to-play-ludo');

const FAQ = [
  ['Do you need a 6 to start in Ludo?', 'Yes. All four of your tokens begin in the yard, and you need to roll a 6 to bring one out onto the track. If you do not roll a 6 and have no token out, the turn passes.'],
  ['What happens when you roll three sixes in a row?', 'In Ludomania, rolling three sixes in a row loses your turn: the third six is not played and the dice pass to the next player.'],
  ['Do you need an exact number to get home?', 'Yes. A token reaches the centre only with the exact roll. If the number is too high for every token, that roll cannot be used and the turn passes.'],
  ['Can you capture a token on a star square?', 'No. Start squares and star squares are safe: tokens standing on them cannot be captured, whoever else lands there.'],
  ['When do you get another turn?', 'You roll again after a 6, after capturing an opponent’s token and after getting a token all the way home.'],
  ['How many players can play Ludo?', 'Two, three or four. The board always has four colours; with fewer players some colours stay empty.'],
] as const;

export default function HowToPlay() {
  return (
    <GuidePage slug="how-to-play-ludo" faq={FAQ}>
      <p>Ludo is a race game for two to four players. Each player has four tokens, and the first player to bring all four tokens around the board and into the centre wins. The rules below are the ones used in <Link href="/">Ludomania</Link>, and they match the traditional game.</p>

      <h2>The goal</h2>
      <p>Move all four of your tokens from your coloured yard, once around the shared track, up your own home column and into the centre of the board. Players who finish after the winner keep racing for second and third place.</p>

      <h2>Setting up</h2>
      <ul>
        <li>Each player picks a colour: red, green, yellow or blue.</li>
        <li>Every token starts in its yard, the large coloured square in the player’s corner.</li>
        <li>Players take turns clockwise, and everyone rolls one die.</li>
      </ul>

      <h2>Step 1: Roll a 6 to bring a token out</h2>
      <p>A token can only leave the yard on a roll of 6. It lands on your coloured start square, the first square of the track. If you have no token on the track and roll anything other than a 6, your turn ends. Rolling a 6 also gives you another roll.</p>

      <h2>Step 2: Move around the board</h2>
      <p>After you roll, choose one token on the track and move it clockwise by exactly the number shown. You must move if you can. If you have several tokens out, choosing which one to move is the main decision of the game. If no token can legally move, the turn passes to the next player.</p>

      <h2>Step 3: Capture opponents</h2>
      <p>If your token lands exactly on a square holding an opponent’s token, that token is captured and sent back to its yard. The owner needs a new 6 to bring it out again. Capturing also earns you another turn.</p>

      <h3>Safe squares</h3>
      <p>Two kinds of squares are safe: the four coloured start squares and the star squares. A token standing on a safe square cannot be captured, and your own token landing on one captures nobody. Plan your route so that your tokens rest on safe squares when an opponent is a few squares behind.</p>

      <h2>Step 4: Extra turns and the three-sixes rule</h2>
      <p>You roll again when you:</p>
      <ul>
        <li>roll a 6,</li>
        <li>capture an opponent’s token, or</li>
        <li>bring a token all the way home.</li>
      </ul>
      <p>There is one limit: if you roll three sixes in a row, you lose that turn and the dice pass on. This stops one player from running away with the game on a lucky streak.</p>

      <h2>Step 5: Enter the home column and finish</h2>
      <p>After a full lap, a token turns off the shared track into its own coloured home column, where it can no longer be captured. The token must reach the centre with an <strong>exact roll</strong>. If your roll is higher than the squares left, that token cannot use it. When all four of your tokens are home, you are ranked, and the game goes on until every other place is decided.</p>

      <h2>Two, three and four player games</h2>
      <p>The board is the same for any number of players. With two players there is less traffic, which makes for quick, tactical games. With four players there is more traffic and more captures, so games are longer and luck plays a bigger part. Read about the harder variation in <Link href="/ludo-master-mode">Master mode</Link>, and see our <Link href="/ludo-strategy-tips">strategy tips</Link> to improve fast.</p>

      <h2>What if someone leaves or runs out of time?</h2>
      <p>Online, every turn has a timer. If you miss it, the computer plays that turn for you. If you keep missing turns, it plays for you until you come back. If you leave the game, your tokens are removed and the remaining players carry on. See <Link href="/play-ludo-online">how online play works</Link> for more.</p>
    </GuidePage>
  );
}
