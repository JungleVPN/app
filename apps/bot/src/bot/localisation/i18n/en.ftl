dear-friend=Dear Friend
provider-description-text = Happy to see you in the JUNGLE 🌴
open-app-button-label = Open app 📲
connect-button-label = Connect 📶
copy-promo-button-label = 📋 Copy promo code
web-button-label = Web Pay 🌍
menu-app-button-label = Profile 🌴
connect-instruction-text = Tap the button below to open the app and connect 📶
extend-button-label = Extend ➕
pay-instruction-text = Tap the button below to open the app and pay 💳
donate-button-label = Donate 💶
available-countries-button-label = Countries 🌍
not-workinig-button-label = VPN is not working 🚨
support-button-label = Support
home-button-label = Home 🏠
profile-button-label = Profile 👤
invoice-button-label = Invoice 📄
subscription-button-label = Autopayment 🔄
download-button-label = Install 🔽
back-button-label = ⤴ Back
payment-method-eur = 💶 Pay in €
payment-method-rub = 💳 Pay in ₽
payment-period-button-label-1 =  1  month
payment-period-button-label-2 =  3  months ({ $discount })
payment-period-button-label-3 =  6  months ({ $discount })
pay-button-label = Pay 💳
add-link-button-label = Add link 🔗
add-v2raytun-profile-button-label = Add to v2raytun 🔗
add-happ-profile-button-label = Add to Happ 🔗
new-link-button-label = New link 🔄
referra-button-label = Invite & earn 🤝
invite-button-label = Invite 🖖
invite-inline-title = Try Jungle VPN 🌴
invite-inline-description = Fast, secure VPN. Join through my invite and we both get +{ $referralBonusInDays } days.
chanel-button-label = Telegram channel 🌟
chanel-instruction-text = My Telegram channel where I post useful information and news regarding the service 🌟
broadcast-sent-success = ✅ Message sent to all users!
error-menu-outdated = Something changed, try /start again
error-generic-restart = ❗ Something went wrong. Try /start again
payment-not-found = ❗ Payment not found. Try /start again
payment-pending = ❗ Payment is still pending.
period-1 = 1 month
period-3 = 3 months
period-6 = 6 months

days-left-label = { $daysLeft ->
    [one] { $daysLeft } day
    *[other] { $daysLeft } days
  }


main-text =
    🌴 Great to see you, <b>{ $username }</b>!

    Here is some info about your subscription:

    <blockquote>
    { $isExpired ->
    [true]🆘🆘🆘 <b>Your subscription has expired 🥲</b>
    *[false]📅End date: <b>{ $expireAt } (MSK)</b>
    }
    </blockquote>


setup-prompt-text =
    🌴 Welcome to <b>Jungle</b>, <b>{ $username }</b>!

    ✨ <b>3 days free</b> to try it out
    ⚡️ Unlimited traffic
    📱 Unlimited devices


donate-text =
    Thank you for wanting to support the project 💙

    If you have ideas, thoughts, or any feedback — feel free to reach out, I’ll be happy to hear from you 🙂


devices-text =
    📱 <b>Choose the platform where you want to set up the VPN:</b>

    Next you’ll get instructions on how to install and configure it 🙂


revoked-sub-text =
    Your subscription has been revoked ✅

    Now, please try to connect again. Just press the button below and follow the instructions.

    Your Jungle 🌴

payment-periods-text =
    <b>How long do you want to subscribe to the VPN?</b>

    <blockquote>If your subscription is active, the paid period will be added to the current one</blockquote>


payment-methods-text =
    Currently only 🇷🇺Russian payment methods are supported

payment-text =
    <b>As soon as you pay, come back to get the connection link</b>

    <blockquote>You’re paying <b>{ $amount }{ $currency }</b> for <b>{ $period }</b></blockquote>

    By paying you accept terms and conditions - { $link }

