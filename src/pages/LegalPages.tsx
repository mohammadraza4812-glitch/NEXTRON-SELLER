import React from 'react';

export const TermsPage: React.FC = () => (
  <div className="mx-auto max-w-3xl animate-rise px-4 py-12 sm:px-6">
    <h1 className="font-display text-3xl font-bold text-white">Terms &amp; Conditions</h1>
    <p className="mt-2 text-sm text-slate-400">Clear payment terms, redeem code disclosures, and account-transfer risks.</p>

    <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-300">
      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">1. Publisher Terms &amp; Account-Transfer Risks</h2>
        <p className="mt-2">
          Buying, selling, or transferring Free Fire or Roblox accounts may violate the respective game publisher&apos;s
          terms of service and can result in account suspension, lock, or permanent ban. Operators and buyers should
          verify whether account transfers are permitted in their jurisdiction before completing any listing or
          transaction.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">2. Payment Terms &amp; No Stored Wallet</h2>
        <p className="mt-2">
          All listed prices are expressed in Indian Rupees (INR). NEXTRON does not operate a buyer wallet, escrow
          balance, or prepaid credit account. Each order is handled individually through a transparent purchase request
          and manual admin handover confirmation.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">3. Google Play Redeem Code &amp; Reference Transparency</h2>
        <p className="mt-2">
          If Google Play redeem codes are accepted for an order, submitting a code means it is intentionally used to
          pay for that specific order ID. The submitted reference or code will be visible strictly to authorized
          NEXTRON administrators for payment verification. Codes are never collected silently, and automated format or
          duplicate checks do not guarantee that a code is funded or valid prior to authorized payment verification.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">4. Order Acceptance &amp; Private Chat</h2>
        <p className="mt-2">
          Submitting a purchase request creates an order record in Pending status. Only after the admin accepts the
          request does private in-app order chat unlock. Never move payment coordination or credential handovers to
          unverified external chat links.
        </p>
      </section>
    </div>
  </div>
);

export const PrivacyPage: React.FC = () => (
  <div className="mx-auto max-w-3xl animate-rise px-4 py-12 sm:px-6">
    <h1 className="font-display text-3xl font-bold text-white">Privacy Policy</h1>
    <p className="mt-2 text-sm text-slate-400">How NEXTRON handles credentials, orders, payment references, and chat data.</p>

    <div className="mt-8 space-y-8 text-sm leading-relaxed text-slate-300">
      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">1. Credential Protection</h2>
        <p className="mt-2">
          Passwords for both buyers and administrators are stored strictly as salted cryptographic hashes (scrypt).
          Existing passwords are never displayed to administrators or returned by any API endpoint. Password resets use
          one-time hashed codes approved by an admin.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">2. Access Isolation</h2>
        <p className="mt-2">
          Every authenticated API checks server-side session ownership. Buyers can only view their own orders,
          notifications, and order conversations. Only authenticated administrators can view catalog controls, buyer
          directories, and authorized payment reference records.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">3. Payment Reference Handling</h2>
        <p className="mt-2">
          Payment references and redeem codes are masked in list views and hashed for automated cross-order duplicate
          detection. Raw values are retrieved only via an authenticated admin-only action for authorized payment
          verification. Buyers should avoid submitting unrelated or reusable payment credentials.
        </p>
      </section>

      <section className="border-t border-white/[0.08] pt-6">
        <h2 className="font-display text-lg font-semibold text-white">4. Uploaded Images</h2>
        <p className="mt-2">
          Account screenshots and buyer profile avatars are validated by file signature (PNG, JPEG, or WEBP), size
          capped at 5 MB, and stored under randomized filenames.
        </p>
      </section>
    </div>
  </div>
);
