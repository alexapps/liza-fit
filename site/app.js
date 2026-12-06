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

  // 1. Підставляємо ціни з конфігу на картки курсів
  document.querySelectorAll("[data-price]").forEach(function (el) {
    var key = el.getAttribute("data-price");
    if (SITE.prices && SITE.prices[key]) {
      renderPrice(el, SITE.prices[key], el.textContent, false);
    }
  });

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
  var copyPreviewText = document.getElementById("copyPreviewText");
  var copyMsgBtn = document.getElementById("copyMsgBtn");
  var sandboxNotice = document.getElementById("sandboxNotice");

  var defaultNoticeHTML = sandboxNotice ? sandboxNotice.innerHTML : "";
  var currentMessage = "";
  var currentProductKey = "";
  var currentProduct = null;
  var lastFocusedEl = null;

  function buildTelegramUrl(item, message) {
    if (SITE.telegramManager) {
      return "https://t.me/" + SITE.telegramManager + "?text=" + encodeURIComponent(message);
    }
    var botName = SITE.bot || "liza_fit_bot";
    return "https://t.me/" + botName + (item.botStart ? "?start=" + encodeURIComponent(item.botStart) : "");
  }

  function openCheckoutModal(productKey) {
    if (!modal) return;
    var item = (SITE.products && SITE.products[productKey]) || SITE.products.pilates;
    var priceCfg = SITE.prices && SITE.prices[productKey];
    var priceFallback = item.showQuickPay ? "Оформлення в ЛС" : "Запис у ЛС";

    lastFocusedEl = document.activeElement;

    if (modalEyebrow) {
      modalEyebrow.textContent = item.showQuickPay ? "Оформлення доступу" : "Швидкий зв’язок";
    }
    if (modalTitle) {
      modalTitle.innerHTML = item.showQuickPay
        ? 'ОТРИМАТИ <span class="red">ДОСТУП</span>'
        : 'ЗАЛИШИТИ <span class="red">ЗАЯВКУ</span>';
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
    if (modalTgLabel) {
      modalTgLabel.textContent = SITE.telegramManager ? "Написати в Telegram" : "Відкрити Telegram-бот";
    }
    modalIgLink.href = SITE.instagramDirectUrl;

    copyPreviewText.textContent = "«" + currentMessage + "»";
    copyMsgBtn.textContent = "Скопіювати текст";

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
      var tgButtonText = modalTgLabel ? modalTgLabel.textContent : "Написати в Telegram";
      sandboxNotice.innerHTML =
        "<strong>Тестовий режим (" + method + "):</strong> онлайн-еквайринг зараз проходить перевірку банку.<br>" +
        "Натисни кнопку <strong>«" + tgButtonText + "»</strong> або <strong>«Instagram Direct»</strong> нижче — оформлення займає 5 хвилин!";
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
      copyMsgBtn.textContent = "Скопійовано ✓";
    } catch (err) {
      copyMsgBtn.textContent = "Виділіть вручну";
    }
    document.body.removeChild(tempInput);
  }

  if (modalTgLink) {
    modalTgLink.addEventListener("click", function () {
      trackEvent("generate_lead", {
        method: SITE.telegramManager ? "telegram_dm" : "telegram_bot",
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
            copyMsgBtn.textContent = "Скопійовано ✓";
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
          tabs.forEach(function (t) {
            var active = t === tab;
            t.classList.toggle("is-active", active);
            t.setAttribute("aria-selected", active ? "true" : "false");
          });
        });
      });
    }

    var desc = card.querySelector("[data-case-desc]");
    var moreBtn = card.querySelector("[data-case-more]");
    if (desc && moreBtn) {
      moreBtn.addEventListener("click", function () {
        var expanded = desc.classList.toggle("is-expanded");
        moreBtn.textContent = expanded ? "Згорнути" : "Детальніше";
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
})();
