import { act, renderHook, waitFor } from '@testing-library/react';
import type { User } from '@tma.js/sdk-react';
import {
  type CreateUserResponseDto,
  EMAIL_LINKED_TO_OTHER_TELEGRAM_CODE,
  EMAIL_VERIFICATION_REQUIRED_CODE,
} from '@workspace/types';
import type { SyntheticEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../../api';
import { useConnectEmail } from '../useConnectEmail';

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
  mockGetReferralUserId,
  mockCurrentScope,
  mockTrackEmailStepViewed,
  mockTrackEmailStepSubmitted,
  mockSignInWithOtp,
  mockVerifyOtp,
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
  mockGetReferralUserId: vi.fn(),
  mockCurrentScope: vi.fn(),
  mockTrackEmailStepViewed: vi.fn(),
  mockTrackEmailStepSubmitted: vi.fn(),
  mockSignInWithOtp: vi.fn(),
  mockVerifyOtp: vi.fn(),
}));

vi.mock('@tma.js/sdk-react', () => ({
  backButton: { hide: mockBackButtonHide },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../api')>()),
  useRemnawaveApi: () => ({
    connectEmail: mockConnectEmail,
    upsertMyMetadata: mockUpsertMyMetadata,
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
    authGateRedirectPath: '/login',
  }),
  useSupabaseClient: () => ({
    auth: { signInWithOtp: mockSignInWithOtp, verifyOtp: mockVerifyOtp },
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
    captureReferral: mockCaptureReferral,
    clearReferral: mockClearReferral,
    clearAttribution: mockClearAttribution,
    getAttribution: mockGetAttribution,
    getReferralUserId: mockGetReferralUserId,
    currentScope: mockCurrentScope,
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

function submitEvent(): SyntheticEvent {
  return { preventDefault: vi.fn() } as unknown as SyntheticEvent;
}

describe('useConnectEmail', () => {
  beforeEach(() => {
    mockCurrentScope.mockReturnValue('ru');
  });

  it('captures the referral on mount', () => {
    setAuthState();
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockCaptureReferral).toHaveBeenCalledTimes(1);
  });

  it('fires the initial page view analytics event for web when no rmnUser is resolved yet', () => {
    setAuthState({ rmnUser: null });
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockPhCapture).toHaveBeenCalledWith('initial_page_viewed', { platform: 'web' });
  });

  it('fires the initial page view analytics event for telegram when no rmnUser is resolved yet', () => {
    setAuthState({ rmnUser: null });
    setPlatform('telegram');

    renderHook(() => useConnectEmail());

    expect(mockPhCapture).toHaveBeenCalledWith('initial_page_viewed', { platform: 'telegram' });
  });

  it('does not fire the initial page view analytics event once a rmnUser is already resolved', () => {
    setAuthState({ rmnUser: createRemnaUser() });
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockPhCapture).not.toHaveBeenCalled();
  });

  it('counts the email step as viewed for a new telegram user', () => {
    setAuthState({ rmnUser: null });
    setPlatform('telegram');

    renderHook(() => useConnectEmail());

    expect(mockTrackEmailStepViewed).toHaveBeenCalledWith({ days: null });
  });

  it('does not count the email step as viewed for a telegram user who already has an account', () => {
    setAuthState({ rmnUser: createRemnaUser(), tgUser: createTgUser() });
    setPlatform('telegram');

    renderHook(() => useConnectEmail());

    expect(mockTrackEmailStepViewed).not.toHaveBeenCalled();
  });

  it('does not count the email step as viewed on the web, where the checkout counts it', () => {
    setAuthState({ rmnUser: null });
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockTrackEmailStepViewed).not.toHaveBeenCalled();
  });

  it('redirects to the subscription page when a web user is already resolved', () => {
    setAuthState({ rmnUser: createRemnaUser(), authUser: { id: 'auth-1' } });
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
  });

  it('redirects to the subscription page when a telegram user is already resolved', () => {
    setAuthState({ rmnUser: createRemnaUser(), tgUser: createTgUser() });
    setPlatform('telegram');

    renderHook(() => useConnectEmail());

    expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
  });

  it('redirects to the login page when rmnUser is resolved but web auth session is absent', () => {
    setAuthState({ rmnUser: createRemnaUser() });
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockNavigate).toHaveBeenCalledWith('/login');
  });

  it('hides the telegram back button on the telegram platform', () => {
    setAuthState();
    setPlatform('telegram');

    renderHook(() => useConnectEmail());

    expect(mockBackButtonHide).toHaveBeenCalledTimes(1);
  });

  it('does not touch the back button on the web platform', () => {
    setAuthState();
    setPlatform('web');

    renderHook(() => useConnectEmail());

    expect(mockBackButtonHide).not.toHaveBeenCalled();
  });

  it('starts with an empty email and no error', () => {
    setAuthState();
    setPlatform('web');

    const { result } = renderHook(() => useConnectEmail());

    expect(result.current.email).toBe('');
    expect(result.current.error).toBeNull();
    expect(result.current.hasError).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it('updates the email as the user types', () => {
    setAuthState();
    setPlatform('web');
    const { result } = renderHook(() => useConnectEmail());

    act(() => {
      result.current.handleEmailChange('alice@example.com');
    });

    expect(result.current.email).toBe('alice@example.com');
  });

  it('clears a previously set error as soon as the user edits the email again', async () => {
    setAuthState();
    setPlatform('web');
    const { result } = renderHook(() => useConnectEmail());

    // empty-email submit populates an error first
    await act(async () => {
      await result.current.handleSubmit(submitEvent());
    });
    expect(result.current.hasError).toBe(true);

    act(() => {
      result.current.handleEmailChange('a');
    });

    expect(result.current.hasError).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('rejects submission with an empty email without calling the api', async () => {
    setAuthState();
    setPlatform('web');
    const { result } = renderHook(() => useConnectEmail());

    await act(async () => {
      await result.current.handleSubmit(submitEvent());
    });

    expect(result.current.error).toBe('connectEmailPage.error_empty_email');
    expect(result.current.hasError).toBe(true);
    expect(mockConnectEmail).not.toHaveBeenCalled();
  });

  it('rejects submission with an invalid email without calling the api', async () => {
    setAuthState();
    setPlatform('web');
    const { result } = renderHook(() => useConnectEmail());

    act(() => {
      result.current.handleEmailChange('not-an-email');
    });
    await act(async () => {
      await result.current.handleSubmit(submitEvent());
    });

    expect(result.current.error).toBe('connectEmailPage.error_invalid_email');
    expect(result.current.hasError).toBe(true);
    expect(mockConnectEmail).not.toHaveBeenCalled();
  });

  describe('web auto-connect flow', () => {
    it('calls connectEmail with an empty string and navigates after a new web user authenticates', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail.mockResolvedValue(createRemnaUser({ shortUuid: 'new-short' }));
      mockGetAttribution.mockReturnValue(null);
      mockGetReferralUserId.mockReturnValue(null);

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).toHaveBeenCalledWith('', { inviterId: undefined });
      expect(mockSetRmnUser).toHaveBeenCalledWith(
        expect.objectContaining({ shortUuid: 'new-short' }),
      );
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('tracks user creation with attribution and clears referral and attribution after auto-connect', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockGetAttribution.mockReturnValue({ platform: 'web' });
      mockGetReferralUserId.mockReturnValue(1001);
      mockConnectEmail.mockResolvedValue(createRemnaUser({ shortUuid: 'new-short' }));

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).toHaveBeenCalledWith('', { inviterId: 1001 });
      expect(mockTrackUserCreated).toHaveBeenCalledWith(
        expect.objectContaining({ shortUuid: 'new-short' }),
        { platform: 'web' },
      );
      expect(mockClearReferral).toHaveBeenCalled();
      expect(mockClearAttribution).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('does not call connectEmail when the web user already has a remnawave account', async () => {
      setAuthState({ authUser: { id: 'auth-1' }, rmnUser: createRemnaUser() });
      setPlatform('web');

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).not.toHaveBeenCalled();
    });

    it('does not navigate when connectEmail returns null', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail.mockResolvedValue(null);
      mockGetReferralUserId.mockReturnValue(null);

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate when connectEmail rejects', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail.mockRejectedValue(new Error('network down'));
      mockGetReferralUserId.mockReturnValue(null);

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    // A failed connect used to leave the page "connecting" for good.
    it('reports the failure instead of connecting forever when connectEmail rejects', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail.mockRejectedValue(new Error('network down'));
      mockGetReferralUserId.mockReturnValue(null);

      const { result } = renderHook(() => useConnectEmail());

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
      expect(result.current.isConnecting).toBe(false);
    });

    it('reports the failure when connectEmail returns no account', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail.mockResolvedValue(null);
      mockGetReferralUserId.mockReturnValue(null);

      const { result } = renderHook(() => useConnectEmail());

      await waitFor(() => expect(result.current.connectFailed).toBe(true));
    });

    it('connects again on retry and goes on to the subscription page', async () => {
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockConnectEmail
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValue(createRemnaUser());
      mockGetAttribution.mockReturnValue(null);
      mockGetReferralUserId.mockReturnValue(null);
      const { result } = renderHook(() => useConnectEmail());
      await waitFor(() => expect(result.current.connectFailed).toBe(true));

      act(() => result.current.retryConnect());

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription'));
      expect(mockConnectEmail).toHaveBeenCalledTimes(2);
      expect(result.current.connectFailed).toBe(false);
    });
  });

  describe('global domain', () => {
    it('does not create a remnawave account when an authenticated global user has none', async () => {
      mockCurrentScope.mockReturnValue('global');
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');
      mockGetReferralUserId.mockReturnValue(null);

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockConnectEmail).not.toHaveBeenCalled();
    });

    it('sends an authenticated global user without an account to the subscription page', async () => {
      mockCurrentScope.mockReturnValue('global');
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');

      await act(async () => {
        renderHook(() => useConnectEmail());
      });

      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('reports no connection in progress for a global user, so the form is never shown as connecting', () => {
      mockCurrentScope.mockReturnValue('global');
      setAuthState({ authUser: { id: 'auth-1' } });
      setPlatform('web');

      const { result } = renderHook(() => useConnectEmail());

      expect(result.current.isConnecting).toBe(false);
    });
  });

  describe('telegram flow', () => {
    it('counts the email step as submitted once a valid email is sent', async () => {
      setAuthState({ tgUser: createTgUser() });
      setPlatform('telegram');
      mockConnectEmail.mockResolvedValue(createRemnaUser());
      mockGetAttribution.mockReturnValue(null);
      const { result } = renderHook(() => useConnectEmail());

      act(() => {
        result.current.handleEmailChange('tg@example.com');
      });
      await act(async () => {
        await result.current.handleSubmit(submitEvent());
      });

      expect(mockTrackEmailStepSubmitted).toHaveBeenCalledWith({ days: null });
    });

    it('does not count the email step as submitted while the email is invalid', async () => {
      setAuthState({ tgUser: createTgUser() });
      setPlatform('telegram');
      const { result } = renderHook(() => useConnectEmail());

      act(() => {
        result.current.handleEmailChange('not-an-email');
      });
      await act(async () => {
        await result.current.handleSubmit(submitEvent());
      });

      expect(mockTrackEmailStepSubmitted).not.toHaveBeenCalled();
    });

    it('calls connectEmail, sets the rmnUser, and navigates to the profile subscription page', async () => {
      setAuthState({ tgUser: createTgUser({ id: 777 }) });
      setPlatform('telegram');
      mockConnectEmail.mockResolvedValue(createRemnaUser({ id: 1003, telegramId: 777 }));
      mockGetAttribution.mockReturnValue(null);
      const { result } = renderHook(() => useConnectEmail());

      act(() => {
        result.current.handleEmailChange('tg@example.com');
      });
      await act(async () => {
        await result.current.handleSubmit(submitEvent());
      });

      expect(mockConnectEmail).toHaveBeenCalledWith('tg@example.com', { inviterId: undefined });
      expect(mockSetRmnUser).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1003, telegramId: 777 }),
      );
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('tracks user creation with attribution and clears referral for a first-time telegram user', async () => {
      setAuthState({ tgUser: createTgUser({ id: 888 }) });
      setPlatform('telegram');
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 888 }));
      mockGetAttribution.mockReturnValue({ platform: 'telegram' });
      mockGetReferralUserId.mockReturnValue(1001);
      const { result } = renderHook(() => useConnectEmail());

      act(() => {
        result.current.handleEmailChange('newtg@example.com');
      });
      await act(async () => {
        await result.current.handleSubmit(submitEvent());
      });

      expect(mockConnectEmail).toHaveBeenCalledWith('newtg@example.com', {
        inviterId: 1001,
      });
      expect(mockSetRmnUser).toHaveBeenCalledWith(expect.objectContaining({ telegramId: 888 }));
      expect(mockTrackUserCreated).toHaveBeenCalledWith(
        expect.objectContaining({ telegramId: 888 }),
        { platform: 'telegram' },
      );
      expect(mockClearReferral).toHaveBeenCalledTimes(1);
      expect(mockClearAttribution).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });
  });

  describe('telegram flow: email that already has an account', () => {
    const OWNER_EMAIL = 'owner@example.com';

    const conflict = (code: string) =>
      new ApiClientError({
        status: 409,
        message: 'Request failed: POST /users/connect/email (409)',
        path: '/users/connect/email',
        data: { code, message: 'conflict' },
      });

    const sessionFor = (accessToken: string) => ({
      data: { session: { access_token: accessToken }, user: { email: OWNER_EMAIL } },
      error: null,
    });

    const submitEmail = async (email: string) => {
      setAuthState({ tgUser: createTgUser({ id: 777 }) });
      setPlatform('telegram');
      mockGetAttribution.mockReturnValue(null);
      mockSignInWithOtp.mockResolvedValue({ data: {}, error: null });
      const hook = renderHook(() => useConnectEmail());
      act(() => {
        hook.result.current.handleEmailChange(email);
      });
      await act(async () => {
        await hook.result.current.handleSubmit(submitEvent());
      });
      return hook;
    };

    const askedForCode = async () => {
      mockConnectEmail.mockRejectedValueOnce(conflict(EMAIL_VERIFICATION_REQUIRED_CODE));
      return submitEmail(OWNER_EMAIL);
    };

    const enterCode = async (
      result: Awaited<ReturnType<typeof submitEmail>>['result'],
      code: string,
    ) => {
      await act(async () => {
        await result.current.handleOtpChange(code);
      });
    };

    it('links a new email straight away, without sending a code', async () => {
      mockConnectEmail.mockResolvedValue(createRemnaUser({ telegramId: 777 }));

      const { result } = await submitEmail('new@example.com');

      expect(mockSignInWithOtp).not.toHaveBeenCalled();
      expect(result.current.step).toBe('email');
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('sends a login code to the email when its account needs proof of ownership', async () => {
      const { result } = await askedForCode();

      expect(mockSignInWithOtp).toHaveBeenCalledWith({
        email: OWNER_EMAIL,
        options: { shouldCreateUser: true },
      });
      expect(result.current.step).toBe('code');
      expect(result.current.hasError).toBe(false);
      expect(mockSetRmnUser).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('links the account with the login token once the code is confirmed', async () => {
      const { result } = await askedForCode();
      mockVerifyOtp.mockResolvedValue(sessionFor('login-token'));
      mockConnectEmail.mockResolvedValue(createRemnaUser({ id: 42, telegramId: 777 }));

      await enterCode(result, '123456');

      expect(mockVerifyOtp).toHaveBeenCalledWith({
        email: OWNER_EMAIL,
        token: '123456',
        type: 'email',
      });
      expect(mockConnectEmail).toHaveBeenLastCalledWith(OWNER_EMAIL, {
        inviterId: undefined,
        loginToken: 'login-token',
      });
      expect(mockSetRmnUser).toHaveBeenCalledWith(expect.objectContaining({ id: 42 }));
      expect(mockNavigate).toHaveBeenCalledWith('/profile/subscription');
    });

    it('waits for every digit before checking the code', async () => {
      const { result } = await askedForCode();

      await enterCode(result, '12345');

      expect(result.current.otp).toBe('12345');
      expect(mockVerifyOtp).not.toHaveBeenCalled();
    });

    it('asks again when the code is wrong, without linking', async () => {
      const { result } = await askedForCode();
      mockVerifyOtp.mockResolvedValue({
        data: { session: null, user: null },
        error: new Error('Token has expired or is invalid'),
      });

      await enterCode(result, '000000');

      expect(result.current).toMatchObject({
        step: 'code',
        otp: '',
        error: 'confirm.error_invalid_code',
        hasError: true,
      });
      expect(mockConnectEmail).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('asks again when the code is accepted but no login token comes back', async () => {
      const { result } = await askedForCode();
      mockVerifyOtp.mockResolvedValue({ data: { session: null, user: null }, error: null });

      await enterCode(result, '123456');

      expect(result.current).toMatchObject({
        step: 'code',
        error: 'confirm.error_invalid_code',
        hasError: true,
      });
      expect(mockConnectEmail).toHaveBeenCalledTimes(1);
    });

    it('reports a failed link after a confirmed code', async () => {
      const { result } = await askedForCode();
      mockVerifyOtp.mockResolvedValue(sessionFor('login-token'));
      mockConnectEmail.mockRejectedValueOnce(new Error('network down'));

      await enterCode(result, '123456');

      expect(result.current).toMatchObject({
        step: 'code',
        otp: '',
        error: 'connectEmailPage.error_failed_to_create',
        hasError: true,
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('stays on the email step when the code cannot be sent', async () => {
      mockConnectEmail.mockRejectedValueOnce(conflict(EMAIL_VERIFICATION_REQUIRED_CODE));
      setAuthState({ tgUser: createTgUser({ id: 777 }) });
      setPlatform('telegram');
      mockSignInWithOtp.mockResolvedValue({ data: {}, error: new Error('rate limited') });
      const { result } = renderHook(() => useConnectEmail());
      act(() => {
        result.current.handleEmailChange(OWNER_EMAIL);
      });
      await act(async () => {
        await result.current.handleSubmit(submitEvent());
      });

      expect(result.current).toMatchObject({
        step: 'email',
        error: 'connectEmailPage.error_code_not_sent',
        hasError: true,
      });
    });

    it('explains when the email belongs to another Telegram account, without sending a code', async () => {
      mockConnectEmail.mockRejectedValueOnce(conflict(EMAIL_LINKED_TO_OTHER_TELEGRAM_CODE));

      const { result } = await submitEmail(OWNER_EMAIL);

      expect(result.current).toMatchObject({
        step: 'email',
        error: 'connectEmailPage.error_email_linked_to_other_telegram',
        hasError: true,
      });
      expect(mockSignInWithOtp).not.toHaveBeenCalled();
    });

    it('keeps the generic error for any other refusal', async () => {
      mockConnectEmail.mockRejectedValueOnce(
        new ApiClientError({ status: 409, message: 'conflict', data: null }),
      );

      const { result } = await submitEmail(OWNER_EMAIL);

      expect(result.current).toMatchObject({
        step: 'email',
        error: 'connectEmailPage.error_failed_to_create',
        hasError: true,
      });
      expect(mockSignInWithOtp).not.toHaveBeenCalled();
    });

    it('tells the user when a new code could not be sent', async () => {
      vi.useFakeTimers();
      try {
        const { result } = await askedForCode();
        for (const _ of Array.from({ length: 60 })) {
          act(() => {
            vi.advanceTimersByTime(1000);
          });
        }
        mockSignInWithOtp.mockResolvedValue({ data: {}, error: new Error('rate limited') });

        await act(async () => {
          await result.current.handleResend();
        });

        expect(result.current).toMatchObject({
          step: 'code',
          error: 'connectEmailPage.error_code_not_sent',
          hasError: true,
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('goes back to the email step to change the address', async () => {
      const { result } = await askedForCode();
      await enterCode(result, '12');

      act(() => {
        result.current.handleChangeEmail();
      });

      expect(result.current).toMatchObject({ step: 'email', otp: '', email: OWNER_EMAIL });
    });

    it('resends the code only after the countdown ends', async () => {
      vi.useFakeTimers();
      try {
        const { result } = await askedForCode();
        expect(result.current.resendTimer).toBe(60);

        await act(async () => {
          await result.current.handleResend();
        });
        expect(mockSignInWithOtp).toHaveBeenCalledTimes(1);

        for (const _ of Array.from({ length: 60 })) {
          act(() => {
            vi.advanceTimersByTime(1000);
          });
        }
        expect(result.current.resendTimer).toBe(0);
        act(() => {
          vi.advanceTimersByTime(1000);
        });
        expect(result.current.resendTimer).toBe(0);

        await act(async () => {
          await result.current.handleResend();
        });
        expect(mockSignInWithOtp).toHaveBeenCalledTimes(2);
        expect(mockSignInWithOtp).toHaveBeenLastCalledWith({
          email: OWNER_EMAIL,
          options: { shouldCreateUser: true },
        });
        expect(result.current.resendTimer).toBe(60);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
