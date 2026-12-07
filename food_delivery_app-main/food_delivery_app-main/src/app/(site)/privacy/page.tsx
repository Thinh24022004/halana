import type { Metadata } from 'next'
import { ShieldCheck, Lock, EyeOff, UserCog, BookOpen, Database, Share2, ServerCog, SlidersHorizontal, Cookie } from 'lucide-react'
import LegalPage from '@/components/info/LegalPage'

export const metadata: Metadata = {
  title: 'Privacy Policy | Hanala Food',
  description: 'Learn how Hanala Food collects, uses, and protects your information.',
}

export default function PrivacyPage() {
  return (
    <LegalPage
      crumb="Privacy policy"
      eyebrow="Your data, your control"
      eyebrowIcon={<ShieldCheck className="h-4 w-4" />}
      title={<>Privacy <span className="text-yellow-200">Policy</span></>}
      subtitle="How Hanala Food collects, uses and protects your information when you order with us."
      heroImageId="photo-1504674900247-0877df9cc836"
      sideImageId="photo-1495474472287-4d71bcdd2085"
      updated="November 2026"
      highlights={[
        { icon: <EyeOff className="h-5 w-5" />, title: 'We never sell your data', text: 'Your personal information is never sold to advertisers or third parties.' },
        { icon: <Lock className="h-5 w-5" />, title: 'Encrypted & protected', text: 'Passwords are hashed and every request travels over a secure connection.' },
        { icon: <UserCog className="h-5 w-5" />, title: 'You are in control', text: 'Update your profile, addresses and notifications at any time.' },
      ]}
      sections={[
        {
          id: 'introduction',
          title: 'Introduction',
          icon: <BookOpen className="h-6 w-6" />,
          body: (
            <p>
              At Hanala Food, we are committed to safeguarding your privacy. This Privacy Policy outlines how we collect, use, and
              protect your personal information when you interact with our website, mobile application, and related services
              (collectively, the “Services”). By using our Services, you agree to the practices described in this policy.
            </p>
          ),
        },
        {
          id: 'information-we-collect',
          title: 'Information we collect',
          icon: <Database className="h-6 w-6" />,
          body: (
            <>
              <p>We collect the following types of information to enhance and deliver our Services:</p>
              <ul>
                <li><strong>Personal information:</strong> your name, email address, phone number and delivery addresses.</li>
                <li><strong>Order data:</strong> the dishes you order, payments and delivery status.</li>
                <li><strong>Usage data:</strong> how you interact with our Services, such as features used and items viewed.</li>
                <li><strong>Technical information:</strong> device details like IP address and browser type.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'use-of-information',
          title: 'Use of information',
          icon: <SlidersHorizontal className="h-6 w-6" />,
          body: (
            <>
              <p>We use your data to:</p>
              <ul>
                <li>Process your orders and deliver your food.</li>
                <li>Provide and personalize our Services, including search and recommendations.</li>
                <li>Improve functionality and user experience.</li>
                <li>Communicate updates, promotions, and support.</li>
              </ul>
            </>
          ),
        },
        {
          id: 'sharing',
          title: 'Sharing of information',
          icon: <Share2 className="h-6 w-6" />,
          body: (
            <p>
              We do not sell your personal information. We share only what is needed with the restaurant preparing your order and with
              trusted service providers (such as payment processors) who help us operate the Services, subject to strict
              confidentiality obligations.
            </p>
          ),
        },
        {
          id: 'cookies',
          title: 'Cookies & local storage',
          icon: <Cookie className="h-6 w-6" />,
          body: (
            <p>
              We use a secure cookie to keep you signed in, and your browser’s local storage for conveniences such as your cart and
              recent searches. You can clear these at any time from your browser settings.
            </p>
          ),
        },
        {
          id: 'security',
          title: 'Data security',
          icon: <ServerCog className="h-6 w-6" />,
          body: (
            <p>
              We implement administrative, technical, and physical safeguards designed to protect your information. However, no
              method of transmission over the internet is 100% secure.
            </p>
          ),
        },
        {
          id: 'your-choices',
          title: 'Your choices',
          icon: <UserCog className="h-6 w-6" />,
          body: (
            <ul>
              <li>You may update your account details and addresses in your profile.</li>
              <li>You can opt out of marketing emails by using the unsubscribe link.</li>
              <li>You can ask us to export or delete your account by contacting support.</li>
            </ul>
          ),
        },
      ]}
    />
  )
}
