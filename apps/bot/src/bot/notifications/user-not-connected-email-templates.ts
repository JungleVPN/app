export type NotConnectedEmailLocale = 'en' | 'ru' | 'ar' | 'tr' | 'id' | 'hi' | 'pt' | 'es';
export type NotConnectedEmailStage = 1 | 24;

const RTL_LOCALES: ReadonlySet<NotConnectedEmailLocale> = new Set(['ar']);
const SUPPORT_LINK_LABEL: Record<NotConnectedEmailLocale, string> = {
  en: 'Contact support',
  ru: 'Написать в поддержку',
  ar: 'تواصل مع الدعم',
  tr: 'Destek ile iletişime geç',
  id: 'Hubungi dukungan',
  hi: 'सहायता टीम से संपर्क करें',
  pt: 'Fale com o suporte',
  es: 'Contactar con soporte',
};

export type NotConnectedEmailPromo = {
  code: string;
  kind: 'percentage' | 'bonus_months';
  value: number;
};

const PROMO_LINE: Record<
  NotConnectedEmailLocale,
  Record<NotConnectedEmailPromo['kind'], string>
> = {
  en: {
    percentage: 'Promo code for {v}% off your first payment:',
    bonus_months: 'Promo code for +{v} days on your first payment:',
  },
  ru: {
    percentage: 'Промокод на скидку {v}% на первый платёж:',
    bonus_months: 'Промокод на +{v} дн. к первому платежу:',
  },
  ar: {
    percentage: 'رمز ترويجي لخصم {v}% على أول دفعة:',
    bonus_months: 'رمز ترويجي لـ +{v} يومًا على أول دفعة:',
  },
  tr: {
    percentage: 'İlk ödemende %{v} indirim için promosyon kodu:',
    bonus_months: 'İlk ödemende +{v} gün için promosyon kodu:',
  },
  id: {
    percentage: 'Kode promo diskon {v}% untuk pembayaran pertama Anda:',
    bonus_months: 'Kode promo +{v} hari untuk pembayaran pertama Anda:',
  },
  hi: {
    percentage: 'पहले भुगतान पर {v}% छूट के लिए प्रोमो कोड:',
    bonus_months: 'पहले भुगतान पर +{v} दिन के लिए प्रोमो कोड:',
  },
  pt: {
    percentage: 'Código promocional com {v}% de desconto no primeiro pagamento:',
    bonus_months: 'Código promocional com +{v} dias no primeiro pagamento:',
  },
  es: {
    percentage: 'Código promocional con un {v} % de descuento en tu primer pago:',
    bonus_months: 'Código promocional con +{v} días en tu primer pago:',
  },
};

function promoLine(locale: NotConnectedEmailLocale, promo: NotConnectedEmailPromo): string {
  const label = PROMO_LINE[locale][promo.kind].replace('{v}', String(promo.value));
  return `${label} <strong>${promo.code}</strong>`;
}

