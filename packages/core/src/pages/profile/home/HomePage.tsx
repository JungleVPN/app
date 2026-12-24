import {
  IconBuildingBank,
  IconDevices,
  IconHeadset,
  IconInfinity,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { coreEnv, getTelegramStickerUrl } from '../../../env';
import { useNavigation } from '../../../hooks';
import { useAppRoutes } from '../../../runtime';
import { Block, Page, TgsSticker } from '../../../ui';
import { FloatingButton } from '../../../ui/FloatingButton';

const FEATURES = [
  { key: 'home.features.apps', Icon: IconBuildingBank },
  { key: 'home.features.devices', Icon: IconDevices },
  { key: 'home.features.traffic', Icon: IconInfinity },
  { key: 'home.features.guarantee', Icon: IconShieldCheck },
  { key: 'connectEmailPage.feature_support', Icon: IconHeadset },
] as const;

/** The welcome screen of an account that has never paid. */
export default function HomePage() {
  const { t } = useTranslation();
  const stickerFileId = coreEnv.welcomeStickerFileId || coreEnv.menuStickerFileId;
  const navigate = useNavigation();
  const { profilePlansPath } = useAppRoutes();

  return (
    <Page
      icon={
        stickerFileId ? (
          <TgsSticker src={getTelegramStickerUrl(stickerFileId)} className='h-28 w-28' />
        ) : undefined
      }
      title={t('home.title')}
      subtitle={t('home.subtitle')}
      showBackButton={false}
    >
      <Block>
        <ul className='flex flex-col'>
          {FEATURES.map(({ key, Icon }) => (
            <li key={key} className='flex items-center gap-3 px-4 py-3'>
              <span className='flex size-8 shrink-0 items-center justify-center'>
                <Icon stroke={1.5} aria-hidden='true' />
              </span>
              <span className='text-sm font-medium'>{t(key)}</span>
            </li>
          ))}
        </ul>
      </Block>
      <FloatingButton onPress={() => navigate(profilePlansPath)}>
        {t('home.connect')}
      </FloatingButton>
    </Page>
  );
}
