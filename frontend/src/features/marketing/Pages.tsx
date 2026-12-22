import { useState } from 'react';
import pizza from './margherita.webp';
import kitchen from './pass.webp';
import './home.css';
import {
  ArrowDown,
  ArrowRight,
  BellRing,
  CookingPot,
  Utensils,
  RotateCcw,
  ChefHat,
  ChevronDown,
  QrCode,
  ReceiptText,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '@/lib/utils';
import { Contact, DemoLink, wrap } from './Layout';
import floor from './floor.png';
import phone from './customer-order.png';

const features = [
  [
    QrCode,
    'QR ordering',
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
    'Record cash, card or UPI payments, print receipts and review sales by payment method.',
  ],
] as const;
const steps = [
  ['Scan', 'A guest opens the menu with their phone camera.'],
  ['Order', 'The guest sends an order and the waiter checks it.'],
  ['Prepare', 'The kitchen updates the ticket and the waiter serves the food.'],
  [
    'Settle',
    'The cashier records payment. The table opens for the next guests.',
  ],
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
    <figure className="relative mx-auto w-full max-w-xl pt-4 pr-[9%] pb-[8%]">
      <div className="absolute inset-0 rotate-3 rounded-[12%] bg-[#ecd6b8]" />
      <img
        width="1280"
        height="850"
        className="relative rounded-2xl border-[5px] border-primary bg-white shadow-xl"
        loading="lazy"
        src={floor}
        alt="Dining room console showing a pending order for Garden 1"
      />
      <img
        width="390"
        height="850"
        className="absolute right-0 bottom-0 w-[25%] rounded-[14%/7%] border-4 border-primary shadow-xl"
        loading="lazy"
        src={phone}
        alt="Guest phone showing the order in the kitchen"
      />
      <figcaption className="sr-only">
        Product preview with fictional restaurant data
      </figcaption>
    </figure>
  );
}

const stages = [
  [BellRing, 'Order received', '1 × Margherita pizza'],
  [CookingPot, 'In the kitchen', 'Margherita in the oven'],
  [Utensils, 'Ready to serve', 'Waiter notified'],
  [ReceiptText, 'Payment recorded', 'Receipt available'],
] as const;
function OrderPreview() {
  const [stage, setStage] = useState(0);
  const [Icon, title, description] = stages[stage];
  const last = stage === stages.length - 1;
  return (
    <aside className="order-sample" aria-label="Sample order">
      <div className="sample-top">
        Table 04 · Demo order{' '}
        <span>
          {stage + 1} / {stages.length}
        </span>
      </div>
      <div className="sample-content">
        <div key={stage} className="sample-status" aria-live="polite">
          <Icon aria-hidden size={24} />
          <div>
            <strong>{title}</strong>
            <p>{description}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label={last ? 'Replay order' : 'Next order stage'}
          onClick={() => setStage(last ? 0 : stage + 1)}
        >
          {last ? <RotateCcw size={19} /> : <ArrowRight size={20} />}
        </button>
      </div>
      <div className="sample-track" aria-hidden>
        {stages.map(([, name], i) => (
          <span key={name} className={i <= stage ? 'lit' : ''} />
        ))}
      </div>
    </aside>
  );
}
export function HomePage() {
  return (
    <>
      <section className="supper-hero" aria-label="Restaurant management">
        <img src={pizza} fetchPriority="high" alt="" className="supper-photo" />
        <div className={cn(wrap, 'supper-inner')}>
          <div className="supper-copy">
            <p className="supper-label">Free restaurant pilot</p>
            <h1>
              Run your restaurant <em>in perfect sync.</em>
            </h1>
            <p className="supper-intro">
              Guests order by QR code. Your waiters, kitchen and cashier see
              each update, right through to the final bill.
            </p>
            <div className="supper-actions">
              <DemoLink />
              <Link to="/#features">
                Explore features <ArrowDown size={17} />
              </Link>
            </div>
          </div>
          <OrderPreview />
        </div>
      </section>
      <section
        id="features"
        tabIndex={-1}
        className={cn(section, 'supper-features')}
        aria-label="Features"
      >
        <div className={wrap}>
          {features.map(([Icon, title, copy]) => (
            <article key={title}>
              <Icon aria-hidden size={32} strokeWidth={1.6} />
              <h2>{title}</h2>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section
        id="how-it-works"
        tabIndex={-1}
        className={cn(wrap, section, 'supper-flow')}
      >
        <div>
          <p className="supper-label">A table in service</p>
          <h2 className={heading}>How it works</h2>
          <ol>
            {steps.map(([name, copy], i) => (
              <li key={name}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{name}</h3>
                  <p>{copy}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <ProductPreview />
      </section>
      <section id="pricing" tabIndex={-1} className={cn(wrap, section)}>
        <div className="supper-pilot">
          <img
            loading="lazy"
            src={kitchen}
            alt="A chef plating a dish at the kitchen pass"
          />
          <div>
            <h2 className="supper-label">Free pilot program</h2>
            <p className="supper-title">Try it during service.</p>
            <p>
              We’ll set up your menu, tables and team with you. Try every
              feature available to your role, with no subscription or automatic
              renewal.
            </p>
            <DemoLink />
          </div>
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
      <section className="supper-close space-y-6 px-6 py-16 text-center">
        <h2 className={heading}>Bring Table service to your restaurant</h2>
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
