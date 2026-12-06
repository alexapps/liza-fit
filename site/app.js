(function initApp() {
  if (typeof SITE === "undefined") return;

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

  if (copyMsgBtn) {
    copyMsgBtn.addEventListener("click", function () {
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

  // 5. Липкий нижній бар на мобільних пристроях при скролі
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
