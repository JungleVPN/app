import { LoadError, Loading } from '../../../components';
import { ChannelGateDialog } from './ChannelGateDialog';
import { useTelegramAutoConnect } from './useTelegramAutoConnect';

export default function TelegramAutoConnectPage() {
  const { connectFailed, retryConnect, channelGate } = useTelegramAutoConnect();

  if (connectFailed) return <LoadError reason='connect_email_to_tg' onRetry={retryConnect} />;
  if (channelGate) return <ChannelGateDialog {...channelGate} />;
  return <Loading />;
}
