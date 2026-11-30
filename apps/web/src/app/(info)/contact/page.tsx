import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '@/lib/site';

export const metadata: Metadata = { title: 'Contact and support', description: `How to reach the ${SITE.name} team.`, alternates: { canonical: '/contact' } };

export default function Contact() {
  return (
    <>
      <h1>Contact and support</h1>
      <p>Email us at <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. We usually reply within 2 working days.</p>
      <h2>Things we can help with</h2>
      <ul>
        <li><b>A bug or a problem in a game.</b> Tell us the room code, the time, and what you saw.</li>
        <li><b>Your account.</b> Name changes, a locked account, or a ban you think was a mistake.</li>
        <li><b>Your data.</b> To get a copy of your data or have your account deleted, email us from the address on the account. See the <Link href="/privacy">Privacy Policy</Link>.</li>
        <li><b>Reporting a player.</b> The quickest way is the report button inside the game. It sends the report straight to our moderators.</li>
      </ul>
      <p>Please never send us your password. We will never ask for it.</p>
    </>
  );
}
