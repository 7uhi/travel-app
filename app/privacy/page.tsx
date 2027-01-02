import Link from "next/link";

import { ContactEmail, LegalPage } from "@/components/legal/LegalPage";
import { DELETED_USER_NAME } from "@/lib/account";
import { AI_EARLIEST_START, MINIMUM_AGE } from "@/lib/legal";

export const metadata = {
  title: "Privacy policy",
  description: "What Roam collects, who can see it, and how to delete it.",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        Roam is a tool for planning group trips. This policy explains what we
        collect when you use it, who can see it, and how to delete it.
        &ldquo;Roam&rdquo;, &ldquo;we&rdquo;, and &ldquo;us&rdquo; mean the
        people who run this service.
      </p>
      <p>
        <strong>The short version:</strong> we keep what you sign in with and
        what you add to Roam, so we can run the app and show it to the people on
        your trips. We don&apos;t sell your information, show ads, or use
        analytics or tracking cookies. You can delete your account at any time.
      </p>

      <h2>What we collect</h2>
      <h3>When you sign in with Google</h3>
      <ul>
        <li>Your name, email address, and profile photo.</li>
        <li>
          An ID that links your Google account to Roam, and the sign-in tokens
          Google issues. We only ask Google for this basic profile. We
          can&apos;t see your contacts, calendar, email, or files.
        </li>
      </ul>
      <h3>When you sign in with email</h3>
      <ul>
        <li>Your email address, and the name you give us.</li>
        <li>
          A record of each sign-in code we send, with a scrambled form of your
          network address, so we can stop abuse. We delete it after about a day.
        </li>
      </ul>
      <h3>What you add</h3>
      <ul>
        <li>
          <strong>Your travel profile:</strong> pace, budget, daily rhythm,
          lodging style, interests, and any dietary or accessibility notes you
          write.
        </li>
        <li>
          <strong>Trips:</strong> titles, destinations, dates, itineraries,
          activities, ideas, comments, polls and votes, the days you&apos;re free,
          and your answers to each trip&apos;s questions.
        </li>
        <li>
          <strong>Bookings:</strong> flights, stays, and other reservations you
          add, with details such as dates and confirmation numbers.
        </li>
        <li>
          <strong>Money:</strong> expenses, how they&apos;re split, and
          repayments. Roam only records these amounts. It never handles real
          payments or asks for bank or card details.
        </li>
        <li>
          <strong>Packing:</strong> shared and personal packing lists, and the
          templates you save.
        </li>
        <li>
          <strong>Invites:</strong> the invite links you create.
        </li>
      </ul>
      <h3>When you vote through a poll link without an account</h3>
      <ul>
        <li>
          The name you type and what you vote for. A cookie in your browser lets
          you change your vote.
        </li>
      </ul>
      <h3>When you turn on notifications</h3>
      <ul>
        <li>
          An address and keys that your browser makes for that device, so we can
          send notifications to it. We delete them when you turn notifications
          off. If you sign out instead, they stop there, and we delete the
          address the next time we would have sent one.
        </li>
      </ul>
      <h3>Automatically</h3>
      <ul>
        <li>
          A cookie that keeps you signed in, plus the short-lived cookies the
          sign-in process needs. We don&apos;t use advertising or analytics
          cookies.
        </li>
        <li>
          Basic request logs kept by our hosting provider, such as your IP
          address, browser type, and the pages requested. They&apos;re used to
          keep the service running and secure.
        </li>
        <li>
          Error reports when something goes wrong, so we can fix it (see
          Sentry below).
        </li>
      </ul>

      <h2>Who can see it</h2>
      <p>
        <strong>The other members of your trips</strong> can see:
      </p>
      <ul>
        <li>Your name, email address, and profile photo.</li>
        <li>
          Your travel profile, <strong>including any dietary or accessibility
          notes</strong>. These notes can reveal health information, so only
          write what you&apos;re comfortable sharing with everyone on your trips.
        </li>
        <li>
          Everything you add to the trip, including your availability, your
          answers to the trip&apos;s questions, ideas you suggest, comments you
          write, polls you start, how you vote, bookings you share, and expenses and
          repayments involving you.
        </li>
      </ul>
      <p>
        <strong>Only you</strong> can see your personal packing list, your packing
        templates, and bookings you mark &ldquo;Only me&rdquo;.
      </p>
      <p>
        Anyone with a valid invite link can join that trip and see what&apos;s in
        it, so share invite links only with people you mean to invite. Trip
        owners can revoke links and remove members.
      </p>
      <p>
        Trip owners and editors can also share a link to a single poll. Anyone
        with it can see the question, the options, how many votes each has, and
        the name of whoever asked, and can vote. They can&apos;t see who voted or
        anything else on the trip. If you vote through one, the trip&apos;s
        members see your name and your vote.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To sign you in and run Roam&apos;s features.</li>
        <li>To show your information to the members of your trips, as above.</li>
        <li>
          To email you about your trips: a reminder when your group needs your
          answers or your vote, news when dates or a destination are picked,
          a poll closes, or someone comments, and a note before a trip starts.
          That&apos;s one email a day at most. Every email has a link to stop
          them, and you can also turn them off on your account page.
        </li>
        <li>
          To send the same reminders and news, and new polls, as notifications to
          the devices where you turned them on. News comes as it happens.
        </li>
        <li>To keep Roam secure, prevent abuse, and fix problems.</li>
        <li>To reply when you contact us.</li>
      </ul>
      <p>
        We don&apos;t sell your information, share it for advertising, or use it
        to build profiles about you outside Roam.
      </p>

      <h2 id="ai-suggestions">AI suggestions</h2>
      <p>
        Roam has an optional feature that suggests activity ideas for a trip. It
        is off unless the trip&apos;s owner turns it on, and we won&apos;t start
        it before {AI_EARLIEST_START}. The ideas are written by Claude, an AI
        model made by Anthropic, which we use through Amazon Web Services (AWS).
      </p>
      <p>
        <strong>What is sent.</strong> When someone on the trip asks for ideas,
        we send AWS:
      </p>
      <ul>
        <li>the trip&apos;s destination, dates, budget, and currency;</li>
        <li>
          the titles of ideas and planned activities, whoever added them, and
          how many votes each idea has; and
        </li>
        <li>
          a summary, without names, of the travel profiles and trip answers of
          the members who agreed to include theirs. Must-dos and dealbreakers
          are sent as they were typed.
        </li>
      </ul>
      <p>
        <strong>What is never sent.</strong> Dietary and accessibility notes,
        email addresses, invite links, bookings, expenses, packing lists,
        comments, who voted for what, and anything from your other trips. Titles, must-dos, and
        dealbreakers are whatever people typed, so please leave names and health
        details out of them.
      </p>
      <p>
        <strong>Your choice.</strong> Each member decides whether their own
        answers are included, and can change their mind on the trip&apos;s
        Preferences tab. Until you agree, your answers are left out. You must be
        18 or over to agree or to ask for ideas. The owner can turn the feature
        off at any time.
      </p>
      <p>
        <strong>What happens to it.</strong> AWS processes the request in the
        United States. It doesn&apos;t share it with Anthropic, and neither
        company uses it to train AI models. We&apos;ve set our AWS account not
        to store requests or replies. The one exception is material that
        AWS&apos;s automated checks flag as child sexual abuse, which AWS may
        keep, review, and report.
      </p>
      <p>
        <strong>What Roam keeps.</strong> Each time someone asks for ideas, we
        record who asked, for which trip, when, whether it worked, and what it
        cost, so we can limit use and spending. We don&apos;t record what was
        sent or suggested. Suggestions are saved only if someone adds one to the
        trip.
      </p>

      <h2>Services we rely on</h2>
      <p>
        These companies process information on our behalf, only to provide
        their service:
      </p>
      <ul>
        <li>
          <strong>Vercel</strong> hosts the app and keeps its request logs.
        </li>
        <li>
          <strong>Supabase</strong> hosts our database, in the United States.
        </li>
        <li>
          <strong>Sentry</strong> receives error reports when something breaks
          in Roam. A report includes the error, the page it happened on (with
          invite links removed), and your browser and device type. It never
          includes your name, email address, cookies, or anything you typed.
        </li>
        <li>
          <strong>Google</strong> handles sign-in if you use it. Your profile photo is loaded
          from Google&apos;s servers, so Google may see when someone views it.
        </li>
        <li>
          <strong>Geoapify</strong> suggests places while you type a location or
          destination, and finds the places on your trip for its map. It receives
          what you type in those boxes, the locations of the trip&apos;s
          activities and bookings, and the trip&apos;s destination, but not who
          you are.
        </li>
        <li>
          <strong>OpenFreeMap</strong> provides the background of a trip&apos;s
          map. When you open the map, your browser loads it from their servers, so
          they receive your network address and which area you&apos;re looking at,
          but not your trip or who you are.
        </li>
        <li>
          <strong>Resend</strong> delivers our emails. It receives your email
          address and what the email says, such as a sign-in code, your first name,
          or a trip&apos;s name, destination, and dates, or who commented on which
          activity, and keeps them for 30 days.
        </li>
        <li>
          <strong>Apple, Google, Microsoft, or Mozilla</strong>, depending on
          your browser, delivers notifications to the devices where you turned
          them on. They&apos;re encrypted, so that company can&apos;t read what
          they say.
        </li>
        <li>
          <strong>Amazon Web Services</strong> runs the AI model behind activity
          suggestions, only on trips where they&apos;re turned on (see{" "}
          <a href="#ai-suggestions">AI suggestions</a>).
        </li>
      </ul>
      <p>
        Your information is stored in the United States. We may also disclose
        information if the law requires it, or to protect the safety of our
        users or the public.
      </p>

      <h2>How long we keep it, and deleting it</h2>
      <p>
        We keep your information while you have an account. You can delete
        your account at any time from your{" "}
        <Link href="/account">account page</Link>. When you do:
      </p>
      <ul>
        <li>
          Your name, email address, photo, travel profile, any Google sign-in
          link, and the addresses for notifications are erased, and you&apos;re
          signed out everywhere.
        </li>
        <li>
          Trips where you were the only member are deleted. You leave every
          other trip, and your availability, trip answers, votes, private
          bookings, personal packing list, and invite links are removed from them.
        </li>
        <li>
          Shared trip records, such as expenses, repayments, shared
          bookings, ideas you suggested, comments you wrote, and polls you
          started, stay on their trips so the other members&apos; plans and
          balances still add up. They show you as &ldquo;{DELETED_USER_NAME}
          &rdquo; instead of your name.
        </li>
        <li>
          Our record of AI requests you made stays, but no longer leads back to
          your name or email address.
        </li>
      </ul>
      <p>
        When you open a trip, your browser saves its plan and bookings on that
        device, so you can read them without internet. Signing out there deletes
        them.
      </p>
      <p>
        When a trip owner deletes a trip, everything in it is deleted. Our
        record of AI requests stays, without the link to that trip, so that
        deleting a trip doesn&apos;t reset the limits. Copies in
        our providers&apos; logs and any backups are removed on their regular
        schedules.
      </p>
      <p>
        If you voted through a poll link, you can take your vote back on that
        page while voting is open, which deletes your name too. Otherwise both
        are deleted with the poll or the trip, or when an owner or editor removes
        them.
      </p>

      <h2>Your choices and rights</h2>
      <p>
        You can see and change your travel profile at any time, and delete your
        account yourself. Depending on where you live, you may also have the
        right to get a copy of your information, correct it, or object to how we
        use it. Email us at <ContactEmail /> and we&apos;ll respond within 30
        days. We won&apos;t treat you differently for using these rights.
      </p>

      <h2>Security</h2>
      <p>
        Roam is served only over HTTPS. Access to the database is limited to
        the app and the people who run it. No service is perfectly secure, but
        if a breach affects your information, we&apos;ll tell you as the law
        requires.
      </p>

      <h2>Children</h2>
      <p>
        Roam isn&apos;t for anyone under {MINIMUM_AGE}. If we learn that someone
        under {MINIMUM_AGE} has an account, we&apos;ll delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we&apos;ll update the date at the top. For
        significant changes, we&apos;ll give you notice, for example in the app,
        before they take effect.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or requests: <ContactEmail />.
      </p>
    </LegalPage>
  );
}
