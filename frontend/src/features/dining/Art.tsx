import { useId, useState } from 'react';
import { Check, Clock3, ReceiptText, X } from 'lucide-react';
import type { Order } from './api';
import './dining.css';

export function DishArt({ name, photo }: { name: string; photo?: string }) {
  const [broken, fail] = useState(false);
  const pizza = /pizza|margherita/i.test(name);
  const drink = /coffee|tea\b|chai\b|latte|cappuccino/i.test(name);
  return (
    <div className="dish-art" aria-hidden="true">
      {photo && !broken ? (
        <img
          loading="lazy"
          src={photo}
          referrerPolicy="no-referrer"
          alt=""
          onError={() => fail(true)}
        />
      ) : (
        <div className="porcelain">
          {pizza ? (
            <div className="pizza-face">
              {Array.from({ length: 8 }, (_, i) => (
                <span
                  key={i}
                  style={{ transform: 'rotate(' + 45 * i + 'deg)' }}
                />
              ))}
              <div className="cheese-layer" />
              <div className="onion-layer">
                {Array.from({ length: 5 }, (_, i) => (
                  <i
                    key={i}
                    style={{ transform: 'rotate(' + 72 * i + 'deg)' }}
                  />
                ))}
              </div>
            </div>
          ) : /idli|dosa|uttapam/i.test(name) ? (
            <div className="south-plate">
              <i />
              <i />
              {/dosa/i.test(name) ? (
                <b />
              ) : (
                <>
                  <span />
                  <span />
                  <span />
                </>
              )}
            </div>
          ) : /biryani|rice|curry|tikka/i.test(name) ? (
            <div className="curry-bowl">
              {Array.from({ length: 7 }, (_, i) => (
                <span
                  key={i}
                  style={{ transform: 'rotate(' + i * 51 + 'deg)' }}
                />
              ))}
            </div>
          ) : drink ? (
            <div className="coffee-cup">
              <span />
            </div>
          ) : (
            <div className="dish-dome">
              <span />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function StageArt({ state }: { state: Order['status'] }) {
  const id = useId();
  const ready = state === 'READY',
    cooking = state === 'PREPARING';
  const Icon = {
    PENDING: Clock3,
    CONFIRMED: ReceiptText,
    PREPARING: Clock3,
    READY: Clock3,
    SERVED: Check,
    REJECTED: X,
  }[state];
  const caption = {
    PENDING: 'Sent to your waiter',
    CONFIRMED: 'Your ticket is in the kitchen',
    PREPARING: 'Cooking your order',
    READY: 'Ready for your waiter to serve',
    SERVED: 'Enjoy your meal',
    REJECTED: 'Please check with your waiter',
  }[state];
  return (
    <div key={state} data-stage={state} className="stage-art">
      <div aria-hidden="true" className="stage-visual">
        {cooking || ready ? (
          <svg viewBox="0 0 220 140" width="100%" height="100%">
            <defs>
              <linearGradient id={id + 'steel'}>
                <stop stopColor="#688f93" />
                <stop offset=".25" stopColor="#faffff" />
                <stop offset=".58" stopColor="#c3dfdb" />
                <stop offset=".88" stopColor="#61808b" />
                <stop offset="1" stopColor="#e3ffff" />
              </linearGradient>
              <linearGradient id={id + 'pan'} x2="0" y2="1">
                <stop stopColor="#faad56" />
                <stop offset=".2" stopColor="#ce5d29" />
                <stop offset="1" stopColor="#792f21" />
              </linearGradient>
            </defs>
            <ellipse
              cx="107"
              cy="122"
              rx="73"
              ry="8"
              fill="#062c2e"
              opacity=".35"
            />
            {cooking ? (
              <g>
                {[62, 94, 126].map((x, i) => (
                  <path
                    key={x}
                    className="flame"
                    style={{ animationDelay: -i * 0.15 + 's' }}
                    fill="#ffc550"
                    d={'M' + x + ' 90 q-15 30 4 30 q18 0 10-27 l-6 13Z'}
                  />
                ))}
                <g className="saute">
                  <path
                    d="M135 85L203 58"
                    stroke="#bfe5de"
                    strokeWidth="8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M162 74L204 57"
                    stroke="#112935"
                    strokeWidth="13"
                    strokeLinecap="round"
                  />
                  <path
                    d="M26 72 Q31 106 65 106H118Q149 104 154 72Z"
                    fill={'url(#' + id + 'pan)'}
                  />
                  <ellipse
                    cx="90"
                    cy="72"
                    rx="64"
                    ry="14"
                    fill="#253646"
                    stroke="#f7cc91"
                    strokeWidth="4"
                  />
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <g
                      key={i}
                      transform={
                        'translate(' +
                        (48 + i * 16) +
                        ' ' +
                        (71 + (i % 2) * 4) +
                        ')'
                      }
                    >
                      <rect
                        x="-7"
                        y="-7"
                        width="16"
                        height="14"
                        className="toss"
                        rx={i % 2 ? 7 : 4}
                        fill={['#f66741', '#ffc95c', '#8ad882'][i % 3]}
                        style={{ animationDelay: -i * 0.11 + 's' }}
                      />
                    </g>
                  ))}
                </g>
              </g>
            ) : (
              <g className="tray">
                <ellipse
                  cx="110"
                  cy="99"
                  rx="90"
                  ry="13"
                  fill={'url(#' + id + 'steel)'}
                />
                <ellipse cx="110" cy="95" rx="82" ry="9" fill="#52767a" />
                <g className="tray-lid" fill={'url(#' + id + 'steel)'}>
                  <circle cx="110" cy="30" r="9" />
                  <path d="M39 92 Q46 36 110 36 Q173 36 181 92 Q110 108 39 92Z" />
                  <path
                    d="M61 72Q75 49 94 48"
                    fill="none"
                    stroke="#fff"
                    strokeLinecap="round"
                    strokeWidth="5"
                    opacity=".85"
                  />
                  <path
                    d="M35 90 Q110 101 185 90"
                    stroke="#ffd181"
                    strokeWidth="5"
                    fill="none"
                  />
                </g>
              </g>
            )}
          </svg>
        ) : (
          <div className="status-medal">
            <Icon size={41} strokeWidth={2.4} />
          </div>
        )}
      </div>
      <p className="font-semibold">{caption}</p>
    </div>
  );
}
