import type { Metadata } from 'next';
import Link from 'next/link';
import { faqLd, graph, ldString, breadcrumbLd } from '@/lib/seo';
import { SITE } from '@/lib/site';

const TITLE = 'ऑनलाइन लूडो मुफ़्त खेलें: दोस्तों या कंप्यूटर के साथ';
const DESCRIPTION = 'Ludomania पर ऑनलाइन लूडो मुफ़्त खेलें। दोस्तों के साथ प्राइवेट रूम, कंप्यूटर के साथ अभ्यास, टूर्नामेंट और इनाम। फ़ोन या कंप्यूटर के ब्राउज़र में, डाउनलोड नहीं।';

export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: ${TITLE}` },
  description: DESCRIPTION,
  keywords: ['ऑनलाइन लूडो', 'लूडो गेम', 'लूडो मुफ़्त', 'दोस्तों के साथ लूडो', 'लूडो खेलें'],
  alternates: { canonical: '/hi', languages: { en: '/', hi: '/hi', 'x-default': '/' } },
  openGraph: { type: 'website', locale: 'hi_IN', siteName: SITE.name, title: `${SITE.name}: ${TITLE}`, description: DESCRIPTION, url: '/hi' },
};

const FAQ = [
  ['क्या Ludomania मुफ़्त है?', 'हाँ, खेलना मुफ़्त है। सिक्के और हीरे खेलकर कमाए जाते हैं और उनकी कोई नकद कीमत नहीं है।'],
  ['क्या यह जुआ या असली पैसे वाला खेल है?', 'नहीं। यहाँ कोई सट्टा, जमा राशि या नकद इनाम नहीं है। टूर्नामेंट के इनाम सिर्फ़ गेम के सिक्के हैं।'],
  ['क्या कोई ऐप डाउनलोड करना पड़ेगा?', 'नहीं। फ़ोन या कंप्यूटर के किसी भी आधुनिक ब्राउज़र में ludomania.in खोलें और खेलें।'],
  ['क्या पासा निष्पक्ष है?', 'हर पासा हमारे सर्वर पर सुरक्षित रैंडम जनरेटर से फेंका जाता है। कोई खिलाड़ी, यहाँ तक कि हम भी, उसे प्रभावित नहीं कर सकते।'],
] as const;

const WAYS = [
  ['⚡', 'क्विक मैच', 'अभी खेलना शुरू करें। सीट खाली रहे तो कंप्यूटर खिलाड़ी जुड़ जाता है।'],
  ['👥', 'दोस्तों के साथ', 'प्राइवेट रूम बनाएँ और 5 अक्षर का कोड दोस्तों को भेजें।'],
  ['🤖', 'कंप्यूटर के साथ', 'बिना इंतज़ार के अभ्यास करें और नए मोड आज़माएँ।'],
  ['🏆', 'टूर्नामेंट', 'नॉकआउट मुकाबलों में सिक्के जीतें।'],
] as const;

export default function HindiHome() {
  const data = graph(breadcrumbLd([{ name: 'होम', path: '/hi' }]), faqLd(FAQ));
  return (
    <div lang="hi" className="space-y-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldString(data) }} />
      <h1>ऑनलाइन लूडो मुफ़्त खेलें</h1>
      <p>Ludomania एक मुफ़्त ऑनलाइन लूडो है। फ़ोन या कंप्यूटर पर साइट खोलें, एक टैप में मेहमान बनकर शुरू करें और कुछ ही सेकंड में टेबल पर बैठ जाएँ। कुछ इंस्टॉल करने की ज़रूरत नहीं।</p>
      <p><Link href="/" className="btn !no-underline">अभी खेलें</Link> <Link href="/" hrefLang="en" lang="en" className="ml-3 text-sm">English</Link></p>

      <h2>खेलने के तरीके</h2>
      <ul>
        {WAYS.map(([icon, name, text]) => <li key={name}><span aria-hidden="true">{icon}</span> <b>{name}</b>: {text}</li>)}
      </ul>

      <h2>लूडो सीखें</h2>
      <p>नए हैं? <Link href="/hi/how-to-play-ludo">लूडो कैसे खेलें: पूरे नियम</Link> पढ़ें। खेल में बदलाव चाहिए तो <Link href="/ludo-master-mode">मास्टर मोड</Link> और <Link href="/ludo-strategy-tips">जीतने के 10 टिप्स</Link> (अंग्रेज़ी) देखें।</p>

      <section aria-labelledby="faq-hi">
        <h2 id="faq-hi">अक्सर पूछे जाने वाले सवाल</h2>
        <div className="space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="rounded-2xl bg-black/10 p-4 dark:bg-white/10"><summary className="cursor-pointer font-bold">{q}</summary><p className="mt-2 text-sm">{a}</p></details>
          ))}
        </div>
      </section>
    </div>
  );
}
