import { describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service';

const get = vi.fn();

vi.mock('@utils/http-client', () => ({
  createBackendClient: () => ({ get }),
}));

const respond = (status: number, data: unknown) => get.mockResolvedValueOnce({ status, data });

describe('PaymentsService.hasEverPaid', () => {
  it.each([true, false])('answers %s as the payments backend does', async (result) => {
    respond(200, { result });

    await expect(new PaymentsService().hasEverPaid(846)).resolves.toBe(result);
    expect(get).toHaveBeenLastCalledWith('/internal/has-ever-paid', { params: { userId: 846 } });
  });

  it('fails when the payments backend answers with an error', async () => {
    respond(400, {});

    await expect(new PaymentsService().hasEverPaid(846)).rejects.toThrow('400');
  });
});
