import type { Metadata } from 'next'
import { ScrollText, Handshake, Wallet, BadgeCheck, CheckCircle2, ListChecks, KeyRound, ShoppingBag, Copyright, Scale, RefreshCw } from 'lucide-react'
import LegalPage from '@/components/info/LegalPage'

export const metadata: Metadata = {
  title: 'Terms of Use | Hanala Food',
  description: 'Terms and conditions for using Hanala Food services.',
}

export default function TermsPage() {
  return (
    <LegalPage
      crumb="Terms of use"
      eyebrow="Fair for everyone"
      eyebrowIcon={<ScrollText className="h-4 w-4" />}
      title={<>Terms of <span className="text-yellow-200">Use</span></>}
      subtitle="The simple rules that keep ordering on Hanala Food safe and fair for customers, restaurants and riders."
      heroImageId="photo-1414235077428-338989a2e8c0"
      sideImageId="photo-1513104890138-7c749659a591"
      updated="November 2026"
      highlights={[
        { icon: <Handshake className="h-5 w-5" />, title: 'Clear & fair', text: 'Plain-language rules that apply equally to every customer and partner.' },
        { icon: <Wallet className="h-5 w-5" />, title: 'Transparent pricing', text: 'Prices, fees and taxes are always shown before you place an order.' },
        { icon: <BadgeCheck className="h-5 w-5" />, title: 'Verified partners', text: 'Every restaurant is reviewed before it can sell on Hanala Food.' },
      ]}
      sections={[
        {
          id: 'acceptance',
          title: 'Acceptance of terms',
          icon: <CheckCircle2 className="h-6 w-6" />,
          body: (
            <p>
              By accessing or using Hanala Food services, you agree to these Terms of Use and our Privacy Policy. If you do not agree,
              please discontinue use of the Services.
            </p>
          ),
        },
        {
          id: 'use-of-services',
          title: 'Use of services',
          icon: <ListChecks className="h-6 w-6" />,
          body: (
            <ul>
              <li>Do not misuse the Services or interfere with their normal operation.</li>
              <li>Comply with applicable laws and regulations.</li>
              <li>Provide accurate account information and keep your credentials secure.</li>
            </ul>
          ),
        },
        {
          id: 'accounts',
          title: 'Accounts and security',
          icon: <KeyRound className="h-6 w-6" />,
          body: (
            <p>
              You are responsible for maintaining the confidentiality of your account and for all activities under your account.
              Notify us immediately of any unauthorized use.
            </p>
          ),
        },
        {
          id: 'orders',
          title: 'Orders and payments',
          icon: <ShoppingBag className="h-6 w-6" />,
          body: (
            <>
              <p>
                Orders are subject to availability and confirmation by the restaurant. Prices, fees, and taxes are displayed during
                checkout.
              </p>
              <ul>
                <li>You can cancel an order while it is still pending.</li>
                <li>Refunds for problems with an order are handled through our return &amp; refund process.</li>
                <li>Some orders may require verification or cancellation per our policies.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'intellectual-property',
          title: 'Intellectual property',
          icon: <Copyright className="h-6 w-6" />,
          body: (
            <p>
              All content and trademarks are the property of Hanala Food or its licensors and may not be used without permission.
            </p>
          ),
        },
        {
          id: 'liability',
          title: 'Limitation of liability',
          icon: <Scale className="h-6 w-6" />,
          body: (
            <p>
              To the maximum extent permitted by law, Hanala Food shall not be liable for any indirect, incidental, or consequential
              damages arising from your use of the Services.
            </p>
          ),
        },
        {
          id: 'changes',
          title: 'Changes to terms',
          icon: <RefreshCw className="h-6 w-6" />,
          body: (
            <p>
              We may update these Terms from time to time. Continued use of the Services after changes constitutes acceptance of the
              updated Terms.
            </p>
          ),
        },
      ]}
    />
  )
}