export function isSupportedNotConnectedLocale(locale: string): locale is NotConnectedEmailLocale {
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
export function toNotConnectedEmailLocale(lang: string): NotConnectedEmailLocale | undefined {
  const base = lang.split(/[-_]/)[0].toLowerCase();
  return isSupportedNotConnectedLocale(base) ? base : undefined;
}

interface NotConnectedEmailCopy {
  subject: string;
  kicker: string;
  headline: string;
  bodyCopy: string;
  ctaLabel: string;
}

const COPY: Record<
  NotConnectedEmailLocale,
  Record<NotConnectedEmailStage, NotConnectedEmailCopy>
> = {
  en: {
    1: {
      subject: "Connecting takes a minute — here's how",
      kicker: 'Setup',
      headline: 'One step left: connect',
      bodyCopy:
        "Your account is ready — all that's left is to set up the VPN on your device. Open the app, pick your device and follow the steps: it takes about a minute. If anything gets stuck, reply to this email or contact support and we'll help.",
      ctaLabel: 'Connect',
    },
    24: {
      subject: "Couldn't connect? We'll help in a couple of minutes",
      kicker: 'Need a hand?',
      headline: "Let's connect together",
      bodyCopy:
        "Looks like the VPN isn't connected yet. Usually it's something small, like the wrong app or device. Open the app and pick your device again — or contact support and we'll sort it out with you.",
      ctaLabel: 'Pick my device',
    },
  },
  ru: {
    1: {
      subject: 'Подключение займёт минуту — покажем как',
      kicker: 'Настройка',
      headline: 'Остался один шаг: подключиться',
      bodyCopy:
        'Аккаунт готов, осталось поставить VPN на устройство. Открой приложение, выбери своё устройство и следуй подсказкам — это займёт около минуты. Если что-то не получится, ответь на это письмо или напиши в поддержку — поможем.',
      ctaLabel: 'Подключиться',
    },
    24: {
      subject: 'Не получилось подключиться? Поможем за пару минут',
      kicker: 'Нужна помощь?',
      headline: 'Давай подключим вместе',
      bodyCopy:
        'Похоже, VPN пока не подключён. Обычно мешает мелочь: не то приложение или не то устройство. Открой приложение и выбери своё устройство заново — или напиши в поддержку, разберёмся вместе.',
      ctaLabel: 'Выбрать устройство',
    },
  },
  ar: {
    1: {
      subject: 'تواجه صعوبة في الاتصال بـ Jungle؟ نحن هنا للمساعدة',
      kicker: 'لم يتم الاتصال بعد',
      headline: 'لم تتصل بعد؟',
      bodyCopy:
        'لاحظنا أنك لم تتصل بـ Jungle بعد. هل تواجه أي صعوبة في الإعداد؟ رد على هذا البريد أو تواصل مع الدعم وسنساعدك على الاتصال.',
      ctaLabel: 'فتح التطبيق',
    },
    24: {
      subject: 'مرت 24 ساعة وما زلت غير متصل — دعنا نحل ذلك',
      kicker: 'تحتاج مساعدة؟',
      headline: 'لا يزال غير متصل',
      bodyCopy:
        'مرت 24 ساعة وحسابك لا يزال غير متصل. إذا كان هناك شيء لا يعمل، أخبرنا بما يحدث — سنحله معك، عادة يستغرق أقل من دقيقة.',
      ctaLabel: 'احصل على المساعدة الآن',
    },
  },
  tr: {
    1: {
      subject: "Jungle'a bağlanmakta zorlanıyor musun? Yardıma hazırız",
      kicker: 'Henüz bağlanmadın',
      headline: 'Henüz bağlanmadın mı?',
      bodyCopy:
        "Jungle'a henüz bağlanmadığını fark ettik. Kuruluşta bir sorun mu yaşıyorsun? Bu e-postayı yanıtla ya da destek ile iletişime geç, bağlanmana yardımcı olalım.",
      ctaLabel: 'Uygulamayı aç',
    },
    24: {
      subject: 'Aradan 24 saat geçti ve hâlâ bağlı değilsin — hadi çözelim',
      kicker: 'Yardıma mı ihtiyacın var?',
      headline: 'Hâlâ bağlı değil',
      bodyCopy:
        'Aradan 24 saat geçti ve hesabın hâlâ bağlı değil. Bir şey çalışmıyorsa bize ne olduğunu anlat — birlikte çözeriz, genellikle bir dakikadan az sürer.',
      ctaLabel: 'Şimdi yardım al',
    },
  },
  id: {
    1: {
      subject: 'Kesulitan terhubung ke Jungle? Kami siap membantu',
      kicker: 'Belum terhubung',
      headline: 'Masih belum terhubung?',
      bodyCopy:
        'Kami melihat Anda belum terhubung ke Jungle. Mengalami kendala saat menyiapkannya? Balas email ini atau hubungi dukungan, dan kami akan membantu Anda terhubung.',
      ctaLabel: 'Buka aplikasi',
    },
    24: {
      subject: 'Sudah 24 jam dan masih belum terhubung — mari kita atasi',
      kicker: 'Butuh bantuan?',
      headline: 'Masih belum terhubung',
      bodyCopy:
        'Sudah 24 jam dan akun Anda masih belum terhubung. Jika ada yang tidak berfungsi, beri tahu kami masalahnya—kami akan membantu mengatasinya, biasanya kurang dari satu menit.',
      ctaLabel: 'Dapatkan bantuan sekarang',
    },
  },
  hi: {
    1: {
      subject: 'Jungle से कनेक्ट करने में परेशानी हो रही है? हम मदद के लिए तैयार हैं',
      kicker: 'अभी तक कनेक्ट नहीं हुआ',
      headline: 'अब भी कनेक्ट नहीं हो पा रहे?',
      bodyCopy:
        'हमने देखा कि आप अभी तक Jungle से कनेक्ट नहीं हुए हैं। सेटअप में कोई परेशानी आ रही है? इस ईमेल का जवाब दें या सहायता टीम से संपर्क करें—हम आपको कनेक्ट करने में मदद करेंगे।',
      ctaLabel: 'ऐप खोलें',
    },
    24: {
      subject: '24 घंटे बाद भी कनेक्ट नहीं हुआ—आइए इसे ठीक करते हैं',
      kicker: 'मदद चाहिए?',
      headline: 'अब भी कनेक्ट नहीं हुआ',
      bodyCopy:
        '24 घंटे हो चुके हैं और आपका खाता अब भी कनेक्ट नहीं हुआ है। अगर कुछ काम नहीं कर रहा, तो हमें बताएं—हम इसे ठीक करने में मदद करेंगे; आम तौर पर इसमें एक मिनट से भी कम लगता है।',
      ctaLabel: 'अभी मदद लें',
    },
  },
  pt: {
    1: {
      subject: 'Com dificuldade para se conectar ao Jungle? Estamos aqui para ajudar',
      kicker: 'Ainda sem conexão',
      headline: 'Ainda não se conectou?',
      bodyCopy:
        'Percebemos que você ainda não se conectou ao Jungle. Está com alguma dificuldade na configuração? Responda a este e-mail ou fale com o suporte e vamos ajudar você a ficar online.',
      ctaLabel: 'Abrir o app',
    },
    24: {
      subject: '24 horas e ainda sem conexão — vamos resolver isso',
      kicker: 'Precisa de ajuda?',
      headline: 'Ainda sem conexão',
      bodyCopy:
        'Já se passaram 24 horas e sua conta ainda não está conectada. Se algo não estiver funcionando, nos avise e vamos ajudar a resolver — normalmente leva menos de um minuto.',
      ctaLabel: 'Obter ajuda agora',
    },
  },
  es: {
    1: {
      subject: '¿Problemas para conectarte a Jungle? Estamos aquí para ayudarte',
      kicker: 'Aún sin conexión',
      headline: '¿Todavía no te has conectado?',
      bodyCopy:
        'Hemos notado que aún no te has conectado a Jungle. ¿Tienes algún problema con la configuración? Responde a este correo o contacta con soporte y te ayudaremos a conectarte.',
      ctaLabel: 'Abrir la app',
    },
    24: {
      subject: '24 horas y aún sin conexión — vamos a solucionarlo',
      kicker: '¿Necesitas ayuda?',
      headline: 'Aún sin conexión',
      bodyCopy:
        'Han pasado 24 horas y tu cuenta todavía no está conectada. Si algo no funciona, avísanos y te ayudaremos a solucionarlo — normalmente lleva menos de un minuto.',
      ctaLabel: 'Obtener ayuda ahora',
    },
  },
};

export function renderEmailHtml(params: {
  locale: NotConnectedEmailLocale;
  kicker?: string;
  headline: string;
  bodyCopy: string;
  ctaLabel: string;
  ctaUrl: string;
  supportUrl: string;
}): string {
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
${
  params.kicker
    ? `<tr>
<td style="padding:28px 8px 4px;">
<span style="display:block;font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ae1800;font-family:'Archivo',Arial,sans-serif;">${params.kicker}</span>
</td>
</tr>`
    : ''
}
<tr>
<td style="padding:8px 8px 24px;">
<span style="display:block;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:30px;line-height:1.15;color:#201e1d;letter-spacing:-0.01em;">${params.headline}</span>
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
<td style="border-radius:32px;background: linear-gradient(to right, #8b5cf6, #fbbf24);">
<a href="${params.ctaUrl}" target="_blank" rel="noopener" style="display:block;padding:16px 20px;font-family:'Archivo',Arial,sans-serif;font-weight:800;font-size:14px;letter-spacing:0.02em;text-transform:uppercase;color:#f3f2f2;text-decoration:none;text-align:left;">${params.ctaLabel}</a>
</td>
</tr>
</table>
</td>
</tr>
<tr><td style="padding:0 8px;"><div style="height:2px;line-height:2px;font-size:0;background:#a6a5a5;">&nbsp;</div></td></tr>
<tr>
<td style="padding:24px 8px 24px;font-size:14px;color:#201e1d;">
<a href="${params.supportUrl}" style="color:#ae1800;text-decoration:underline;">${SUPPORT_LINK_LABEL[params.locale]}</a>
</td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function buildNotConnectedEmailSubject(
  locale: NotConnectedEmailLocale,
  stage: NotConnectedEmailStage,
): string {
  return COPY[locale][stage].subject;
}

export function buildNotConnectedEmailHtml(params: {
  locale: NotConnectedEmailLocale;
  stage: NotConnectedEmailStage;
  appUrl: string;
  supportUrl: string;
  promo?: NotConnectedEmailPromo | null;
}): string {
  const copy = COPY[params.locale][params.stage];

  return renderEmailHtml({
    locale: params.locale,
    kicker: copy.kicker,
    headline: copy.headline,
    bodyCopy: params.promo
      ? `${copy.bodyCopy}<br><br>${promoLine(params.locale, params.promo)}`
      : copy.bodyCopy,
    ctaLabel: copy.ctaLabel,
    ctaUrl: params.appUrl,
    supportUrl: params.supportUrl,
  });
}
