// Централізована конфігурація сайту.
// Редагується перед деплоєм або при підключенні онлайн-еквайрингу.
var SITE = {
  // Telegram-бот для оплат і запису (використовується, якщо telegramManager порожній).
  bot: "coach_liz_bot",

  // Особистий Telegram username тренера/менеджера для прийому оплат у ЛС (без @).
  // Якщо заповнити (наприклад "liza_ivanchenko"), кнопка відкриє особистий чат із готовим текстом.
  // Якщо залишити порожнім — кнопка відкриє Telegram-бот (SITE.bot) із відповідним deep-link.
  telegramManager: "Yelyzaveta_Ivanchenko",

  // Показ блоку швидкої оплати (Apple Pay / Google Pay) у модалці.
  // Встановити true після підключення онлайн-еквайрингу.
  quickPayEnabled: false,

  instagramDirectUrl: "https://ig.me/m/coach_liz__",

  // Веб-аналітика (підключається автоматично, щойно вказано ID; порожні значення нічого не завантажують)
  analytics: {
    gtmId: "",       // Наприклад: "GTM-XXXXXXX"
    ga4Id: "G-Y322H4LB9M",
    metaPixelId: "1663168182155294"
  },

  // Ціни курсів (рядок або об'єкт { old, current, note }; якщо порожньо — "Уточнити вартість" / "Оформлення в ЛС")
  prices: {
    pilates: {
      old: "1290",
      current: "990 грн",
      note: "ціна на старті"
    },
    bodypump: {
      old: "1090",
      current: "790 грн",
      note: "ціна на старті"
    },
    core: {
      old: "1690",
      current: "1490 грн",
      note: "ціна на старті"
    }
  },

  // Каталог продуктів для модального вікна та автозаповнення повідомлень
  products: {
    pilates: {
      title: "PILATES ONLINE",
      subtitle: "8 тренувань × 50 хв • Доступ у Telegram",
      value: 990,
      botStart: "pilates",
      showQuickPay: true,
      message: "Привіт, Лізо! Хочу придбати курс Pilates Online. Підкажи, будь ласка, реквізити для оплати."
    },
    bodypump: {
      title: "POWER SCULPT ONLINE",
      subtitle: "6 тренувань × 50 хв • Доступ у Telegram",
      value: 790,
      botStart: "bodypump",
      showQuickPay: true,
      message: "Привіт, Лізо! Хочу придбати курс Power Sculpt Online. Підкажи, будь ласка, реквізити для оплати."
    },
    core: {
      title: "DEEP CORE CHALLENGE",
      subtitle: "10 тренувань + 2 Боси + 2 «Заморозки» • Telegram Mini App",
      value: 1490,
      botStart: "core",
      showQuickPay: true,
      message: "Привіт, Лізо! Хочу придбати курс Deep Core Challenge. Підкажи, будь ласка, реквізити для оплати."
    },
    personal: {
      title: "ПЕРСОНАЛЬНІ ТРЕНУВАННЯ",
      subtitle: "Онлайн 1:1 / План з відео / Після пологів",
      botStart: "",
      showQuickPay: false,
      message: "Привіт, Лізо! Цікавить персональний формат тренувань онлайн. Підкажи вільні віконця та умови."
    },
    offline_gym4fit: {
      title: "ГРУПИ: GYM4FIT САЛТІВКА",
      subtitle: "TRX • Pilates • Power Sculpt • Functional",
      botStart: "",
      showQuickPay: false,
      message: "Привіт! Хочу записатись на групове тренування в Gym4Fit (Салтівка)."
    },
    offline_tetra: {
      title: "ГРУПИ: КЛУБ ТЕТРА",
      subtitle: "Запит актуального розкладу у Харкові",
      botStart: "",
      showQuickPay: false,
      message: "Привіт! Підкажи, будь ласка, актуальний розклад твоїх тренувань у клубі Тетра."
    }
  }
};
