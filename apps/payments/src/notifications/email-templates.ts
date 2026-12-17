export type EmailLocale = 'en' | 'ru' | 'ar' | 'tr' | 'id' | 'hi' | 'pt' | 'es';
export type ExpiryEmailLocale = EmailLocale;

const RTL_LOCALES: ReadonlySet<EmailLocale> = new Set(['ar']);

export function isSupportedEmailLocale(locale: string): locale is EmailLocale {
  return (
    locale === 'en' ||
    locale === 'ru' ||
    locale === 'ar' ||
    locale === 'tr' ||
    locale === 'id' ||
    locale === 'hi' ||
    locale === 'pt' ||
    locale === 'es'
  );
}

/** Reduces a stored `lang` such as Telegram's `pt-br` to the email language it names. */
export function toEmailLocale(lang: string): EmailLocale | undefined {
  const base = lang.split(/[-_]/)[0].toLowerCase();
  return isSupportedEmailLocale(base) ? base : undefined;
}

// ── Shared shell ──────────────────────────────────────────────────────────────

interface EmailShellParams {
  locale: EmailLocale;
  kicker: string;
  headline: string;
  bodyCopy: string;
  detailLabel: string;
  detailValue: string;
  ctaLabel: string;
  ctaUrl: string;
  supportPrompt: string;
  supportLinkLabel: string;
  supportUrl: string;
  signOff: string;
  footerNotice: string;
}

function renderEmailShell(params: EmailShellParams): string {
  const dir = RTL_LOCALES.has(params.locale) ? 'rtl' : 'ltr';
  return `<!DOCTYPE html>
<html lang="${params.locale}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:32px 16px">

<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;" dir="${dir}">

<tr>
<td style="padding:0 8px 16px;">
<span style="font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:18px;color:#201e1d;letter-spacing:0.01em;">JUNGLE&nbsp;🌴</span>
</td>
</tr>

<tr>
<td style="padding:28px 8px 4px;">
<span style="display:block;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ae1800;font-family:'Archivo',Arial,sans-serif;">${params.kicker}</span>
</td>
</tr>
<tr>
<td style="padding:8px 8px 24px;">
<span style="display:block;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:34px;line-height:1.1;color:#201e1d;letter-spacing:-0.01em;">${params.headline}</span>
</td>
</tr>

<tr>
<td style="padding:24px 8px 8px;">
<span style="display:block;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#605d5d;font-family:'Archivo',Arial,sans-serif;">${params.detailLabel}</span>
</td>
</tr>
<tr>
<td style="padding:6px 8px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="padding:16px;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:20px;color:#201e1d;">${params.detailValue}</td></tr>
</table>
</td>
</tr>

<tr>
<td style="padding:0 8px 24px;font-size:15px;line-height:1.6;color:#201e1d;">
${params.bodyCopy}
</td>
</tr>

<tr>
<td style="padding:0 8px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
<tr>
<td bgcolor="linear-gradient(to right, #8b5cf6, #fbbf24);" style="border-radius:32px;background: linear-gradient(to right, #8b5cf6, #fbbf24);">
<a href="${params.ctaUrl}" target="_blank" rel="noopener" style="display:block;padding:16px 20px;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:14px;letter-spacing:0.02em;text-transform:uppercase;color:#f3f2f2;text-decoration:none;text-align:left;">${params.ctaLabel}</a>
</td>
</tr>
</table>
</td>
</tr>

<tr><td style="padding:0 8px;"><div style="height:2px;line-height:2px;font-size:0;background:#a6a5a5;">&nbsp;</div></td></tr>

<tr>
<td style="padding:24px 8px 4px;font-size:14px;color:#201e1d;">
${params.supportPrompt} <a href="${params.supportUrl}" style="color:#ae1800;text-decoration:underline;">${params.supportLinkLabel}</a>
</td>
</tr>
<tr>
<td style="padding:16px 8px 24px;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:15px;color:#201e1d;">${params.signOff}</td>
</tr>

<tr>
<td style="padding:20px 8px 0;font-size:11px;line-height:1.7;color:#605d5d;">
${params.footerNotice}<br>
</td>
</tr>

</table>

</td></tr>
</table>
</body>
</html>`;
}