payment-success-text =
    ✅ Payment successful! Thank you for your support!

    Your subscription has been extended 🙂

    <blockquote>
    📅Valid until: <b>{ $expireAt } (MSK)</b>
    </blockquote>

    You can manage payments in your profile. Just click the button below!

extra-device-success-text =
    One additional device slot has been added to your account 🙂

    You can connect a new device by importing your subscription link.


subscription-text =
    📖 Setting up VPN on { $deviceLabel }:

    1️⃣ Install the «{ $clientAppLabel }» app.
    <i>Tap the «Download» button</i>

    2️⃣ Tap «Add profile».
    <i>Choose the desired location and tap the connect button</i>

    <b>Already have the app? Use your link:</b>

    <b><i>{ $subUrl }</i></b>


user-not-connected-24 =
    Haven't connected yet?

    Setup takes about a minute. If something is stuck, tap <b>Support</b> and I'll help 🙂


user-not-connected-48 =
    Still not connected 👀

    Tell me what's going wrong via <b>Support</b> and I'll sort it out 🙂


welcome-promo-line =
    { $kind ->
        [percentage] Get { $value }% off your first payment
       *[bonus_months] Get +{ $value } days on your first payment
    }:
    <blockquote>

    Promo code: 🎁🎁🎁 <code>{ $code }</code>
    </blockquote>


expires-in-48-hours-subscription-text =
    Your subscription expires in <b>2 days</b> 🌴

    End date is
    <blockquote>{ $formattedDate }</blockquote>

    Renew now to stay connected without interruption


expires-in-24-hours-subscription-text =
    Your subscription expires in <b>1 day</b> 🥲

    End date is
    <blockquote>{ $formattedDate }</blockquote>

    Last chance — renew today to avoid losing access

    Jungle 🌴


expired-subscription-text =
    Your subscription has expired, but you don't have any active payment methods to activate it 🥲

    Access has been paused since
    <blockquote>{ $formattedDate }</blockquote>

    Tap <b>Pay</b> to get it back

    With love, Jungle 🌴

expired-24-hours-ago-subscription-text =
    Your subscription expired 24 hours ago 🥲

    Access has been paused since
    <blockquote>{ $formattedDate }</blockquote>

    Tap <b>Pay</b> to renew. If you had any issues with renewing, contact support, I'll help you 🙂

    Your Jungle 🌴

expired-48-hours-ago-subscription-text =
    Your subscription expired 48 hours ago 🥲

    Access has been paused since
    <blockquote>{ $formattedDate }</blockquote>

    If you'd like to come back, tap <b>Pay</b> to renew.

    Your Jungle 🌴

trial-ends-48h-text =
    ⏳ <b>Two days of free access left</b>

    The VPN works until
    <blockquote>{ $formattedDate }</blockquote>

    Pay now and nothing switches off — Instagram, YouTube and ChatGPT keep working. Tap <b>Pay</b> 🌴


trial-ends-24h-text =
    ⏳ <b>Your free access ends tomorrow</b>

    The VPN works until
    <blockquote>{ $formattedDate }</blockquote>

    Tap <b>Pay</b> to keep Instagram, YouTube and ChatGPT working. It takes a minute 🌴


access-paused-text =
    ⏸ <b>Your free access has ended — the VPN is paused</b>

    Your trial ended
    <blockquote>{ $formattedDate }</blockquote>

    Get it back in one tap: tap <b>Pay</b>. The app and your settings are still in place 🌴


winback-1d-text =
    A whole day without the VPN 👀

    Access has been paused since
    <blockquote>{ $formattedDate }</blockquote>

    Your settings are saved — everything works again as soon as you pay. Tap <b>Pay</b> 🌴


winback-3d-text =
    Jungle has been paused for 3 days 🥲

    Your trial ended
    <blockquote>{ $formattedDate }</blockquote>

    Coming back takes a minute — tap <b>Pay</b> 🌴


