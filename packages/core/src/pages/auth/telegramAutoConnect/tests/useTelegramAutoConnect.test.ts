import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from '@tma.js/sdk-react';
import type { CreateUserResponseDto } from '@workspace/types';
import { describe, expect, it, vi } from 'vitest';
import { useTelegramAutoConnect } from '../useTelegramAutoConnect';

const {
  mockBackButtonHide,
  mockConnectEmail,
  mockUpsertMyMetadata,
  mockNavigate,
  mockAuthStoreInfo,
  mockSetRmnUser,
  mockPlatformStore,
  mockPhCapture,
  mockTrackUserCreated,
  mockCaptureReferral,
  mockClearReferral,
  mockClearAttribution,
  mockGetAttribution,
  mockGetReferral,
  mockTrackEmailStepViewed,
  mockTrackEmailStepSubmitted,
  mockPhIdentify,
  mockGetChannelSubscription,
  mockOpenTelegramLink,
  mockApplyUserLang,
} = vi.hoisted(() => ({
  mockBackButtonHide: vi.fn(),
  mockConnectEmail: vi.fn(),
  mockUpsertMyMetadata: vi.fn(),
  mockNavigate: vi.fn(),
  mockAuthStoreInfo: vi.fn(),
  mockSetRmnUser: vi.fn(),
  mockPlatformStore: vi.fn(),
  mockPhCapture: vi.fn(),
  mockTrackUserCreated: vi.fn(),
  mockCaptureReferral: vi.fn(),
  mockClearReferral: vi.fn(),
  mockClearAttribution: vi.fn(),
  mockGetAttribution: vi.fn(),
  mockGetReferral: vi.fn(),
  mockTrackEmailStepViewed: vi.fn(),
  mockTrackEmailStepSubmitted: vi.fn(),
  mockPhIdentify: vi.fn(),
  mockGetChannelSubscription: vi.fn(async (): Promise<object> => ({ required: false })),
  mockOpenTelegramLink: vi.fn(),
  mockApplyUserLang: vi.fn(),
}));

vi.mock('@tma.js/sdk-react', () => ({
  backButton: { hide: mockBackButtonHide },
  openTelegramLink: mockOpenTelegramLink,
}));

vi.mock('../../../../i18n', () => ({ applyUserLang: mockApplyUserLang }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../api')>()),
  useRemnawaveApi: () => ({
    connectEmail: mockConnectEmail,
    upsertMyMetadata: mockUpsertMyMetadata,
    getChannelSubscription: mockGetChannelSubscription,
  }),
  useAnalyticsApi: () => ({
    trackUserCreated: mockTrackUserCreated,
  }),
}));

vi.mock('../../../../hooks', () => ({
  useNavigation: () => mockNavigate,
}));

vi.mock('../../../../runtime', () => ({
  useAppRoutes: () => ({
    profileSubscriptionPath: '/profile/subscription',
  }),
}));

vi.mock('../../../../stores', () => ({
  useAuthStoreInfo: () => mockAuthStoreInfo(),
  useAuthStoreActions: () => ({ setRmnUser: mockSetRmnUser }),
  usePlatformStore: () => mockPlatformStore(),
}));

vi.mock('../../../../utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../utils')>();
  return {
    ...actual,
    phCapture: mockPhCapture,
    phIdentify: mockPhIdentify,
    captureReferral: mockCaptureReferral,
    clearReferral: mockClearReferral,
    clearAttribution: mockClearAttribution,
    getAttribution: mockGetAttribution,
    getReferral: mockGetReferral,
    trackEmailStepViewed: mockTrackEmailStepViewed,
    trackEmailStepSubmitted: mockTrackEmailStepSubmitted,
  };
});

