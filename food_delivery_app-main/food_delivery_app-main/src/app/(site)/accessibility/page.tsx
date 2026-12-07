import type { Metadata } from 'next'
import { Accessibility, Keyboard, Contrast, Type, HeartHandshake, Wrench, MessageSquareHeart, TrendingUp } from 'lucide-react'
import LegalPage from '@/components/info/LegalPage'

export const metadata: Metadata = {
  title: 'Accessibility | Hanala Food',
  description: 'Our commitment to accessibility and inclusive experience for all users.',
}

export default function AccessibilityPage() {
  return (
    <LegalPage
      crumb="Accessibility"
      eyebrow="Good food for everyone"
      eyebrowIcon={<Accessibility className="h-4 w-4" />}
      title={<>Accessibility <span className="text-yellow-200">for all</span></>}
      subtitle="We want everyone to be able to find, order and enjoy their favourite meals — whatever device or ability."
      heroImageId="photo-1559339352-11d035aa65de"
      sideImageId="photo-1512621776951-a57141f2eefd"
      updated="November 2026"
      highlights={[
        { icon: <Keyboard className="h-5 w-5" />, title: 'Keyboard friendly', text: 'Search, menus and checkout work without a mouse, with visible focus.' },
        { icon: <Contrast className="h-5 w-5" />, title: 'Readable contrast', text: 'Colours are chosen to meet WCAG 2.1 AA contrast guidelines.' },
        { icon: <Type className="h-5 w-5" />, title: 'Scalable text', text: 'Layouts adapt when you zoom or enlarge text in your browser.' },
      ]}
      sections={[
        {
          id: 'commitment',
          title: 'Our commitment',
          icon: <HeartHandshake className="h-6 w-6" />,
          body: (
            <p>
              Hanala Food is committed to providing an accessible and inclusive experience for all users, including people with
              disabilities. We strive to conform to WCAG 2.1 AA guidelines and continuously improve our products.
            </p>
          ),
        },
        {
          id: 'measures',
          title: 'Measures we take',
          icon: <Wrench className="h-6 w-6" />,
          body: (
            <ul>
              <li>Semantic HTML and ARIA attributes for assistive technologies.</li>
              <li>Keyboard navigable interface and visible focus states.</li>
              <li>Color contrast that meets or exceeds WCAG recommendations.</li>
              <li>Texts with sufficient size and scalable layouts.</li>
              <li>Alt text for images and labels for form controls.</li>
            </ul>
          ),
        },
        {
          id: 'feedback',
          title: 'Feedback',
          icon: <MessageSquareHeart className="h-6 w-6" />,
          body: (
            <p>
              We welcome your feedback on accessibility. If you encounter accessibility barriers on our Services, please let us know
              via <strong>support@hanala.food</strong> or our contact page.
            </p>
          ),
        },
        {
          id: 'improvements',
          title: 'Ongoing improvements',
          icon: <TrendingUp className="h-6 w-6" />,
          body: (
            <p>
              Accessibility is an ongoing effort. We review new features for accessibility and train our team on inclusive design and
              development practices.
            </p>
          ),
        },
      ]}
    />
  )
}
