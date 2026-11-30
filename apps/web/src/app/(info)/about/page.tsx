import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '@/lib/site';

export const metadata: Metadata = { title: 'About', description: `What ${SITE.name} is and how it keeps games fair.`, alternates: { canonical: '/about' } };

export default function About() {
  return (
    <>
      <h1>About {SITE.name}</h1>
      <p>{SITE.name} is a free online version of Ludo, the classic race-around-the-board game. It is made for quick games with friends, family and players from anywhere, on a phone or a computer, without installing anything.</p>
      <h2>What makes it different</h2>
      <ul>
        <li><b>Fair by design.</b> Dice rolls and every rule check happen on our server, using a cryptographically secure random generator. A modified browser page cannot change a roll.</li>
        <li><b>No real-money gaming.</b> There is no betting, no deposits and no cash prizes. Coins and diamonds are in-game items with no cash value.</li>
        <li><b>Made for real life.</b> If your connection drops you can come back to your seat, and a timer plays for you if you step away.</li>
        <li><b>Safe community.</b> You can report players, and moderators can act on reports. Chat is rate limited.</li>
      </ul>
      <h2>Modes</h2>
      <p>Play <b>Classic</b> Ludo, or <b>Master</b> mode, where you must capture an opponent before you can enter your home column. Play with 2, 3 or 4 players, in a private room with friends, a quick match, or against the computer.</p>
      <h2>Get in touch</h2>
      <p>Questions, ideas or problems? Visit our <Link href="/contact">contact page</Link> or write to {SITE.supportEmail}.</p>
    </>
  );
}