winback-7d-text =
    <b>Last reminder</b> 🌴

    Jungle has been paused since
    <blockquote>{ $formattedDate }</blockquote>

    I won't write about this again. If you'd like to come back, tap <b>Pay</b> — your settings are still in place.


trial-ends-48h-email-subject = Two days of free JungleVPN access left
trial-ends-24h-email-subject = Your free JungleVPN access ends tomorrow
access-paused-email-subject = Your free access has ended — JungleVPN is paused
winback-1d-email-subject = A day without JungleVPN — your settings are still saved
winback-3d-email-subject = JungleVPN has been paused for 3 days
winback-7d-email-subject = Last reminder about your JungleVPN access

promo-ends-line = ⏳ The promo code works until <b>{ $endsAt }</b>


torrent-warning-text =
    Warning!

    Downloading torrents is currently prohibited.

    <blockquote>Repeated violation of this rule will block your connection for 5 minutes. (Every time)</blockquote>

    Please use the VPN only for legal purposes and follow the service rules.

    Thank you for understanding!


invoice-payment-success-text =
    Your payment has been successful! 🙂

    Thank you for staying in the <code>Jungle</code>

    You can easily manage your subscription by clicking the button below

    📅 <b>New subscription end date:</b> 🌟
    <blockquote>{ $expireAt }</blockquote>


payment-failed-text =
    ❗ <b>Payment failed</b>

    We couldn't process the payment for your subscription.
    Please check your payment method or try again later.

    You can manage your subscription via the Profile menu.


no-active-method-text =
    ❗Your subscription will expire in 24 hours, but you don't have any active payment methods.

    It works until
    <blockquote>{ $formattedDate }</blockquote>

    Please pay manually by tapping <b>Pay</b>.

payment-failed-insufficient-funds-text =
    ❗ <b>Payment failed — insufficient funds</b>

    There weren't enough funds on your card to complete the payment.
    Please top up your card or use a different payment method, then try again.

    You can manage your subscription via the Profile menu.


payment-failed-card-expired-text =
    ❗ <b>Payment failed — card expired</b>

    The bank card you used has expired.
    Please pay with another card or update your card details.

    You can manage your subscription via the Profile menu.


payment-failed-invalid-card-text =
    ❗ <b>Payment failed — incorrect card details</b>

    The card number or CVV code didn't match.
    Please try again and double-check the card details you enter.

    You can manage your subscription via the Profile menu.


payment-failed-3ds-text =
    ❗ <b>Payment failed — 3-D Secure check didn't pass</b>

    The 3-D Secure authentication wasn't completed.
    Please retry the payment, contact your bank for details, or use another payment method.

    You can manage your subscription via the Profile menu.


payment-failed-fraud-text =
    ❗ <b>Payment failed — blocked for safety</b>

    The payment was blocked because it was flagged as suspicious.
    Please use a different payment method when trying again.

    You can manage your subscription via the Profile menu.


payment-failed-issuer-text =
    ❗ <b>Payment failed — declined by the bank</b>

    Your bank declined the transaction.
    Please contact your bank for details or try a different payment method.

    You can manage your subscription via the Profile menu.


payment-failed-limit-text =
    ❗ <b>Payment failed — limit reached</b>

    The payment limit for this method has been reached.
    Please try again later or use a different payment method.

    You can manage your subscription via the Profile menu.


payment-failed-country-text =
    ❗ <b>Payment failed — method not supported</b>

    Payments with this card or mobile carrier aren't supported right now.
    Please try a different payment method.

    You can manage your subscription via the Profile menu.


payment-failed-identification-text =
    ❗ <b>Payment failed — identification required</b>

    Your YooMoney wallet needs identification to complete this payment.
    Please finish identification or choose another payment method.

    You can manage your subscription via the Profile menu.


payment-failed-expired-text =
    ❗ <b>Payment failed — session expired</b>

    The payment session expired before it could be completed.
    Please start the payment again.

    You can manage your subscription via the Profile menu.


