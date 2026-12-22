import {
  ArrowDown,
  ChefHat,
  ChevronDown,
  QrCode,
  ReceiptText,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/utils';
import { Contact, DemoLink, wrap } from './Layout';
import floor from './floor.png';
import phone from './customer-order.png';

const features = [
  [
    QrCode,
    'QR menus & live orders',
    'Guests scan their table code, browse dishes and track their order. They can call a waiter or request the bill from the same screen.',
  ],
  [
    ChefHat,
    'Kitchen display',
    'Waiters confirm incoming orders. Cooks see tickets by table and mark dishes as preparing or ready for service.',
  ],
  [
    ReceiptText,
    'Billing & reports',
    'Record cash or external UPI payments, print receipts and review sales by payment method.',
  ],
] as const;
const steps = [
  ['Scan', 'A guest opens the menu with their phone camera.'],
  ['Order', 'The guest sends an order and the waiter checks it.'],
  ['Prepare', 'The kitchen updates the ticket and the waiter serves the food.'],
  ['Settle', 'The cashier records payment and closes the table.'],
];
const questions = [
  [
    'Do guests need to install an app?',
    'No. Guests open the menu in a mobile browser without creating an account.',
  ],
  [
    'What do I need for service?',
    'Use internet-connected phones, tablets or computers with a browser. Set up your menu and tables, then print a QR code for each table.',
  ],
  [
    'Does Table service collect payments?',
    'Cashiers record cash or UPI payments made outside the app. Table service does not move money.',
  ],
  [
    'Can I try it at my restaurant?',
    'Request a demo. Our team will confirm a start date and help set up your menu, tables and staff accounts.',
  ],
  [
    'How do I get help?',
    'Email the team using the contact address below. Please leave passwords and table codes out of your email.',
  ],
];
const section = 'scroll-mt-24 outline-none';
const heading = 'text-3xl font-bold tracking-tight text-primary sm:text-4xl';
function ProductPreview() {
  return (
    <figure className="relative mx-auto w-full max-w-xl pt-4 pr-[9%] pb-[8%] lg:col-span-6">
      <div className="absolute inset-0 rotate-3 rounded-[12%] bg-teal-100/70" />
      <img
        width="1280"
        height="850"
        className="relative rounded-2xl border-[5px] border-primary bg-white shadow-xl"
        src={floor}
        alt="Dining room console showing a pending order for Garden 1"
      />
      <img
        width="390"
        height="850"
        className="absolute right-0 bottom-0 w-[25%] rounded-[14%/7%] border-4 border-primary shadow-xl"
        src={phone}
        alt="Guest phone showing the order in the kitchen"
      />
      <figcaption className="sr-only">
        Product preview with fictional restaurant data
      </figcaption>
    </figure>
  );
}
export function HomePage() {
  return (
    <>
      <div className="market-hero overflow-hidden">
        <div
          className={cn(
            wrap,
            'grid grid-cols-4 items-center gap-y-12 py-14 lg:grid-cols-12 lg:gap-x-6 lg:py-24',
          )}
        >
          <div className="col-span-4 space-y-6 lg:col-span-6">
            <p className="text-xs font-bold tracking-[.16em] text-accent uppercase">
              Free restaurant pilot
            </p>
            <h1 className="max-w-xl text-[34px] leading-[1.07] tracking-[-.045em] sm:text-[52px] xl:text-[56px]">
              Run your restaurant from{' '}
              <span className="text-accent">one dashboard.</span>
            </h1>
            <p className="max-w-md leading-relaxed text-muted sm:text-lg">
              Share your menu before guests arrive. At the table, let them
              order, follow their dishes and download a paid receipt while your
              team manages service.
            </p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <DemoLink />
              <Button asChild variant="ghost" className="text-accent">
                <Link to="/#features">
                  Explore features <ArrowDown />
                </Link>
              </Button>
            </div>
          </div>
          <div className="col-span-4 lg:col-span-6">
            <ProductPreview />
          </div>
        </div>
      </div>
      <section
        id="features"
        tabIndex={-1}
        className={cn(wrap, section, 'grid gap-5 py-14 lg:grid-cols-3')}
        aria-label="Features"
      >
        {features.map(([Icon, title, copy]) => (
          <Card key={title} className="space-y-3 p-7">
            <span className="inline-flex rounded-xl bg-teal-50 p-3 text-accent">
              <Icon />
            </span>
            <h2 className="text-xl font-bold text-primary">{title}</h2>
            <p className="leading-relaxed text-muted">{copy}</p>
          </Card>
        ))}
      </section>
      <section
        id="how-it-works"
        tabIndex={-1}
        className={cn(wrap, section, 'pb-16 pt-6')}
      >
        <h2 className={heading}>How it works</h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([name, copy], i) => (
            <li key={name} className="border-t-2 border-teal-200 pt-5">
              <h3 className="text-xl font-bold text-primary">
                <span className="mr-3 text-accent">0{i + 1}</span>
                {name}
              </h3>
              <p className="mt-2 leading-relaxed text-muted">{copy}</p>
            </li>
          ))}
        </ol>
      </section>
      <section id="pricing" tabIndex={-1} className={cn(wrap, section)}>
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-teal-50 p-6 sm:p-12">
          <div>
            <h2 className="font-semibold text-accent">Free pilot program</h2>
            <p className="my-4 text-primary">
              <strong className="text-3xl tracking-tight">
                Try it during service
              </strong>
            </p>
            <p className="max-w-lg text-muted">
              Request a demo for your restaurant. We set up your team manually,
              with all current features available to each authorized role. No
              subscription or automatic renewal.
            </p>
          </div>
          <DemoLink />
        </div>
      </section>
      <section
        id="faq"
        tabIndex={-1}
        className={cn(wrap, section, 'grid gap-6 py-16 lg:grid-cols-[2fr_3fr]')}
      >
        <h2 className={heading}>Frequently asked questions</h2>
        <div>
          {questions.map(([q, a]) => (
            <details
              key={q}
              name="faq"
              className="group border-b border-border"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-5 font-semibold text-primary focus-visible:outline-accent">
                {q}
                <ChevronDown className="group-open:rotate-180" />
              </summary>
              <p className="pb-6 leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="space-y-6 bg-background px-6 py-16 text-center">
        <h2 className={heading}>See a table through service</h2>
        <p className="text-muted">
          Walk through a guest order with us, from the first scan to the printed
          bill.
        </p>
        <DemoLink />
      </section>
    </>
  );
}
export function Policy({ privacy = false }: { privacy?: boolean }) {
  return (
    <article className="mx-auto max-w-2xl space-y-6 px-6 py-16 leading-relaxed">
      <p className="text-sm font-semibold text-accent">Draft for review</p>
      <h1>{privacy ? 'Privacy notice' : 'Demo terms'}</h1>
      {privacy ? (
        <>
          <p>
            When you submit a demo request, we store your name, restaurant,
            contact details, city, optional message and consent time to arrange
            a walkthrough. Our email provider may process these details to
            notify the team. Use the contact address below to request removal.
          </p>
          <p>
            Staff and guest tools use browser session storage to keep sessions
            active. Please keep passwords, table codes and customer information
            out of enquiries.
          </p>
          <p>
            For questions or to request deletion of an enquiry, email the team.
          </p>
        </>
      ) : (
        <>
          <p>
            The free demonstration uses sample restaurant data. An enquiry does
            not confirm a booking or start a subscription.
          </p>
          <p>
            Pilot participation is free. Our team confirms onboarding directly
            and manages access. There is no automatic renewal.
          </p>
          <p>
            Payments are recorded manually. The demo does not process payments
            or provide a live checkout. Confirm payment independently before
            closing a bill.
          </p>
          <p>Contact us to discuss access or service limits.</p>
        </>
      )}
      <Contact />
      <div>
        <Link to="/" className="font-semibold text-accent underline">
          Back to home
        </Link>
      </div>
    </article>
  );
}
