import type { Metadata } from "next";
import Link from "next/link";
import { CookieSettingsLink } from "@/components/ConsentBanner";
import { CAPS } from "@/components/Sale";
import { ADS_ON } from "@/lib/consent";
import { PRIVACY_EMAIL as CONTACT_EMAIL } from "@/lib/site";

const UPDATED = "19 December 2026";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Fairlight Value collects, the cookies it uses for visits and ads, your choices, and how to delete your data.",
  alternates: { canonical: "/privacy" },
};

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-line pt-8 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
      <h2 className="font-display text-2xl font-normal leading-tight tracking-tight">{title}</h2>
      <div className="space-y-4 leading-relaxed text-ink-soft [&_a]:underline [&_a]:decoration-gold [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-10">
      <header className="rise max-w-2xl">
        <div className={`${CAPS} text-gold`}>Privacy</div>
        <h1 className="mt-5 font-display text-5xl font-light leading-[1.05] tracking-tight sm:text-6xl">Your data, <em className="font-normal text-sale">plainly</em></h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">
          You can use Fairlight Value without telling us anything about yourself. Here is exactly what we keep, the cookies we use, and the choices you have.
        </p>
        <p className="mt-4 text-sm text-faint">Last updated {UPDATED}</p>
      </header>

      <Part title="Who we are">
        <p>Fairlight Value (fairlightvalue.com) shows which clothing brands in Pakistan are on sale, using the prices in each brand&apos;s own online shop. We are independent and not connected to any brand. In this policy, &ldquo;we&rdquo; means Fairlight Value.</p>
      </Part>

      <Part title="Without an account">
        <p>Browsing sales and deals needs no account, and we don&apos;t ask for your name or email. We count visits with Google Analytics{ADS_ON ? <>, and show ads from Google</> : null}, as described below. In Europe and the UK, we ask first.</p>
        <p>If you suggest a brand for us to add, we keep only the brand name and web address you type, and how many people asked for it: nothing about you.</p>
      </Part>

      <Part title="When you sign in">
        <p>You sign in with your Google account. When you choose to, Google shares these with us:</p>
        <ul>
          <li><strong>Your name and email address</strong>, so we can greet you and send the alerts you ask for.</li>
          <li><strong>A link to your Google profile picture</strong>, shown in the corner of the page while you&apos;re signed in.</li>
          <li><strong>Google&apos;s ID for your account</strong>, so we recognise you next time, even if your email changes.</li>
        </ul>
        <p>We never see your Google password, and we don&apos;t get access to your Gmail, contacts, Drive or anything else in your Google account.</p>
        <p>We also keep <strong>the brands you follow</strong>, how big a discount you asked to hear about, and <strong>which sales we&apos;ve already emailed you about</strong>, so you get one email per sale.</p>
        <p>If you watch a piece for a price drop, we keep <strong>which piece and the price you chose</strong>, and the price we last told you about.</p>
        <p>If you turn on <strong>notifications</strong> on a device, your browser gives us an address for sending them to that device, which we keep with your account. You can turn them off on your alerts page or in your browser&apos;s settings, and we forget the address.</p>
      </Part>

      <Part title="How we use it">
        <ul>
          <li>To sign you in and keep you signed in.</li>
          <li>To email you when a brand you follow has a sale on, with its best deals, or when a piece you watch drops to your price. Each email has a link to stop that alert.</li>
          <li>To send the same alerts as notifications to the devices where you turned them on.</li>
        </ul>
        <p>That&apos;s all. We don&apos;t send newsletters or marketing emails, we never use your email or alerts for ads, and we don&apos;t sell, rent or trade your information. We use the information Google shares with us when you sign in only for the purposes above.</p>
      </Part>

      <Part title="Who else sees it">
        <ul>
          <li><strong>Google</strong>, which runs {ADS_ON ? "sign-in, Google Analytics and our ads (Google AdSense)" : "sign-in and Google Analytics"}. Google&apos;s use of data is covered by the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a>, and <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses information from sites that use its services</a> explains what it does with what it sees here.</li>
          <li><strong>Our email delivery service</strong>, which receives your email address and the alert&apos;s content in order to deliver it.</li>
          <li><strong>Your browser&apos;s notification service</strong> (Google for Chrome and Android, Apple for Safari and iPhone, Mozilla for Firefox), which carries each notification to your device. The notification itself is encrypted so that only your device can read it.</li>
          <li><strong>Amazon Web Services</strong>, where our servers and database run.</li>
        </ul>
        <p>These companies handle data on our behalf. We would also share information if the law required us to.</p>
      </Part>

      <Part title="Counting visits">
        <p>We use Google Analytics to see how many people visit and which pages they read. It records things like the pages you view, your browser and device, and your approximate location, and sets cookies to tell visits apart. Its advertising features are switched off, and we never send it your name, email or alerts.</p>
        <p>We also keep our own simple count on our server: the pages opened in each visit and in what order, the time, the site you came from, whether you&apos;re on a phone, tablet or computer, whether you opened the site from its app on your home screen, and whether you installed it or turned notifications on or off. Your browser keeps a random number so we can tell visits apart; we don&apos;t record your IP address, name or email with it. It follows the same choice as Google Analytics, and turning analytics off also deletes that number.</p>
        <p>In Europe and the UK, it runs only if you say yes when we ask. Anywhere, you can turn it off in <CookieSettingsLink inText />, with your browser&apos;s privacy settings, or with Google&apos;s <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">opt-out add-on</a>. The site works the same either way.</p>
      </Part>

      {ADS_ON && (
        <Part title="Ads">
          <p>To keep the site free, we show ads from <strong>Google AdSense</strong>. Ads never change which brands we list or how we rank them.</p>
          <ul>
            <li>Third-party vendors, including Google, use cookies to serve ads based on your previous visits to this website and other websites.</li>
            <li>Google&apos;s use of advertising cookies lets it and its partners show you ads based on your visits to this site and other sites on the internet.</li>
            <li>You can turn off personalised ads in Google&apos;s <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Ads Settings</a>. You can also turn off other companies&apos; use of cookies for personalised ads at <a href="https://www.aboutads.info/choices" target="_blank" rel="noopener noreferrer">aboutads.info</a> or, in Europe, <a href="https://www.youronlinechoices.eu" target="_blank" rel="noopener noreferrer">youronlinechoices.eu</a>.</li>
          </ul>
          <p>In Europe and the UK, Google asks for your consent before using ad cookies, through a consent message it has certified. You can change your answer at any time in <CookieSettingsLink inText />. Elsewhere, turning ads off in Cookie settings means the ads you see aren&apos;t picked for you. You&apos;ll still see ads, chosen from the page you&apos;re reading.</p>
        </Part>
      )}

      <Part title="Cookies">
        <ul>
          <li><strong>fv_session</strong>: keeps you signed in, for up to 60 days or until you sign out. Set only when you sign in. Scripts on the page can&apos;t read it.</li>
          <li><strong>fv_consent</strong>: remembers your cookie choice for 180 days, so we don&apos;t ask again.</li>
          <li><strong>fv_visitor and fv_visit</strong> (kept in your browser&apos;s local storage, not cookies): random numbers for our own visit count, as above. Only when analytics is allowed.</li>
          <li><strong>Google Analytics cookies</strong> (names starting <code>_ga</code>): count visits, as above. Only with your consent in Europe and the UK.</li>
          {ADS_ON && <li><strong>Google ad cookies</strong> (such as <code>__gads</code>, <code>__gpi</code> and <code>IDE</code>, and <code>FCCDCF</code> for your consent answer in Europe and the UK): show ads, limit how often you see the same one, and measure them. Personalised ads only with your consent in Europe and the UK.</li>}
          <li><strong>Google sign-in</strong>: when the &ldquo;Sign in with Google&rdquo; button appears, Google may use its own cookies, under Google&apos;s policy.</li>
        </ul>
      </Part>

      <Part title="How long we keep it">
        <ul>
          <li><strong>Your account and alerts</strong>: until you delete your account.</li>
          <li><strong>Sign-in sessions</strong>: up to 60 days, or until you sign out.</li>
          <li><strong>Copies of emails we&apos;ve sent you</strong>: 30 days, in case one fails and needs sending again.</li>
          <li><strong>Visit statistics</strong>: our own, 90 days; Google Analytics, as long as it keeps them under our settings.</li>
          <li><strong>Your cookie choice</strong>: 180 days, then we ask again.</li>
        </ul>
      </Part>

      <Part title="Your choices">
        <ul>
          <li><strong>Choose your cookies</strong> at any time in <CookieSettingsLink inText />, also in the footer of every page.</li>
          <li><strong>Stop an alert</strong> with the link in any alert email, or on <Link href="/account">your alerts page</Link>.</li>
          <li><strong>Delete your account</strong> on <Link href="/account">your alerts page</Link>. This deletes your name, email, alerts, sessions and any emails we still hold for you, straight away.</li>
          <li><strong>Remove our access</strong> to your Google sign-in at any time in your <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Google account settings</a>.</li>
          <li><strong>Ask us</strong> what we hold about you, or to correct or delete it, by writing to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
        </ul>
      </Part>

      <Part title="If you're in Europe or the UK">
        <p>Data protection law (the GDPR and the UK GDPR) gives you rights over your data. Our reasons for using it:</p>
        <ul>
          <li><strong>Your account and alerts</strong>: to provide the service you asked for.</li>
          <li><strong>Analytics{ADS_ON ? " and ad" : ""} cookies</strong>: your consent, which you can take back at any time in <CookieSettingsLink inText />.</li>
          <li><strong>Keeping the site safe and working</strong>: our legitimate interest in running it.</li>
        </ul>
        <p>You can ask us for a copy of your data, to correct or delete it, to limit how we use it, or to send it to you in a form you can take elsewhere, and you can object to how we use it. Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>: we&apos;ll answer within a month. You can also complain to your data protection authority. Our servers are in the United States, so your data is handled there, under the safeguards our providers offer for transfers from Europe and the UK.</p>
      </Part>

      <Part title="Keeping it safe">
        <p>The site is served over HTTPS. Your sign-in is kept in a cookie that scripts on the page can&apos;t read, and our database stores only a scrambled form of it, so a copy of the database couldn&apos;t be used to sign in as you. Only the people who run Fairlight Value can reach the database. No system is perfectly secure, but we keep as little about you as we can.</p>
      </Part>

      <Part title="Children">
        <p>Fairlight Value isn&apos;t meant for children under 13, and we don&apos;t knowingly let them sign in. If you think a child has given us their details, write to us and we&apos;ll delete them.</p>
      </Part>

      <Part title="Changes">
        <p>If we change what we collect or how we use it, we&apos;ll update this page and the date at the top. If a change affects what we do with your email address, we&apos;ll tell you by email before it takes effect.</p>
      </Part>

      <Part title="Contact">
        <p>Questions about your data: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
      </Part>
    </article>
  );
}