const SIGN_OFF: Record<EmailLocale, string> = {
  en: '— JungleVPN 🌴',
  ru: '— JungleVPN 🌴',
  ar: '— JungleVPN 🌴',
  tr: '— JungleVPN 🌴',
  id: '— JungleVPN 🌴',
  hi: '— JungleVPN 🌴',
  pt: '— JungleVPN 🌴',
  es: '— JungleVPN 🌴',
};

const SUPPORT_COPY: Record<EmailLocale, { prompt: string; linkLabel: string }> = {
  en: { prompt: 'Questions about your account?', linkLabel: 'Contact support' },
  ru: { prompt: 'Вопросы по аккаунту?', linkLabel: 'Написать в поддержку' },
  ar: { prompt: 'أسئلة بخصوص حسابك؟', linkLabel: 'تواصل مع الدعم' },
  tr: { prompt: 'Hesabınla ilgili sorun mu var?', linkLabel: 'Destek ile iletişime geç' },
  id: { prompt: 'Ada pertanyaan tentang akun Anda?', linkLabel: 'Hubungi dukungan' },
  hi: { prompt: 'अपने खाते से जुड़ा कोई सवाल है?', linkLabel: 'सहायता टीम से संपर्क करें' },
  pt: { prompt: 'Dúvidas sobre sua conta?', linkLabel: 'Fale com o suporte' },
  es: { prompt: '¿Preguntas sobre tu cuenta?', linkLabel: 'Contactar con soporte' },
};

const FOOTER_NOTICE: Record<EmailLocale, string> = {
  en: "You're receiving this because you have a Jungle VPN account.",
  ru: 'Ты получил это письмо, потому что у тебя есть аккаунт Jungle VPN.',
  ar: 'تصلك هذه الرسالة لأن لديك حسابًا في Jungle VPN.',
  tr: 'Bu e-postayı bir Jungle VPN hesabın olduğu için alıyorsun.',
  id: 'Anda menerima email ini karena memiliki akun Jungle VPN.',
  hi: 'आपको यह ईमेल इसलिए मिला है क्योंकि आपका Jungle VPN खाता है।',
  pt: 'Você está recebendo este e-mail porque tem uma conta Jungle VPN.',
  es: 'Recibes este correo porque tienes una cuenta de Jungle VPN.',
};

// ── Expiry reminder ──────────────────────────────────────────────────────────

export interface ExpiryEmailParams {
  locale: EmailLocale;
  days: number;
  expireDate: string;
  paymentUrl: string;
  supportUrl: string;
}

interface ExpiryEmailCopy {
  subject: (days: number) => string;
  kicker: string;
  headline: (days: number) => string;
  planEndsLabel: string;
  bodyCopy: string;
  ctaLabel: string;
}

