import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Feedback } from './Feedback';
import { Receipt, Catalog } from './Components';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});
it('offers Google only after skipping without writing a rating', async () => {
  const link = 'https://g.page/r/TestListing/review';
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      name: 'Cafe',
      number: '1',
      amount: '15.00',
      stars: null,
      googleReviewUrl: link,
      dishes: [],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Feedback token="test" />
    </QueryClientProvider>,
  );
  await screen.findByText('Payment successful');
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getAllByRole('button', { name: /stars/ })).toHaveLength(5);
  const user = userEvent.setup();
  await user.type(
    screen.getByLabelText('Note to the owner (optional)'),
    'Unsubmitted draft',
  );
  await user.click(screen.getByRole('button', { name: 'Skip' }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByText('Submit Rating')).toBeNull();
  expect(screen.getByRole('link').getAttribute('href')).toBe(link);
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('filters rated and best-selling dishes independently on a read-only menu', async () => {
  const item = { price: '12.00', available: true };
  render(
    <Catalog
      menu={{
        restaurantName: 'Cafe',
        tableName: '',
        available: false,
        categories: [
          {
            id: '1',
            name: 'Food',
            items: [
              { ...item, id: '1', name: 'Dosa', bestSeller: true },
              {
                ...item,
                id: '2',
                name: 'Tea',
                topRated: true,
                rating: 4.5,
                ratingCount: 6,
              },
            ],
          },
        ],
      }}
    />,
  );
  const user = userEvent.setup();
  expect(screen.getByText('No ratings yet')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Best Sellers' }));
  expect(screen.queryByText('Tea')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Top Rated' }));
  expect(screen.getByText('★ 4.5 (6)')).toBeTruthy();
  expect(screen.queryByText('Dosa')).toBeNull();
});

it('explains insecure phone connections without launching a PDF or offering print', () => {
  vi.stubGlobal('isSecureContext', false);
  render(
    <Receipt
      token="x"
      table="Garden"
      restaurant="Cafe"
      bill={{
        id: 'bill',
        number: '42',
        sessionId: 's',
        payment: { method: 'CASH' },
        status: 'PAID',
        items: [],
        total: '12.50',
      }}
    />,
  );
  expect(
    (
      screen.getByRole('button', {
        name: 'Download bill PDF',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(screen.getByText(/trusted HTTPS/)).toBeTruthy();
  expect(screen.queryByText(/Print bill/)).toBeNull();
});
it.each([1, 2, 3, 4, 5])(
  'offers the same independent public link after %i stars',
  async (stars) => {
    const link = 'https://g.page/r/TestListing/review';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          name: 'Cafe',
          number: '1',
          amount: '15.00',
          stars,
          googleReviewUrl: link,
          dishes: [],
        }),
      ),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Feedback token="demo" />
      </QueryClientProvider>,
    );
    expect(
      (
        await screen.findByRole('link', { name: 'Share on Google' })
      ).getAttribute('href'),
    ).toBe(link);
    expect(screen.getByText(/We’d love to welcome you back/)).toBeTruthy();
  },
);
