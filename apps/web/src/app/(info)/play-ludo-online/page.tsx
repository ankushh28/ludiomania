import Link from 'next/link';
import { GuidePage } from '@/components/GuidePage';
import { guideMetadata } from '@/lib/guides';

export const metadata = guideMetadata('play-ludo-online');

const FAQ = [
  ['Is Ludomania free to play?', 'Yes. Playing is free. Coins and diamonds are earned in the game and have no cash value.'],
  ['Do I need to download an app or register?', 'No download is needed: Ludomania runs in your browser on phones, tablets and computers. You can start as a guest in one tap, and create an account later to keep your progress on other devices.'],
  ['Can I play Ludo online without other people?', 'Yes. Choose Play vs Computer to start a game against bots instantly.'],
  ['Are the dice fair?', 'Every roll is generated on the server with a cryptographically secure random number generator, so no player and no modified browser page can influence it.'],
  ['Is it real-money gambling?', 'No. There is no betting, no deposits and no cash prizes.'],
] as const;

export default function PlayOnline() {
  return (
    <GuidePage slug="play-ludo-online" faq={FAQ}>
      <p>Ludomania is a free, browser-based Ludo game. Open the site on your phone or computer, tap play, and you are at a table in seconds. There is nothing to install, and you can start as a guest. This page explains the ways to play.</p>

      <h2>Quick match</h2>
      <p>Choose 2, 3 or 4 players and a mode, then tap <strong>Play now</strong>. You are seated at an open table with other players. If a seat stays empty for a short time, a computer player fills it so nobody waits long.</p>

      <h2>Play vs computer</h2>
      <p>Want to learn or just relax? Start a game against bots instantly. It is the best way to practise the rules from <Link href="/how-to-play-ludo">our beginner guide</Link> and to try <Link href="/ludo-master-mode">Master mode</Link> without pressure.</p>

      <h2>Private rooms with friends</h2>
      <p>Create a private room and share its 5-letter code. Friends enter the code and join. You can also invite people from your friends list, chat with emoji during the game, and let others watch as spectators. Read more in <Link href="/play-ludo-with-friends">play Ludo with friends</Link>.</p>

      <h2>Tournaments, seasons and rewards</h2>
      <ul>
        <li><strong>Tournaments:</strong> single-elimination brackets with coin prizes for the top places.</li>
        <li><strong>Season pass and missions:</strong> earn season experience, complete daily missions and spin the lucky wheel.</li>
        <li><strong>Achievements and leaderboard:</strong> unlock achievements and climb the rankings.</li>
        <li><strong>Customisation:</strong> collect board themes, dice skins, token styles and avatar frames with coins you earn.</li>
      </ul>
      <p>All rewards are virtual items with no cash value.</p>

      <h2>Built for fair, smooth games</h2>
      <ul>
        <li><strong>Server-side rules and dice.</strong> The server checks every move, so a changed page cannot cheat.</li>
        <li><strong>Reconnect.</strong> If your connection drops, your seat is held for about a minute and the computer takes your turns meanwhile.</li>
        <li><strong>Turn timer.</strong> Every turn has a timer so games keep moving.</li>
        <li><strong>Report and moderation.</strong> You can mute or report players, and moderators review reports.</li>
        <li><strong>Phone and desktop layouts.</strong> The table adapts to portrait, landscape and large screens, with fun sound effects you can switch off.</li>
      </ul>

      <h2>Two game modes</h2>
      <p><strong>Classic</strong> follows the traditional rules. <strong>Master</strong> adds one rule: you must capture an opponent before any of your tokens may enter the home column. See <Link href="/how-to-play-ludo">the rules</Link> and <Link href="/ludo-strategy-tips">strategy tips</Link> to get started.</p>
    </GuidePage>
  );
}