const EXPIRY_COPY: Record<EmailLocale, ExpiryEmailCopy> = {
  en: {
    subject: (days) => `Your subscription expires in ${days} day${days === 1 ? '' : 's'}`,
    kicker: 'Thanks for staying with us',
    headline: (days) => `Ends in ${days} day${days === 1 ? '' : 's'}`,
    planEndsLabel: 'Access until',
    bodyCopy:
      "Renew in one tap before this date and everything keeps working, with nothing to reinstall. Turn on auto-renew when you pay and you won't have to think about it again.",
    ctaLabel: 'Renew in one tap',
  },
  ru: {
    subject: (days) => `Твоя подписка закончится через ${days} ${days === 1 ? 'день' : 'дня'}`,
    kicker: 'Спасибо, что ты с нами',
    headline: (days) => `Закончится через ${days} ${days === 1 ? 'день' : 'дня'}`,
    planEndsLabel: 'Доступ до',
    bodyCopy:
      'Продли подписку одним нажатием до этой даты — всё продолжит работать, ничего переустанавливать не нужно. А с автопродлением думать об этом больше не придётся.',
    ctaLabel: 'Продлить',
  },
  ar: {
    subject: (days) => `تنتهي صلاحية اشتراكك خلال ${days} ${days === 1 ? 'يوم' : 'أيام'}`,
    kicker: 'حالة الاشتراك',
    headline: (days) => `ينتهي خلال ${days} ${days === 1 ? 'يوم' : 'أيام'}`,
    planEndsLabel: 'ينتهي الاشتراك في',
    bodyCopy: 'جدد اشتراكك قبل هذا التاريخ لتبقى متصلًا دون انقطاع.',
    ctaLabel: 'تجديد الاشتراك',
  },
  tr: {
    subject: (days) => `Aboneliğin ${days} gün içinde sona eriyor`,
    kicker: 'Abonelik durumu',
    headline: (days) => `${days} gün içinde sona eriyor`,
    planEndsLabel: 'Bitiş tarihi',
    bodyCopy: 'Kesintisiz bağlı kalmak için bu tarihten önce aboneliğini yenile.',
    ctaLabel: 'Aboneliği yenile',
  },
  id: {
    subject: (days) => `Langganan Anda akan berakhir dalam ${days} hari`,
    kicker: 'Status langganan',
    headline: (days) => `Berakhir dalam ${days} hari`,
    planEndsLabel: 'Paket berakhir',
    bodyCopy: 'Perpanjang sebelum tanggal ini agar koneksi Anda tidak terputus.',
    ctaLabel: 'Perpanjang langganan',
  },
  hi: {
    subject: (days) => `आपकी सदस्यता ${days} दिन में समाप्त हो जाएगी`,
    kicker: 'सदस्यता की स्थिति',
    headline: (days) => `${days} दिन में समाप्त होगी`,
    planEndsLabel: 'प्लान समाप्त होने की तारीख',
    bodyCopy: 'बिना रुकावट जुड़े रहने के लिए इस तारीख से पहले अपनी सदस्यता नवीनीकृत करें।',
    ctaLabel: 'सदस्यता नवीनीकृत करें',
  },
  pt: {
    subject: (days) => `Sua assinatura expira em ${days} dia${days === 1 ? '' : 's'}`,
    kicker: 'Status da assinatura',
    headline: (days) => `Expira em ${days} dia${days === 1 ? '' : 's'}`,
    planEndsLabel: 'O plano termina em',
    bodyCopy: 'Renove antes desta data para continuar conectado sem interrupções.',
    ctaLabel: 'Renovar assinatura',
  },
  es: {
    subject: (days) => `Tu suscripción vence en ${days} día${days === 1 ? '' : 's'}`,
    kicker: 'Estado de la suscripción',
    headline: (days) => `Vence en ${days} día${days === 1 ? '' : 's'}`,
    planEndsLabel: 'El plan termina el',
    bodyCopy: 'Renueva antes de esta fecha para seguir conectado sin interrupciones.',
    ctaLabel: 'Renovar suscripción',
  },
};

export function buildExpirySubject(locale: EmailLocale, days: number): string {
  return EXPIRY_COPY[locale].subject(days);
}

export function buildExpiryEmailHtml(params: ExpiryEmailParams): string {
  const copy = EXPIRY_COPY[params.locale];

  return renderEmailShell({
    locale: params.locale,
    kicker: copy.kicker,
    headline: copy.headline(params.days),
    detailLabel: copy.planEndsLabel,
    detailValue: params.expireDate,
    bodyCopy: copy.bodyCopy,
    ctaLabel: copy.ctaLabel,
    ctaUrl: params.paymentUrl,
    supportPrompt: SUPPORT_COPY[params.locale].prompt,
    supportLinkLabel: SUPPORT_COPY[params.locale].linkLabel,
    supportUrl: params.supportUrl,
    signOff: SIGN_OFF[params.locale],
    footerNotice: FOOTER_NOTICE[params.locale],
  });
}

