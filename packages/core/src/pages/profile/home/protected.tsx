import { AuthGuard } from '../../../components';
import HomePage from './HomePage';

export function ProtectedHomePage() {
  return (
    <AuthGuard>
      <HomePage />
    </AuthGuard>
  );
}
