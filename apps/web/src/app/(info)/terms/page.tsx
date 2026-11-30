import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '@/lib/site';

export const metadata: Metadata = { title: 'Terms of Use', description: `The rules for using ${SITE.name}.`, alternates: { canonical: '/terms' } };

export default function Terms() {
  return (
    <>
      <h1>Terms of Use</h1>
      <p className="text-sm opacity-70">Last updated: {SITE.legalUpdated}</p>
      <p>By creating an account or playing on {SITE.domain} you agree to these terms. If you do not agree, please do not use the service.</p>

      <h2>1. Who can play</h2>
      <p>You must be at least 13 years old. If you are under 18, you need the permission of a parent or guardian. One person should use one account. Guest accounts are for trying the game.</p>

      <h2>2. Free to play, no real-money gaming</h2>
      <p>{SITE.name} is entertainment. There is no betting, wagering or cash prize of any kind. Coins and diamonds are virtual items with <b>no cash value</b>: they cannot be bought for money, sold, transferred outside the game or exchanged for money or goods. We may change prices, rewards and prizes inside the game at any time. If we ever offer paid items, these terms will be updated first.</p>

      <h2>3. Fair play</h2>
      <p>You agree not to:</p>
      <ul>
        <li>cheat, exploit bugs, use bots or scripts to play for you, or interfere with dice, timers or the servers;</li>
        <li>use more than one account to gain rewards, win-trade in tournaments or collude with other players;</li>
        <li>harass, threaten or impersonate anyone, promote hate, or use offensive names or avatars;</li>
        <li>post spam, advertising, personal data of others, or anything illegal;</li>
        <li>try to break into the service or other people’s accounts, or overload our systems.</li>
      </ul>

      <h2>4. Your account</h2>
      <p>Keep your password and two-factor codes private. You are responsible for what happens on your account. Tell us at once if you think someone else has accessed it.</p>

      <h2>5. Moderation</h2>
      <p>We may warn, suspend or permanently ban accounts that break these terms, and remove virtual items or results gained unfairly. Reports about players are reviewed by our moderators, and we keep a record of moderation actions. If you think we made a mistake, contact us.</p>

      <h2>6. Our content and your content</h2>
      <p>The game, its design, logo and software belong to {SITE.name} or its licensors. You may play it, but you may not copy, resell or reverse-engineer it. Names and messages you post stay yours, but you give us permission to show them to other players as part of the game.</p>

      <h2>7. Availability</h2>
      <p>We work hard to keep the game running, but we do not promise it will always be available or error-free. We may change, pause or end features, and we may reset in-game progress if needed to fix serious problems.</p>

      <h2>8. Liability</h2>
      <p>The service is provided “as is”. To the extent allowed by law, we are not liable for indirect or consequential losses, or for loss of virtual items or game progress. Nothing here limits rights you have under law that cannot be limited.</p>

      <h2>9. Ending your account</h2>
      <p>You can stop playing at any time and ask us to delete your account (see the <Link href="/privacy">Privacy Policy</Link>). We may end access if you break these terms.</p>

      <h2>10. Changes and law</h2>
      <p>We may update these terms. The date above will change and, for important changes, we will tell you in the game. If you keep playing after a change, you accept it. These terms are governed by the laws of India, unless your local consumer law says otherwise.</p>

      <h2>11. Contact</h2>
      <p><a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a></p>
    </>
  );
}