// ── Payment issue (autopayment failure) ─────────────────────────────────────

export type PaymentIssueReason = 'no_active_method' | 'insufficient_funds';

export interface PaymentIssueEmailParams {
  locale: EmailLocale;
  reason: PaymentIssueReason;
  expireDate: string;
  paymentUrl: string;
  supportUrl: string;
}

interface PaymentIssueCopy {
  subject: string;
  kicker: string;
  headline: string;
  detailLabel: string;
  bodyCopy: string;
  ctaLabel: string;
}

const PAYMENT_ISSUE_COPY: Record<EmailLocale, Record<PaymentIssueReason, PaymentIssueCopy>> = {
  en: {
    no_active_method: {
      subject: 'Your subscription ends tomorrow — renew in one tap',
      kicker: 'Renewal',
      headline: 'Ends tomorrow',
      detailLabel: 'Access ends',
      bodyCopy:
        "There's no saved payment method, so your subscription won't renew by itself. Renew in one tap before the date below, with nothing to reinstall. Turn on auto-renew when you pay and it renews on its own from then on.",
      ctaLabel: 'Renew subscription',
    },
    insufficient_funds: {
      subject: "We couldn't renew your subscription — insufficient funds",
      kicker: 'Payment failed',
      headline: 'Renewal payment failed',
      detailLabel: 'Access ends',
      bodyCopy:
        "We tried to charge your saved payment method but there weren't enough funds. Update your balance or payment method before the date below to avoid losing access.",
      ctaLabel: 'Update payment method',
    },
  },
  ru: {
    no_active_method: {
      subject: 'Подписка закончится завтра — продли одним нажатием',
      kicker: 'Продление',
      headline: 'Закончится завтра',
      detailLabel: 'Доступ закончится',
      bodyCopy:
        'Сохранённого способа оплаты нет, поэтому подписка не продлится сама. Продли её одним нажатием до указанной даты — ничего переустанавливать не нужно. Включи автопродление при оплате, и дальше всё будет продлеваться само.',
      ctaLabel: 'Продлить подписку',
    },
    insufficient_funds: {
      subject: 'Не удалось продлить подписку — недостаточно средств',
      kicker: 'Ошибка оплаты',
      headline: 'Платёж за продление не прошёл',
      detailLabel: 'Доступ закончится',
      bodyCopy:
        'Мы попытались списать средства с сохранённого способа оплаты, но их не хватило. Пополни баланс или обнови способ оплаты до указанной даты, чтобы не потерять доступ.',
      ctaLabel: 'Обновить способ оплаты',
    },
  },
  ar: {
    no_active_method: {
      subject: 'تعذر تجديد اشتراكك — لا توجد وسيلة دفع نشطة',
      kicker: 'فشل الدفع',
      headline: 'لا توجد وسيلة دفع محفوظة',
      detailLabel: 'ينتهي الوصول في',
      bodyCopy:
        'لا توجد لديك وسيلة دفع محفوظة، لذا لم نتمكن من تجديد اشتراكك تلقائيًا. جدد اشتراكك لتجنب فقدان الوصول.',
      ctaLabel: 'تجديد الاشتراك',
    },
    insufficient_funds: {
      subject: 'تعذر تجديد اشتراكك — رصيد غير كافٍ',
      kicker: 'فشل الدفع',
      headline: 'فشلت عملية الدفع للتجديد',
      detailLabel: 'ينتهي الوصول في',
      bodyCopy:
        'حاولنا الخصم من وسيلة الدفع المحفوظة لكن الرصيد لم يكن كافيًا. حدّث رصيدك أو وسيلة الدفع قبل التاريخ أدناه لتجنب فقدان الوصول.',
      ctaLabel: 'تحديث وسيلة الدفع',
    },
  },
  tr: {
    no_active_method: {
      subject: 'Aboneliğin yenilenemedi — aktif bir ödeme yöntemin yok',
      kicker: 'Ödeme başarısız',
      headline: 'Kayıtlı ödeme yöntemi yok',
      detailLabel: 'Erişim sona eriyor',
      bodyCopy:
        'Kayıtlı bir ödeme yöntemin olmadığı için aboneliğini otomatik olarak yenileyemedik. Erişimini kaybetmemek için aboneliğini yenile.',
      ctaLabel: 'Aboneliği yenile',
    },
    insufficient_funds: {
      subject: 'Aboneliğin yenilenemedi — yetersiz bakiye',
      kicker: 'Ödeme başarısız',
      headline: 'Yenileme ödemesi başarısız oldu',
      detailLabel: 'Erişim sona eriyor',
      bodyCopy:
        'Kayıtlı ödeme yöntemini tahsil etmeye çalıştık ama yeterli bakiye yoktu. Erişimini kaybetmemek için aşağıdaki tarihten önce bakiyeni veya ödeme yöntemini güncelle.',
      ctaLabel: 'Ödeme yöntemini güncelle',
    },
  },
  id: {
    no_active_method: {
      subject: 'Langganan tidak dapat diperpanjang — tidak ada metode pembayaran aktif',
      kicker: 'Pembayaran gagal',
      headline: 'Tidak ada metode pembayaran aktif',
      detailLabel: 'Akses berakhir',
      bodyCopy:
        'Anda tidak memiliki metode pembayaran tersimpan, sehingga kami tidak dapat memperpanjang langganan secara otomatis. Perpanjang langganan agar akses Anda tidak terputus.',
      ctaLabel: 'Perpanjang langganan',
    },
    insufficient_funds: {
      subject: 'Langganan tidak dapat diperpanjang — saldo tidak mencukupi',
      kicker: 'Pembayaran gagal',
      headline: 'Pembayaran perpanjangan gagal',
      detailLabel: 'Akses berakhir',
      bodyCopy:
        'Kami mencoba menagih metode pembayaran tersimpan, tetapi saldonya tidak mencukupi. Tambah saldo atau perbarui metode pembayaran sebelum tanggal di bawah agar akses Anda tidak terputus.',
      ctaLabel: 'Perbarui metode pembayaran',
    },
  },
  hi: {
    no_active_method: {
      subject: 'सदस्यता नवीनीकृत नहीं हो सकी — कोई सक्रिय भुगतान विधि नहीं है',
      kicker: 'भुगतान विफल',
      headline: 'कोई सक्रिय भुगतान विधि नहीं है',
      detailLabel: 'एक्सेस समाप्त होने की तारीख',
      bodyCopy:
        'आपके खाते में कोई भुगतान विधि सेव नहीं है, इसलिए सदस्यता अपने-आप नवीनीकृत नहीं हो सकी। बिना रुकावट एक्सेस जारी रखने के लिए अपनी सदस्यता नवीनीकृत करें।',
      ctaLabel: 'सदस्यता नवीनीकृत करें',
    },
    insufficient_funds: {
      subject: 'सदस्यता नवीनीकृत नहीं हो सकी — पर्याप्त बैलेंस नहीं है',
      kicker: 'भुगतान विफल',
      headline: 'नवीनीकरण का भुगतान विफल रहा',
      detailLabel: 'एक्सेस समाप्त होने की तारीख',
      bodyCopy:
        'हमने आपकी सेव की गई भुगतान विधि से शुल्क लेने की कोशिश की, लेकिन पर्याप्त बैलेंस नहीं था। बिना रुकावट एक्सेस जारी रखने के लिए नीचे दी गई तारीख से पहले बैलेंस जोड़ें या भुगतान विधि अपडेट करें।',
      ctaLabel: 'भुगतान विधि अपडेट करें',
    },
  },
  pt: {
    no_active_method: {
      subject: 'Não foi possível renovar sua assinatura — nenhum método de pagamento ativo',
      kicker: 'Falha no pagamento',
      headline: 'Nenhum método de pagamento ativo',
      detailLabel: 'O acesso termina em',
      bodyCopy:
        'Você não tem um método de pagamento salvo, por isso não conseguimos renovar sua assinatura automaticamente. Renove sua assinatura para não perder o acesso.',
      ctaLabel: 'Renovar assinatura',
    },
    insufficient_funds: {
      subject: 'Não foi possível renovar sua assinatura — saldo insuficiente',
      kicker: 'Falha no pagamento',
      headline: 'O pagamento da renovação falhou',
      detailLabel: 'O acesso termina em',
      bodyCopy:
        'Tentamos cobrar o método de pagamento salvo, mas o saldo foi insuficiente. Adicione saldo ou atualize seu método de pagamento antes da data abaixo para manter o acesso sem interrupções.',
      ctaLabel: 'Atualizar método de pagamento',
    },
  },
  es: {
    no_active_method: {
      subject: 'No pudimos renovar tu suscripción — no hay ningún método de pago activo',
      kicker: 'Pago fallido',
      headline: 'No hay ningún método de pago activo',
      detailLabel: 'El acceso termina el',
      bodyCopy:
        'No tienes ningún método de pago guardado, así que no pudimos renovar tu suscripción automáticamente. Renueva tu suscripción para no perder el acceso.',
      ctaLabel: 'Renovar suscripción',
    },
    insufficient_funds: {
      subject: 'No pudimos renovar tu suscripción — fondos insuficientes',
      kicker: 'Pago fallido',
      headline: 'El pago de la renovación ha fallado',
      detailLabel: 'El acceso termina el',
      bodyCopy:
        'Intentamos cobrar en tu método de pago guardado, pero los fondos eran insuficientes. Añade fondos o actualiza tu método de pago antes de la fecha indicada para mantener el acceso sin interrupciones.',
      ctaLabel: 'Actualizar método de pago',
    },
  },
};