payment-failed-timeout-text =
    ❗ <b>Payment failed — temporary error</b>

    A temporary issue on the payment provider's side prevented the payment from going through.
    Please try again in a few minutes.

    You can manage your subscription via the Profile menu.


payment-failed-permission-revoked-text =
    ❗ <b>Autopayment unavailable</b>

    Autopayment permission was revoked, so we couldn't charge your card automatically.
    To renew your subscription, please start a new payment manually.

    You can manage your subscription via the Profile menu.


payment-failed-general-decline-text =
    ❗ <b>Payment failed</b>

    Your bank declined the payment without giving a specific reason.
    Please check your bank for details or try a different payment method.


profile-text = { $activeMethod }

profile-active-method-text =
    💳 Active payment method: <b>{ $label }</b>

    To add a different payment method delete this one.

profile-no-active-method-text =
    You don't have an active payment method saved yet.

    It is added automatically on the first successful payment!

profile-delete-method-button-label = 🗑 Delete saved method

profile-delete-method-success = Saved payment method deleted

profile-delete-method-error = Couldn't delete the payment method, please try again


no-active-subscription-text =
    You don't have any active autopayment set up.

    Currently, autopayments are supported only for non-Russian payment methods.

    Purchase a subscription via international payment method to enable autopayments.


support-text =
    So I guess it doesn't work 😭

    1️⃣ First of all, just try to update the subscription in the app, by pressing refresh 🔄icon near to service name <b><code>🌴JungleVPN</code></b>

    2️⃣ If that didn't help, delete old subscription and generate a new one (button below). Then import it as before

    3️⃣ In case non of above helped, contact the support team. It might be a temporary issue 🥲


invitation-text =
    🌴 <b>{ $username }</b> invited you to <b>Jungle</b>

    ⚡️ Fast, secure VPN with unlimited traffic

    🎁 Pay for your first subscription and you both get <b>+{ $referralBonusInDays } days</b>


user-rewarded-text =
    🎉 <b>Your friend just subscribed</b>

    <b>+{ $referralBonusInDays } days</b> have been added to your subscription.

    <blockquote>Active until <b>{ $formattedDate }</b></blockquote>


referred-user-rewarded-text =
    🎁 <b>Welcome bonus applied</b>

    <b>+{ $referralBonusInDays } days</b> added to your first subscription.

    <blockquote>Active until <b>{ $formattedDate }</b></blockquote>


referral-page-text =
    🤝 <b>Invite friends, earn free days</b>

    When a friend pays for their first subscription, you <b>both</b> get <b>+{ $referralBonusInDays } days</b>.

    Tap <b>Invite</b> and share your link.


referral-new-user-text =
    🎁 <b>You joined through a friend's invite</b>

    Pay for your first subscription and you both get <b>+{ $referralBonusInDays } days</b>.


referral-existing-user-text =
    🌴 <b>You're already with us</b>

    This invite can't be applied to an existing account. Share your own link from the <b>Referral</b> menu to earn free days.


referral-another-inviter-text =
    🌴 <b>Invite already linked</b>

    You were invited by someone else, so this link can't be applied. Share your own link from the <b>Referral</b> menu to earn free days.


referral-completed-text =
    🌴 <b>Bonuses already applied</b>

    Everything for this invite has been credited. Invite more friends from the <b>Referral</b> menu.


referral-own-user-link-text =
    🌴 <b>That's your own link</b>

    Share it with a friend to earn free days. Tap /start to return.


referral-not-active-text =
    🔒 <b>Referrals are for active subscribers</b>

    Subscribe or renew to start earning bonus days.


welcome-promo-text =


    <b>{ $kind ->
        [percentage] { $value }% off your first payment
       *[bonus_months] +{ $value } days on your first payment
    }</b>
    <blockquote>Promo code: 🎁🎁🎁<code>{ $code }</code></blockquote>

    <i>Tap the code to copy it, then paste it at checkout</i>

    { $hasEnd ->
        [true] Valid until { $endsAt }
       *[false] { "" }
    }
