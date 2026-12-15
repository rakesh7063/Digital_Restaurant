import { paginate, windowFor } from '../src/common/input';
test('request one extra row to detect next page', () => {
  const query = { page: 3, limit: 2 };
  expect(windowFor(query)).toEqual({ skip: 4, take: 3 });
  expect(paginate([5, 6, 7], query)).toEqual({
    ...query,
    items: [5, 6],
    hasMore: true,
  });
});
test('full last page has no further pages', () => {
  expect(paginate(['a', 'b'], { page: 1, limit: 2 }).hasMore).toBe(false);
});