export function buildPaymentIssueSubject(locale: EmailLocale, reason: PaymentIssueReason): string {
  return PAYMENT_ISSUE_COPY[locale][reason].subject;
}

// ── Payment success ──────────────────────────────────────────────────────────

export interface PaymentSuccessEmailParams {
  locale: EmailLocale;
  expireDate: string;
  paymentUrl: string;
  supportUrl: string;
}

interface PaymentSuccessCopy {
  subject: string;
  kicker: string;
  headline: string;
  detailLabel: string;
  bodyCopy: string;
  ctaLabel: string;
}

const PAYMENT_SUCCESS_COPY: Record<EmailLocale, PaymentSuccessCopy> = {
  en: {
    subject: 'Payment received — your subscription is active',
    kicker: 'Payment successful',
    headline: 'Subscription is active',
    detailLabel: 'Active until',
    bodyCopy: 'Thanks for your payment! Your subscription is active and ready to use.',
    ctaLabel: 'Manage subscription',
  },
  ru: {
    subject: 'Оплата прошла — подписка активна',
    kicker: 'Оплата прошла успешно',
    headline: 'Подписка активна',
    detailLabel: 'Действует до',
    bodyCopy: 'Спасибо за оплату! Подписка активна и готова к использованию.',
    ctaLabel: 'Управлять подпиской',
  },
  ar: {
    subject: 'تم استلام الدفع — اشتراكك نشط',
    kicker: 'تمت عملية الدفع بنجاح',
    headline: 'الاشتراك نشط',
    detailLabel: 'نشط حتى',
    bodyCopy: 'شكرًا لدفعتك! اشتراكك نشط وجاهز للاستخدام.',
    ctaLabel: 'إدارة الاشتراك',
  },
  tr: {
    subject: 'Ödeme alındı — aboneliğin aktif',
    kicker: 'Ödeme başarılı',
    headline: 'Abonelik aktif',
    detailLabel: 'Şu tarihe kadar aktif',
    bodyCopy: 'Ödemen için teşekkürler! Aboneliğin aktif ve kullanıma hazır.',
    ctaLabel: 'Aboneliği yönet',
  },
  id: {
    subject: 'Pembayaran diterima — langganan Anda aktif',
    kicker: 'Pembayaran berhasil',
    headline: 'Langganan aktif',
    detailLabel: 'Aktif hingga',
    bodyCopy: 'Terima kasih atas pembayaran Anda! Langganan sudah aktif dan siap digunakan.',
    ctaLabel: 'Kelola langganan',
  },
  hi: {
    subject: 'भुगतान मिल गया — आपकी सदस्यता सक्रिय है',
    kicker: 'भुगतान सफल',
    headline: 'सदस्यता सक्रिय है',
    detailLabel: 'इस तारीख तक सक्रिय',
    bodyCopy: 'भुगतान के लिए धन्यवाद! आपकी सदस्यता सक्रिय है और इस्तेमाल के लिए तैयार है।',
    ctaLabel: 'सदस्यता प्रबंधित करें',
  },
  pt: {
    subject: 'Pagamento recebido — sua assinatura está ativa',
    kicker: 'Pagamento confirmado',
    headline: 'A assinatura está ativa',
    detailLabel: 'Ativa até',
    bodyCopy: 'Obrigado pelo pagamento! Sua assinatura está ativa e pronta para uso.',
    ctaLabel: 'Gerenciar assinatura',
  },
  es: {
    subject: 'Pago recibido — tu suscripción está activa',
    kicker: 'Pago confirmado',
    headline: 'La suscripción está activa',
    detailLabel: 'Activa hasta',
    bodyCopy: '¡Gracias por tu pago! Tu suscripción está activa y lista para usar.',
    ctaLabel: 'Gestionar suscripción',
  },
};

