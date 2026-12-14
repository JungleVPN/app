import type { AdminPromoDto, CreatePromoDto, UpdatePromoDto } from '@workspace/types';
import { useCallback, useEffect, useState } from 'react';
import { usePaymentsApi } from '../../../../runtime';

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function usePromosAdmin() {
  const paymentsApi = usePaymentsApi();
  const [promos, setPromos] = useState<AdminPromoDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setPromos(await paymentsApi.listAdminPromos());
    } catch (err) {
      setLoadError(messageOf(err, 'Load failed'));
    } finally {
      setIsLoading(false);
    }
  }, [paymentsApi]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (saved: AdminPromoDto) =>
    setPromos((current) =>
      current.some((promo) => promo.code === saved.code)
        ? current.map((promo) => (promo.code === saved.code ? saved : promo))
        : [saved, ...current],
    );

  const create = useCallback(
    async (dto: CreatePromoDto) => {
      const saved = await paymentsApi.createAdminPromo(dto);
      replace(saved);
      return saved;
    },
    [paymentsApi],
  );

  const update = useCallback(
    async (code: string, dto: UpdatePromoDto) => {
      const saved = await paymentsApi.updateAdminPromo(code, dto);
      replace(saved);
      return saved;
    },
    [paymentsApi],
  );

  return { promos, isLoading, loadError, reload: load, create, update };
}
