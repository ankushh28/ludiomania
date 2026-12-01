import Link from 'next/link';
import { GuidePage } from '@/components/GuidePage';
import { guideMetadata } from '@/lib/guides';

export const metadata = guideMetadata('play-ludo-with-friends');

const FAQ = [
  ['How do friends join my Ludo room?', 'Share the 5-letter room code. Friends open Ludomania, type the code in the room code box and tap Join. You can also invite people from your friends list.'],
  ['How many friends can play together?', 'A room holds two to four players. More people can join as spectators and watch the game.'],
  ['Do my friends need an account?', 'No. Guests can join with a code. An account is only needed to keep progress, add friends and enter tournaments.'],
  ['What if one of us loses connection?', 'The seat is held for about a minute while the player reconnects. Meanwhile a computer player takes the turns.'],
] as const;

export default function WithFriends() {
  return (
    <GuidePage slug="play-ludo-with-friends" faq={FAQ}>
      <p>Ludo is at its best with people you know. In Ludomania you can set up a private game in a few taps, whether your friends are in the same room or in another country.</p>

      <h2>Start a private room</h2>
      <ol className="list-decimal space-y-1 pl-5 [&_li]:!list-decimal">
        <li>Open <Link href="/">Ludomania</Link> and sign in, or continue as a guest.</li>
        <li>Choose the number of players (2, 3 or 4) and the mode.</li>
        <li>Tap <strong>Private room</strong>. You get a 5-letter room code.</li>
        <li>Send the code to your friends by message. They paste it into <strong>Have a room code?</strong> and tap <strong>Join</strong>.</li>
        <li>When everyone is in, the host taps <strong>Start game</strong>. Empty seats can be filled by computer players.</li>
      </ol>

      <h2>Invite from your friends list</h2>
      <p>Add friends by name and see who is online. When they are online, you can send an invite straight into your room, and they get a notification they can accept with one tap.</p>

      <h2>Chat, emoji and sounds</h2>
      <p>Send quick emoji reactions or short messages during the game. Funny sound effects play on sixes and captures, and you can turn sound, the meme sounds or music off at any time. Chat is rate limited, and you can mute or report anyone who spoils the fun.</p>

      <h2>Let others watch</h2>
      <p>Anyone with the room code can choose <strong>Watch</strong> to follow the game as a spectator without taking a seat.</p>

      <h2>Perfect for family game night</h2>
      <p>Because the game runs in the browser, everyone can use whatever device they have: a phone, a tablet, a laptop. New to Ludo? Share our <Link href="/how-to-play-ludo">beginner rules</Link> first. Want a challenge? Try <Link href="/ludo-master-mode">Master mode</Link> together.</p>
    </GuidePage>
  );
}