function createRemnaUser(overrides: Partial<CreateUserResponseDto> = {}): CreateUserResponseDto {
  return {
    id: 1,
    shortUuid: 'short-uuid-1',
    username: 'user-1',
    status: 'ACTIVE',
    trafficLimitBytes: 0,
    trafficLimitStrategy: 'NO_RESET',
    expireAt: new Date('2030-01-01'),
    telegramId: null,
    email: null,
    description: null,
    tag: null,
    hwidDeviceLimit: null,
    externalSquadUuid: null,
    trojanPassword: 'trojan-pw',
    vlessUuid: 'vless-uuid',
    ssPassword: 'ss-pw',
    lastTriggeredThreshold: 0,
    subRevokedAt: null,
    lastTrafficResetAt: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    subscriptionUrl: 'https://example.com/sub',
    activeInternalSquads: [],
    userTraffic: {
      usedTrafficBytes: 0,
      lifetimeUsedTrafficBytes: 0,
      onlineAt: null,
      firstConnectedAt: null,
      lastConnectedNodeUuid: null,
    },
    ...overrides,
  };
}

function createTgUser(overrides: Partial<User> = {}): User {
  return { id: 555, first_name: 'Tg', ...overrides } as User;
}

function setAuthState(overrides: Partial<ReturnType<typeof mockAuthStoreInfo>> = {}) {
  mockAuthStoreInfo.mockReturnValue({
    authUser: null,
    rmnUser: null,
    tgUser: null,
    loading: false,
    authSource: null,
    tgInitDataRaw: null,
    ...overrides,
  });
}

function setPlatform(platformType: 'web' | 'telegram' | null) {
  mockPlatformStore.mockReturnValue({ platformType });
}

