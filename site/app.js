(function initApp() {
  if (typeof SITE === "undefined") return;

  // 0. Веб-аналітика (GTM / GA4 / Meta Pixel — завантажується лише якщо задано ID у config.js)
  window.dataLayer = window.dataLayer || [];

  (function initAnalytics() {
    var cfg = SITE.analytics || {};

    if (cfg.gtmId) {
      window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
      var gtmScript = document.createElement("script");
      gtmScript.async = true;
      gtmScript.src = "https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.gtmId);
      document.head.appendChild(gtmScript);
    }

    if (cfg.ga4Id) {
      var gaScript = document.createElement("script");
      gaScript.async = true;
      gaScript.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.ga4Id);
      document.head.appendChild(gaScript);
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", cfg.ga4Id);
    }

    if (cfg.metaPixelId) {
      !(function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () {
          n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
        };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = "2.0";
        n.queue = [];
        t = b.createElement(e);
        t.async = true;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
      window.fbq("init", cfg.metaPixelId);
      window.fbq("track", "PageView");
    }
  })();

  function trackEvent(eventName, params) {
    var payload = params || {};
    var dlEntry = { event: eventName };
    Object.keys(payload).forEach(function (k) {
      dlEntry[k] = payload[k];
    });
    window.dataLayer.push(dlEntry);

    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }
    if (typeof window.fbq === "function") {
      if (eventName === "begin_checkout") {
        window.fbq("track", "InitiateCheckout", {
          content_name: payload.item_name,
          value: payload.value,
          currency: payload.currency || "UAH"
        });
      } else if (eventName === "generate_lead") {
        window.fbq("track", "Lead", {
          content_name: payload.item_name,
          content_category: payload.method,
          value: payload.value,
          currency: payload.currency || "UAH"
        });
      } else {
        window.fbq("trackCustom", eventName, payload);
      }
    }
  }

  // 1. Локалізація (UA / EN / RU) та збереження UTM-джерела
  var LANG_STORAGE_KEY = "coachliz_lang";
  var SRC_STORAGE_KEY = "coachliz_src";
  var SUPPORTED_LANGS = ["uk", "en", "ru"];
  var OG_LOCALES = { uk: "uk_UA", en: "en_US", ru: "ru_RU" };
  var currentLang = "uk";

  (function captureTrafficSource() {
    try {
      var params = new URLSearchParams(window.location.search);
      var raw = params.get("utm_source");
      if (!raw && params.get("fbclid")) raw = "meta";
      if (!raw && params.get("gclid")) raw = "google";
      if (raw) {
        var clean = String(raw).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 16);
        if (clean) sessionStorage.setItem(SRC_STORAGE_KEY, clean);
      }
    } catch (e) {}
  })();

  function normalizeLang(val) {
    if (!val) return "";
    var low = String(val).toLowerCase().trim();
    if (low === "ua") return "uk";
    return SUPPORTED_LANGS.indexOf(low) !== -1 ? low : "";
  }

  function detectInitialLang() {
    try {
      var params = new URLSearchParams(window.location.search);
      var fromUrl = normalizeLang(params.get("lang"));
      if (fromUrl) return fromUrl;
    } catch (e) {}
    try {
      var saved = normalizeLang(localStorage.getItem(LANG_STORAGE_KEY));
      if (saved) return saved;
    } catch (e) {}
    return "uk";
  }

  function getBundle(lang) {
    if (typeof I18N === "undefined") return null;
    return I18N[lang] || I18N.uk || null;
  }

  function t(key, fallback) {
    var b = getBundle(currentLang);
    if (b && b.text && Object.prototype.hasOwnProperty.call(b.text, key)) {
      return b.text[key];
    }
    return fallback || "";
  }

  function tHtml(key, fallback) {
    var b = getBundle(currentLang);
    if (b && b.html && Object.prototype.hasOwnProperty.call(b.html, key)) {
      return b.html[key];
    }
    return fallback || "";
  }

  function getLocalizedPrice(key) {
    var b = getBundle(currentLang);
    if (b && b.prices && Object.prototype.hasOwnProperty.call(b.prices, key)) {
      return b.prices[key];
    }
    return SITE.prices ? SITE.prices[key] : null;
  }

  function getLocalizedProduct(key) {
    var base = (SITE.products && SITE.products[key]) || SITE.products.pilates;
    var b = getBundle(currentLang);
    var loc = b && b.products && b.products[key];
    if (!loc) return base;
    return {
      title: loc.title || base.title,
      subtitle: loc.subtitle || base.subtitle,
      message: loc.message || base.message,
      value: base.value,
      botStart: base.botStart,
      showQuickPay: base.showQuickPay
    };
  }

  function renderPrice(el, priceCfg, fallbackText, compact) {
    el.textContent = "";
    if (!priceCfg) {
      el.textContent = fallbackText;
      return;
    }
    if (typeof priceCfg === "string") {
      el.textContent = priceCfg;
      return;
    }
    if (priceCfg.old) {
      var oldEl = document.createElement("s");
      oldEl.className = "price-old";
      oldEl.textContent = priceCfg.old;
      el.appendChild(oldEl);

      if (!compact) {
        var arrowEl = document.createElement("span");
        arrowEl.className = "price-arrow";
        arrowEl.setAttribute("aria-hidden", "true");
        arrowEl.textContent = "→";
        el.appendChild(arrowEl);
      }
    }
    if (priceCfg.current) {
      var curEl = document.createElement("span");
      curEl.className = "price-current";
      curEl.textContent = priceCfg.current;
      el.appendChild(curEl);
    }
    if (priceCfg.note) {
      var noteEl = document.createElement("span");
      noteEl.className = "price-note";
      noteEl.textContent = priceCfg.note;
      el.appendChild(noteEl);
    }
  }

  function updateLocalLinks(lang) {
    document.querySelectorAll("[data-local-link]").forEach(function (a) {
      var raw = a.getAttribute("data-base-href") || a.getAttribute("href");
      if (!a.getAttribute("data-base-href")) {
        var hashSplit = raw.split("#");
        var cleanPath = hashSplit[0].split("?")[0];
        var hash = hashSplit.length > 1 ? "#" + hashSplit.slice(1).join("#") : "";
        a.setAttribute("data-base-href", cleanPath + hash);
        raw = a.getAttribute("data-base-href");
      }
      var parts = raw.split("#");
      var path = parts[0];
      var suffix = parts.length > 1 ? "#" + parts.slice(1).join("#") : "";
      a.setAttribute("href", (lang === "uk" ? path : path + "?lang=" + lang) + suffix);
    });
  }

  var PAGE_URLS = {
    index: "https://coachliz.fitness/",
    offer: "https://coachliz.fitness/offer",
    pilates: "https://coachliz.fitness/pilates-online",
    powersculpt: "https://coachliz.fitness/power-sculpt",
    deepcore: "https://coachliz.fitness/deep-core"
  };

  var PAGE_META_KEYS = {
    index: ["indexTitle", "indexDesc"],
    offer: ["offerTitle", "offerDesc"],
    pilates: ["pilatesTitle", "pilatesDesc"],
    powersculpt: ["powerSculptTitle", "powerSculptDesc"],
    deepcore: ["deepCoreTitle", "deepCoreDesc"]
  };

  function applyLanguage(lang, persist) {
    var normalized = normalizeLang(lang) || "uk";
    currentLang = normalized;
    var bundle = getBundle(normalized);

    document.documentElement.lang = normalized;

    document.querySelectorAll("[data-lang]").forEach(function (btn) {
      var active = btn.getAttribute("data-lang") === normalized;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (bundle) {
      var pageType = document.documentElement.getAttribute("data-page") || "index";
      var baseUrl = PAGE_URLS[pageType] || PAGE_URLS.index;
      var localizedUrl = normalized === "uk" ? baseUrl : baseUrl + "?lang=" + normalized;

      var canonicalEl = document.querySelector('link[rel="canonical"]');
      if (canonicalEl) canonicalEl.setAttribute("href", localizedUrl);

      var ogUrlEl = document.querySelector('meta[property="og:url"]');
      if (ogUrlEl) ogUrlEl.setAttribute("content", localizedUrl);

      var ogLocaleEl = document.querySelector('meta[property="og:locale"]');
      if (ogLocaleEl && OG_LOCALES[normalized]) {
        ogLocaleEl.setAttribute("content", OG_LOCALES[normalized]);
      }

      if (bundle.meta) {
        var metaKeys = PAGE_META_KEYS[pageType] || PAGE_META_KEYS.index;
        var nextTitle = bundle.meta[metaKeys[0]];
        var nextDesc = bundle.meta[metaKeys[1]];
        if (nextTitle) document.title = nextTitle;
        var descMeta = document.querySelector('meta[name="description"]');
        if (descMeta && nextDesc) descMeta.setAttribute("content", nextDesc);
        var ogTitleEl = document.querySelector('meta[property="og:title"]');
        if (ogTitleEl && nextTitle) ogTitleEl.setAttribute("content", nextTitle);
        var ogDescEl = document.querySelector('meta[property="og:description"]');
        if (ogDescEl && nextDesc) ogDescEl.setAttribute("content", nextDesc);
        var twTitleEl = document.querySelector('meta[name="twitter:title"]');
        if (twTitleEl && nextTitle) twTitleEl.setAttribute("content", nextTitle);
        var twDescEl = document.querySelector('meta[name="twitter:description"]');
        if (twDescEl && nextDesc) twDescEl.setAttribute("content", nextDesc);
      }

      document.querySelectorAll("[data-i18n]").forEach(function (el) {
        var key = el.getAttribute("data-i18n");
        if (bundle.text && Object.prototype.hasOwnProperty.call(bundle.text, key)) {
          el.textContent = bundle.text[key];
        }
      });

      document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
        var key = el.getAttribute("data-i18n-html");
        if (bundle.html && Object.prototype.hasOwnProperty.call(bundle.html, key)) {
          el.innerHTML = bundle.html[key];
        }
      });

      document.querySelectorAll("[data-case-more]").forEach(function (btn) {
        var expanded = btn.getAttribute("aria-expanded") === "true";
        btn.textContent = expanded ? t("results.less", "Згорнути") : t("results.more", "Детальніше");
      });
    }

    // Оновлюємо ціни на картках курсів
    document.querySelectorAll("[data-price]").forEach(function (el) {
      var key = el.getAttribute("data-price");
      var priceCfg = getLocalizedPrice(key);
      if (priceCfg) {
        renderPrice(el, priceCfg, el.textContent, false);
      }
    });

    // Локалізуємо deep-link на безкоштовний 1-й урок Deep Core Challenge у Telegram-боті
    document.querySelectorAll("[data-bot-start]").forEach(function (a) {
      var startKey = a.getAttribute("data-bot-start") || "";
      var botName = SITE.bot || "coach_liz_bot";
      var src = "";
      try {
        src = sessionStorage.getItem(SRC_STORAGE_KEY) || "";
      } catch (e) {}
      var parts = [];
      if (startKey) parts.push(startKey);
      parts.push(normalized);
      if (src) parts.push(src);
      var payload = parts.join("-").slice(0, 64);
      a.setAttribute("href", "https://t.me/" + botName + "?start=" + encodeURIComponent(payload));
    });

    updateLocalLinks(normalized);

    if (persist) {
      try {
        localStorage.setItem(LANG_STORAGE_KEY, normalized);
      } catch (e) {}
      try {
        var url = new URL(window.location.href);
        if (normalized === "uk") {
          url.searchParams.delete("lang");
        } else {
          url.searchParams.set("lang", normalized);
        }
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch (e) {}
    }
  }

  document.querySelectorAll("[data-lang]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = btn.getAttribute("data-lang");
      if (next === currentLang) return;
      applyLanguage(next, true);
      trackEvent("select_language", { language: next });
    });
  });

  // Ініціалізуємо мову одразу при завантаженні
  applyLanguage(detectInitialLang(), false);

  // 2. Елементи модального вікна
  var modal = document.getElementById("checkoutModal");
  var modalClose = document.getElementById("modalClose");
  var modalEyebrow = document.getElementById("modalEyebrow");
  var modalTitle = document.getElementById("modalTitle");
  var modalProductName = document.getElementById("modalProductName");
  var modalProductSub = document.getElementById("modalProductSub");
  var modalProductPrice = document.getElementById("modalProductPrice");
  var quickPayBlock = document.getElementById("quickPayBlock");
  var modalTgLink = document.getElementById("modalTgLink");
  var modalTgLabel = document.getElementById("modalTgLabel");
  var modalIgLink = document.getElementById("modalIgLink");
  var modalIgLabel = modalIgLink ? modalIgLink.querySelector("span") : null;
  var modalPayHint = document.getElementById("modalPayHint");
  var copyHelperLabel = document.getElementById("copyHelperLabel");
  var copyPreviewText = document.getElementById("copyPreviewText");
  var copyMsgBtn = document.getElementById("copyMsgBtn");
  var sandboxNotice = document.getElementById("sandboxNotice");

  var defaultNoticeHTML = sandboxNotice ? sandboxNotice.innerHTML : "";
  var currentMessage = "";
  var currentProductKey = "";
  var currentProduct = null;
  var lastFocusedEl = null;

  // Продукти з botStart (онлайн-курси, лист очікування) ведуть у бота: він видає
  // доступ і записує в лист очікування. Решта (персональні, групи) — в особисті
  // повідомлення тренеру з готовим текстом.
  function usesBot(item) {
    return !!(SITE.bot && item.botStart) || !SITE.telegramManager;
  }

  function buildTelegramUrl(item, message) {
    if (!usesBot(item)) {
      return "https://t.me/" + SITE.telegramManager + "?text=" + encodeURIComponent(message);
    }
    var botName = SITE.bot || "coach_liz_bot";
    var src = "";
    try {
      src = sessionStorage.getItem(SRC_STORAGE_KEY) || "";
    } catch (e) {}
    // Мова сайту та джерело (UTM) передаються боту: ?start=pilates-uk-instagram (макс. 64 символи).
    var parts = [];
    if (item.botStart) parts.push(item.botStart);
    parts.push(currentLang);
    if (src) parts.push(src);
    var payload = parts.join("-").slice(0, 64);
    return "https://t.me/" + botName + "?start=" + encodeURIComponent(payload);
  }

  function openCheckoutModal(productKey) {
    if (!modal) return;
    var item = getLocalizedProduct(productKey);
    var priceCfg = getLocalizedPrice(productKey);
    var priceFallback = item.showQuickPay
      ? t("modal.priceFallbackCourse", "Оформлення в ЛС")
      : t("modal.priceFallbackInquiry", "Запис у ЛС");

    lastFocusedEl = document.activeElement;

    if (modalEyebrow) {
      modalEyebrow.textContent = item.showQuickPay
        ? t("modal.eyebrowAccess", "Оформлення доступу")
        : t("modal.eyebrowContact", "Швидкий зв’язок");
    }
    if (modalTitle) {
      modalTitle.innerHTML = item.showQuickPay
        ? tHtml("modal.titleAccess", 'ОТРИМАТИ <span class="red">ДОСТУП</span>')
        : tHtml("modal.titleContact", 'ЗАЛИШИТИ <span class="red">ЗАЯВКУ</span>');
    }

    modalProductName.textContent = item.title;
    modalProductSub.textContent = item.subtitle;
    renderPrice(modalProductPrice, priceCfg, priceFallback, true);
    currentMessage = item.message;
    currentProductKey = productKey;
    currentProduct = item;

    trackEvent("begin_checkout", {
      item_id: productKey,
      item_name: item.title,
      value: item.value || 0,
      currency: "UAH"
    });

    if (quickPayBlock) {
      quickPayBlock.classList.toggle("is-hidden", !(SITE.quickPayEnabled && item.showQuickPay));
    }

    modalTgLink.href = buildTelegramUrl(item, currentMessage);
    var isBot = usesBot(item);
    var isPay = isBot && !!item.showQuickPay;
    if (modalTgLabel) {
      modalTgLabel.textContent = isPay
        ? t("modal.tgPayBtn", "Оплатити в Telegram-боті")
        : isBot
          ? t("modal.tgBotBtn", "Відкрити Telegram-бот")
          : t("modal.tgDmBtn", "Написати в Telegram");
    }
    // Купівля курсу: оплата в боті — головна кнопка, Instagram — для питань.
    modalTgLink.classList.toggle("btn-tg", !isPay);
    modalIgLink.classList.toggle("btn-dark", !isPay);
    modalIgLink.classList.toggle("btn-ghost", isPay);
    if (modalIgLabel) {
      modalIgLabel.textContent = isPay
        ? t("modal.igAskBtn", "Запитати в Instagram Direct")
        : t("modal.igBtn", "Написати в Instagram Direct");
    }
    if (modalPayHint) modalPayHint.classList.toggle("is-hidden", !isPay);
    modalIgLink.href = SITE.instagramDirectUrl;

    if (copyHelperLabel) {
      copyHelperLabel.textContent = t("modal.copyHintIg", "Для Instagram Direct — скопіюй текст:");
      copyHelperLabel.classList.toggle("is-hidden", !isBot);
    }
    copyPreviewText.textContent = "«" + currentMessage + "»";
    copyMsgBtn.textContent = t("modal.copyBtn", "Скопіювати текст");

    if (sandboxNotice) {
      sandboxNotice.innerHTML = defaultNoticeHTML;
      sandboxNotice.classList.remove("highlight");
    }

    modal.classList.add("open");
    document.body.style.overflow = "hidden";
    if (modalClose) modalClose.focus();
  }

  function closeCheckoutModal() {
    if (!modal) return;
    modal.classList.remove("open");
    document.body.style.overflow = "";
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") {
      lastFocusedEl.focus();
    }
  }

  // Прив'язка всіх кнопок покупки / запису
  document.querySelectorAll("[data-buy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      openCheckoutModal(btn.getAttribute("data-buy"));
    });
  });

  if (modalClose) {
    modalClose.addEventListener("click", closeCheckoutModal);
  }
  if (modal) {
    modal.addEventListener("click", function (e) {
      if (e.target === modal) closeCheckoutModal();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modal && modal.classList.contains("open")) {
      closeCheckoutModal();
    }
  });

  // 3. Обробка кнопок Sandbox Apple Pay / Google Pay
  document.querySelectorAll("[data-sandbox-pay]").forEach(function (payBtn) {
    payBtn.addEventListener("click", function () {
      if (!sandboxNotice) return;
      var method = payBtn.getAttribute("data-sandbox-pay");
      var tgButtonText = modalTgLabel ? modalTgLabel.textContent : t("modal.tgDmBtn", "Написати в Telegram");
      sandboxNotice.innerHTML =
        "<strong>" + method + ":</strong> " +
        tgButtonText + " / Instagram Direct";
      sandboxNotice.classList.remove("highlight");
      void sandboxNotice.offsetWidth;
      sandboxNotice.classList.add("highlight");
    });
  });

  // 4. Копіювання тексту заявки в буфер обміну (зручно для Instagram Direct)
  function fallbackCopy(text) {
    var tempInput = document.createElement("textarea");
    tempInput.value = text;
    tempInput.setAttribute("readonly", "");
    tempInput.style.position = "fixed";
    tempInput.style.opacity = "0";
    document.body.appendChild(tempInput);
    tempInput.select();
    try {
      document.execCommand("copy");
      copyMsgBtn.textContent = t("modal.copied", "Скопійовано ✓");
    } catch (err) {
      copyMsgBtn.textContent = t("modal.copyFallback", "Виділіть вручну");
    }
    document.body.removeChild(tempInput);
  }

  if (modalTgLink) {
    modalTgLink.addEventListener("click", function () {
      trackEvent("generate_lead", {
        method: currentProduct && usesBot(currentProduct) ? "telegram_bot" : "telegram_dm",
        item_id: currentProductKey,
        item_name: currentProduct ? currentProduct.title : "",
        value: currentProduct && currentProduct.value ? currentProduct.value : 0,
        currency: "UAH"
      });
    });
  }

  if (modalIgLink) {
    modalIgLink.addEventListener("click", function () {
      trackEvent("generate_lead", {
        method: "instagram_direct",
        item_id: currentProductKey,
        item_name: currentProduct ? currentProduct.title : "",
        value: currentProduct && currentProduct.value ? currentProduct.value : 0,
        currency: "UAH"
      });
    });
  }

  document.querySelectorAll("[data-track]").forEach(function (el) {
    el.addEventListener("click", function () {
      var kind = el.getAttribute("data-track");
      var label = el.getAttribute("data-track-label") || el.textContent.trim();
      trackEvent("click_" + kind, { label: label });
    });
  });

  if (copyMsgBtn) {
    copyMsgBtn.addEventListener("click", function () {
      trackEvent("copy_order_message", {
        item_id: currentProductKey,
        item_name: currentProduct ? currentProduct.title : ""
      });
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(currentMessage).then(
          function () {
            copyMsgBtn.textContent = t("modal.copied", "Скопійовано ✓");
          },
          function () {
            fallbackCopy(currentMessage);
          }
        );
      } else {
        fallbackCopy(currentMessage);
      }
    });
  }

  // 5. Перемикач фото в кейсах, «Детальніше», індикатори каруселі та збільшення (lightbox)
  document.querySelectorAll("[data-case]").forEach(function (card) {
    var img = card.querySelector("[data-case-img]");
    var tabs = card.querySelectorAll("[data-case-src]");
    if (img && tabs.length) {
      tabs.forEach(function (tab) {
        tab.addEventListener("click", function () {
          img.src = tab.getAttribute("data-case-src");
          img.alt = tab.getAttribute("data-case-alt") || img.alt;
          img.classList.toggle("is-contain", tab.getAttribute("data-case-contain") === "true");
          tabs.forEach(function (tBtn) {
            var active = tBtn === tab;
            tBtn.classList.toggle("is-active", active);
            tBtn.setAttribute("aria-selected", active ? "true" : "false");
          });
        });
      });
    }

    var desc = card.querySelector("[data-case-desc]");
    var moreBtn = card.querySelector("[data-case-more]");
    if (desc && moreBtn) {
      moreBtn.addEventListener("click", function () {
        var expanded = desc.classList.toggle("is-expanded");
        moreBtn.textContent = expanded ? t("results.less", "Згорнути") : t("results.more", "Детальніше");
        moreBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      });
    }
  });

  var casesCarousel = document.getElementById("casesCarousel");
  var casesDots = document.querySelectorAll("[data-case-dot]");
  if (casesCarousel && casesDots.length) {
    var caseCards = casesCarousel.querySelectorAll(".case-card");

    function setActiveDot(idx) {
      casesDots.forEach(function (dot, i) {
        dot.classList.toggle("is-active", i === idx);
      });
    }

    casesDots.forEach(function (dot) {
      dot.addEventListener("click", function () {
        var idx = parseInt(dot.getAttribute("data-case-dot"), 10);
        if (caseCards[idx]) {
          caseCards[idx].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
          setActiveDot(idx);
        }
      });
    });

    casesCarousel.addEventListener("scroll", function () {
      var center = casesCarousel.scrollLeft + casesCarousel.clientWidth / 2;
      var closest = 0;
      var minDist = Infinity;
      caseCards.forEach(function (c, i) {
        var cCenter = c.offsetLeft + c.offsetWidth / 2;
        var dist = Math.abs(center - cCenter);
        if (dist < minDist) {
          minDist = dist;
          closest = i;
        }
      });
      setActiveDot(closest);
    }, { passive: true });
  }

  var lightbox = document.getElementById("photoLightbox");
  var lightboxImg = document.getElementById("lightboxImg");
  var lightboxClose = document.getElementById("lightboxClose");

  function openLightbox(src, alt) {
    if (!lightbox || !lightboxImg) return;
    lightboxImg.src = src;
    lightboxImg.alt = alt || "";
    lightbox.classList.add("open");
    document.body.style.overflow = "hidden";
    if (lightboxClose) lightboxClose.focus();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove("open");
    document.body.style.overflow = "";
  }

  document.querySelectorAll("[data-zoom-trigger]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var img = btn.querySelector("img");
      if (img) openLightbox(img.src, img.alt);
    });
  });

  if (lightboxClose) {
    lightboxClose.addEventListener("click", closeLightbox);
  }
  if (lightbox) {
    lightbox.addEventListener("click", function (e) {
      if (e.target === lightbox) closeLightbox();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && lightbox && lightbox.classList.contains("open")) {
      closeLightbox();
    }
  });

  // 6. Липкий нижній бар на мобільних пристроях при скролі
  var stickyBar = document.getElementById("stickyBar");
  if (stickyBar) {
    var onScroll = function () {
      if (window.scrollY > 420) {
        stickyBar.classList.add("visible");
      } else {
        stickyBar.classList.remove("visible");
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // 7. Інтерактивні відео-прев’ю уроків (завантажуються лише по кліку)
  var activeLessonVideo = null;
  document.querySelectorAll("[data-video-preview]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var wrap = btn.closest(".lesson-preview");
      if (!wrap) return;
      var src = btn.getAttribute("data-video-preview");
      var poster = btn.getAttribute("data-video-poster") || "";
      var label = btn.getAttribute("data-video-label") || src;
      if (!src) return;

      if (activeLessonVideo && !activeLessonVideo.paused) {
        activeLessonVideo.pause();
      }

      var video = document.createElement("video");
      video.src = src;
      if (poster) video.poster = poster;
      video.controls = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.autoplay = true;
      video.preload = "auto";

      video.addEventListener("play", function () {
        if (activeLessonVideo && activeLessonVideo !== video && !activeLessonVideo.paused) {
          activeLessonVideo.pause();
        }
        activeLessonVideo = video;
      });

      wrap.textContent = "";
      wrap.appendChild(video);
      activeLessonVideo = video;

      var playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {});
      }

      trackEvent("play_lesson_preview", {
        page: document.documentElement.getAttribute("data-page") || "index",
        lesson: label
      });
    });
  });
})();
