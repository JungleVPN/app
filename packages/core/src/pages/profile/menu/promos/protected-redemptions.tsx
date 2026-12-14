import { AuthGuard } from '../../../../components';
import PromoRedemptionsPage from './PromoRedemptionsPage';

export function ProtectedPromoRedemptionsPage() {
  return (
    <AuthGuard>
      <PromoRedemptionsPage />
    </AuthGuard>
  );
}
