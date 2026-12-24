import { UnauthorizedException } from '@nestjs/common';
import { Verification } from '../src/modules/order/verification';
describe('first order request credentials', () => {
  test.each([
    '',
    'Bearer 12345678',
    'Basic ' + 'a'.repeat(43),
    'Bearer ' + 'a'.repeat(44),
  ])(
    'rejects invalid authorization before reading a draft (%s)',
    async (header) => {
      const db = { $transaction: jest.fn() };
      const service = new Verification(db as never, {} as never, {} as never);
      await expect(service.status(header)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );
});
