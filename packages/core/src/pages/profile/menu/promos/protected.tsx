import { AuthGuard } from '../../../../components';
import PromosAdminPage from './PromosAdminPage';

export function ProtectedPromosAdminPage() {
  return (
    <AuthGuard>
      <PromosAdminPage />
    </AuthGuard>
  );
}