export function buildPaymentSuccessSubject(locale: EmailLocale): string {
  return PAYMENT_SUCCESS_COPY[locale].subject;
}

export function buildPaymentSuccessEmailHtml(params: PaymentSuccessEmailParams): string {
  const copy = PAYMENT_SUCCESS_COPY[params.locale];

  return renderEmailShell({
    locale: params.locale,
    kicker: copy.kicker,
    headline: copy.headline,
    detailLabel: copy.detailLabel,
    detailValue: params.expireDate,
    bodyCopy: copy.bodyCopy,
    ctaLabel: copy.ctaLabel,
    ctaUrl: params.paymentUrl,
    supportPrompt: SUPPORT_COPY[params.locale].prompt,
    supportLinkLabel: SUPPORT_COPY[params.locale].linkLabel,
    supportUrl: params.supportUrl,
    signOff: SIGN_OFF[params.locale],
    footerNotice: FOOTER_NOTICE[params.locale],
  });
}

export function buildPaymentIssueEmailHtml(params: PaymentIssueEmailParams): string {
  const copy = PAYMENT_ISSUE_COPY[params.locale][params.reason];

  return renderEmailShell({
    locale: params.locale,
    kicker: copy.kicker,
    headline: copy.headline,
    detailLabel: copy.detailLabel,
    detailValue: params.expireDate,
    bodyCopy: copy.bodyCopy,
    ctaLabel: copy.ctaLabel,
    ctaUrl: params.paymentUrl,
    supportPrompt: SUPPORT_COPY[params.locale].prompt,
    supportLinkLabel: SUPPORT_COPY[params.locale].linkLabel,
    supportUrl: params.supportUrl,
    signOff: SIGN_OFF[params.locale],
    footerNotice: FOOTER_NOTICE[params.locale],
  });
}