describe('useTelegramAutoConnect', () => {
  it('captures the referral on mount', () => {
    setAuthState();
    setPlatform('telegram');

    renderHook(() => useTelegramAutoConnect());

    expect(mockCaptureReferral).toHaveBeenCalledTimes(1);
  });

  it('fires the initial page view analytics event for telegram when no rmnUser is resolved yet', () => {
    setAuthState({ rmnUser: null });
    setPlatform('telegram');

    renderHook(() => useTelegramAutoConnect());

    expect(mockPhCapture).toHaveBeenCalledWith('initial_page_viewed', { platform: 'telegram' });
  });

  it('does not fire the initial page view analytics event once a rmnUser is already resolved', () => {
    setAuthState({ rmnUser: createRemnaUser(), tgUser: createTgUser() });
    setPlatform('telegram');

    renderHook(() => useTelegramAutoConnect());

    expect(mockPhCapture).not.toHaveBeenCalled();
  });

  it('redirects to the subscription page when a telegram user is already resolved', () => {
    setAuthState({ rmnUser: createRemnaUser(), tgUser: createTgUser() });
    setPlatform('telegram');

    renderHook(() => useTelegramAutoConnect());

    expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
  });

  it('hides the telegram back button on the telegram platform', () => {
    setAuthState();
    setPlatform('telegram');

    renderHook(() => useTelegramAutoConnect());

    expect(mockBackButtonHide).toHaveBeenCalledTimes(1);
  });

  describe('creating the account', () => {
    const openMiniApp = (tgUser: User = createTgUser({ id: 777, language_code: 'ru' })) => {
      setAuthState({ tgUser });
      setPlatform('telegram');
      return renderHook(() => useTelegramAutoConnect());
    };

    it('creates the account without an email, keeping the referral code', async () => {
      mockGetReferral.mockReturnValue('MTAwMQ.sig');
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      openMiniApp();

      await waitFor(() =>
        expect(mockConnectEmail).toHaveBeenCalledWith('', { referralCode: 'MTAwMQ.sig' }),
      );
    });

    it('stores the new account and lands on the subscription page', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ id: 1003, telegramId: 777 }));

      openMiniApp();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockSetRmnUser).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1003, telegramId: 777 }),
      );
      expect(mockPhIdentify).toHaveBeenCalledWith('1003');
    });

    it('tracks the new account with its attribution once, then clears referral and attribution', async () => {
      mockGetAttribution.mockReturnValue({ platform: 'telegram' });
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      const { rerender } = openMiniApp();
      rerender();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockTrackUserCreated).toHaveBeenCalledTimes(1);
      expect(mockTrackUserCreated).toHaveBeenCalledWith(
        expect.objectContaining({ telegramId: 777 }),
        { platform: 'telegram' },
      );
      expect(mockClearReferral).toHaveBeenCalledTimes(1);
      expect(mockClearAttribution).toHaveBeenCalledTimes(1);
    });

    it('does not track the account as created when there is no attribution', async () => {
      mockGetAttribution.mockReturnValue(null);
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      openMiniApp();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockTrackUserCreated).not.toHaveBeenCalled();
    });

    it('creates only one account when the page renders again before it lands', async () => {
      mockConnectEmail.mockReturnValue(new Promise(() => {}));

      const { rerender } = openMiniApp();
      rerender();
      await waitFor(() => expect(mockConnectEmail).toHaveBeenCalled());
      rerender();

      expect(mockConnectEmail).toHaveBeenCalledTimes(1);
    });

    it('saves the Telegram language on the new account', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));
      mockUpsertMyMetadata.mockResolvedValue(null);

      openMiniApp(createTgUser({ id: 777, language_code: 'ru' }));

      await waitFor(() => expect(mockUpsertMyMetadata).toHaveBeenCalledWith({ lang: 'ru' }));
    });

    it('does not save a language Telegram did not report', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      openMiniApp(createTgUser({ id: 777, language_code: undefined }));

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockUpsertMyMetadata).not.toHaveBeenCalled();
    });

    it('still lands on the subscription page when the language cannot be saved', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));
      mockUpsertMyMetadata.mockRejectedValue(new Error('metadata down'));

      const { result } = openMiniApp();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(result.current.connectFailed).toBe(false);
    });

    it('shows the account as being created while it is in flight', () => {
      mockConnectEmail.mockReturnValue(new Promise(() => {}));

      const { result } = openMiniApp();

      expect(result.current.isConnecting).toBe(true);
    });

    it('reports the failure instead of connecting forever when creating the account fails', async () => {
      mockConnectEmail.mockRejectedValue(new Error('network down'));

      const { result } = openMiniApp();

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
      expect(result.current.isConnecting).toBe(false);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('reports the failure when no account comes back', async () => {
      mockConnectEmail.mockResolvedValue(null);

      const { result } = openMiniApp();

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
      expect(mockSetRmnUser).not.toHaveBeenCalled();
    });

    it('creates the account again on retry and goes on to the subscription page', async () => {
      mockConnectEmail
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue(createRemnaUser({ telegramId: 777 }));
      const { result } = openMiniApp();
      await waitFor(() => expect(result.current.connectFailed).toBe(true));

      act(() => result.current.retryConnect());

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockConnectEmail).toHaveBeenCalledTimes(2);
      expect(result.current.connectFailed).toBe(false);
    });

    it('does not create an account for a Telegram user who already has one', async () => {
      setAuthState({ tgUser: createTgUser(), rmnUser: createRemnaUser() });
      setPlatform('telegram');

      await act(async () => {
        renderHook(() => useTelegramAutoConnect());
      });

      expect(mockConnectEmail).not.toHaveBeenCalled();
    });

    it('does not create an account before Telegram has identified the user', async () => {
      setAuthState({ tgUser: null });
      setPlatform('telegram');

      const { result } = await act(async () => renderHook(() => useTelegramAutoConnect()));

      expect(mockConnectEmail).not.toHaveBeenCalled();
      expect(result.current.isConnecting).toBe(false);
    });

    it('does not count an email step', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      openMiniApp();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockTrackEmailStepViewed).not.toHaveBeenCalled();
      expect(mockTrackEmailStepSubmitted).not.toHaveBeenCalled();
    });
  });

  describe('joining the channel first', () => {
    const channelUrl = 'https://t.me/in_the_jungle';
    const REQUIRED = { required: true, channelUrl };

    const openOutsideTheChannel = async () => {
      mockGetChannelSubscription.mockResolvedValue(REQUIRED);
      setAuthState({ tgUser: createTgUser({ id: 777, language_code: 'ru' }) });
      setPlatform('telegram');
      const view = renderHook(() => useTelegramAutoConnect());
      await waitFor(() => expect(view.result.current.channelGate).not.toBeNull());
      return view;
    };

    const events = () => mockPhCapture.mock.calls.map(([event]) => event);

    it('asks to join instead of creating the account', async () => {
      const { result } = await openOutsideTheChannel();

      expect(result.current.channelGate).toMatchObject({
        isChecking: false,
        notSubscribed: false,
      });
      expect(result.current.isConnecting).toBe(false);
      expect(mockConnectEmail).not.toHaveBeenCalled();
      expect(events()).toContain('channel_gate_shown');
    });

    it('asks in the Telegram language', async () => {
      await openOutsideTheChannel();

      expect(mockApplyUserLang).toHaveBeenCalledWith('ru');
    });

    it('opens the channel inside Telegram', async () => {
      const { result } = await openOutsideTheChannel();

      act(() => result.current.channelGate?.join());

      expect(mockOpenTelegramLink).toHaveBeenCalledWith(channelUrl);
      expect(events()).toContain('channel_gate_join_clicked');
    });

    it('says so when the check finds no subscription', async () => {
      const { result } = await openOutsideTheChannel();

      act(() => result.current.channelGate?.check());
      expect(result.current.channelGate?.isChecking).toBe(true);

      await waitFor(() => expect(result.current.channelGate?.notSubscribed).toBe(true));
      expect(result.current.channelGate?.isChecking).toBe(false);
      expect(mockConnectEmail).not.toHaveBeenCalled();
      expect(events().filter((event) => event === 'channel_gate_shown')).toHaveLength(1);
      expect(events()).toContain('channel_gate_check_failed');
      expect(events()).not.toContain('channel_gate_passed');
    });

    it('hides the last answer while checking again', async () => {
      const { result } = await openOutsideTheChannel();
      act(() => result.current.channelGate?.check());
      await waitFor(() => expect(result.current.channelGate?.notSubscribed).toBe(true));

      act(() => result.current.channelGate?.check());

      expect(result.current.channelGate?.notSubscribed).toBe(false);
      await waitFor(() => expect(result.current.channelGate?.notSubscribed).toBe(true));
    });

    it('creates the account once the check passes', async () => {
      const { result } = await openOutsideTheChannel();
      mockGetChannelSubscription.mockResolvedValue({ required: false });
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      act(() => result.current.channelGate?.check());

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockConnectEmail).toHaveBeenCalledTimes(1);
      expect(result.current.channelGate).toBeNull();
      expect(events()).toContain('channel_gate_passed');
    });

    it('records no gate for someone who never had to join', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));
      setAuthState({ tgUser: createTgUser() });
      setPlatform('telegram');

      renderHook(() => useTelegramAutoConnect());

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(events().filter((event) => String(event).startsWith('channel_gate'))).toEqual([]);
    });

    it('offers a retry when the subscription cannot be asked about', async () => {
      mockGetChannelSubscription.mockRejectedValue(new Error('network down'));
      setAuthState({ tgUser: createTgUser() });
      setPlatform('telegram');

      const { result } = renderHook(() => useTelegramAutoConnect());

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
      expect(mockConnectEmail).not.toHaveBeenCalled();
    });

    it('drops the question when a later check cannot be asked, leaving the retry', async () => {
      const { result } = await openOutsideTheChannel();
      mockGetChannelSubscription.mockRejectedValue(new Error('network down'));

      act(() => result.current.channelGate?.check());

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
      expect(result.current.channelGate).toBeNull();
    });
  });
});
