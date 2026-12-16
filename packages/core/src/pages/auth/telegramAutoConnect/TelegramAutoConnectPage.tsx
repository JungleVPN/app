import { LoadError, Loading } from '../../../components';
import { useTelegramAutoConnect } from './useTelegramAutoConnect';

export default function TelegramAutoConnectPage() {
  const { connectFailed, retryConnect } = useTelegramAutoConnect();

  if (connectFailed) return <LoadError reason='connect_email_to_tg' onRetry={retryConnect} />;
  return <Loading />;
}
