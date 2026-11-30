import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy Policy', description: `What ${SITE.name} collects, why, and the choices you have.`, alternates: { canonical: '/privacy' } };

export default function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="text-sm opacity-70">Last updated: {SITE.legalUpdated}</p>
      <p>This policy explains what personal information {SITE.name} (“we”, “us”) collects when you use {SITE.domain}, why we collect it, who can see it, and what you can ask us to do. We keep it short and plain on purpose.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account details.</b> A display name and an avatar you choose. If you sign up with email, your email address and a one-way scrambled (hashed) version of your password. If you use Google or Apple sign-in, the identifier and email those services give us. Guests get a generated account with no email.</li>
        <li><b>Game data.</b> Your matches and results, level, experience, coins, diamonds, items you own, achievements, season and tournament progress, friends and friend requests, and reports you send or that are made about you.</li>
        <li><b>Security data.</b> For each signed-in device: the time, the network address (IP address) and the browser name, so you can see and sign out your devices. If you turn on two-factor sign-in, we store your authenticator secret in encrypted form and hashed recovery codes.</li>
        <li><b>Technical data.</b> Our servers briefly log requests (page, status, timing and a request ID) to run and protect the service. If the website crashes in your browser, an error report (message, technical stack and page address) may be sent to us so we can fix it.</li>
        <li><b>Chat.</b> In-game chat and emoji are shown to the players in the room and are not saved in our database. If you report a player, the report contains only what you write in it.</li>
      </ul>
      <p>We do <b>not</b> collect your phone contacts, precise location, payment details or government IDs, and we do not show advertising or sell your data.</p>

      <h2>Why we use it</h2>
      <ul>
        <li>To run the game: sign you in, seat you at a table, keep scores, coins and rewards correct.</li>
        <li>To keep the community safe: handle reports, stop cheating and abuse, and limit repeated sign-in attempts.</li>
        <li>To keep the service reliable and secure: fix errors, detect attacks and measure load.</li>
        <li>To reply when you contact us.</li>
      </ul>

      <h2>Cookies and local storage</h2>
      <p>We use only what is needed to keep you signed in and remember your settings: a secure session cookie (or a sign-in token in your browser’s local storage), plus your sound, theme and similar preferences. We do not use advertising or tracking cookies.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li><b>Other players</b> see your display name, avatar, level, equipped items and game results. Nobody sees your email.</li>
        <li><b>Service providers</b> that host our servers and database process data for us under their terms. This is our cloud hosting provider, Amazon Web Services.</li>
        <li><b>Google or Apple</b>, only if you choose to sign in with them.</li>
        <li><b>Authorities</b>, if the law requires us to, or to protect people’s safety.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>We keep account and game data while your account exists. Sign-in sessions expire after 30 days. Server request logs are kept for a short operational period. If you ask us to delete your account, we delete or anonymise your personal data, except records we must keep for safety or the law (for example, that an account was banned).</p>

      <h2>Your choices</h2>
      <ul>
        <li>Change your name and avatar any time in your profile. Sign out other devices and change your password there too.</li>
        <li>Ask us for a copy of your data, to correct it, or to delete your account, by writing from your account email to <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. We reply within 30 days.</li>
        <li>You can stop using the service at any time.</li>
      </ul>

      <h2>Security</h2>
      <p>Passwords are stored hashed, connections use HTTPS, game logic runs on our servers, and sign-in attempts are rate limited. No system is perfectly secure. If something affecting you goes wrong, we will tell you and the authorities as the law requires.</p>

      <h2>Children</h2>
      <p>{SITE.name} is meant for people aged 13 and over. If you are under 18, please use it with the permission of a parent or guardian. If you believe a child has given us personal data without permission, contact us and we will delete it.</p>

      <h2>Changes</h2>
      <p>If we change this policy in a meaningful way we will update the date above and, where it matters, tell you inside the game.</p>

      <h2>Contact</h2>
      <p>Questions or complaints about your data: <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a> or the <Link href="/contact">contact page</Link>.</p>
    </>
  );
}
