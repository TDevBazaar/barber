/* ==========================================================================
   3N1K · ATELIER — 60FPS MOTION, SCROLL CHOREOGRAPHY & LIVE API BRIDGE
   Coordinates cleanly with js/app.js (connected to https://gestionbiss.somee.com):
   1. Lenis + GSAP ScrollTrigger Single-Ticker Bootstrap (with offline fallback)
   2. 4-Layer Synchronized Hero Variant Slider + Live Service CTA sync
   3. Contextual Sticky Scroll-Storytelling Stage + Hotspot Callouts
   4. Pinned Desktop Horizontal Gallery synced with live API services
   5. Magnetic CTAs, Modal/Drawer Lenis Lock & Dynamic ScrollTrigger Refresh
   ========================================================================== */

(() => {
  'use strict';

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isFinePointer =
    window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const hasGSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  const hasLenis = typeof window.Lenis !== 'undefined';

  let lenis = null;

  /* ------------------------------------------------------------------------
     1. SMOOTH SCROLL & GSAP TICKER SYNC
     ------------------------------------------------------------------------ */
  if (hasGSAP) {
    window.gsap.registerPlugin(window.ScrollTrigger);
  }

  if (!prefersReduced && hasLenis) {
    lenis = new window.Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      syncTouch: false,
    });

    if (hasGSAP) {
      lenis.on('scroll', window.ScrollTrigger.update);
      window.gsap.ticker.add((time) => {
        lenis.raf(time * 1000);
      });
      window.gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => {
        lenis.raf(time);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
    }
  }

  function smoothScrollToTarget(targetEl) {
    if (!targetEl) return;
    if (lenis) {
      lenis.scrollTo(targetEl, { offset: -16, duration: 1.05 });
    } else {
      targetEl.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
    }
  }

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const targetId = anchor.getAttribute('href');
      if (!targetId || targetId === '#') return;
      const targetEl = document.querySelector(targetId);
      if (!targetEl) return;
      e.preventDefault();
      smoothScrollToTarget(targetEl);
    });
  });

  // Pause Lenis whenever any modal or the mobile drawer is open so inner scrolling works natively
  if (lenis) {
    const overlays = [
      ...Array.from(document.querySelectorAll('.modal-backdrop')),
      document.getElementById('mobileDrawer'),
    ].filter(Boolean);

    const syncLenisOverlayLock = () => {
      const anyOpen = overlays.some((node) => node.classList.contains('is-open'));
      if (anyOpen) lenis.stop();
      else lenis.start();
    };

    const overlayObserver = new MutationObserver(syncLenisOverlayLock);
    overlays.forEach((node) =>
      overlayObserver.observe(node, { attributes: true, attributeFilter: ['class'] })
    );
  }

  /* ------------------------------------------------------------------------
     2. HERO ENTRANCE & 4-ELEMENT SYNCHRONIZED VARIANT SLIDER
     ------------------------------------------------------------------------ */
  const SLIDES = [
    {
      variant: 'calibre',
      serviceMatch: 'estilo',
      word: 'CALIBRE',
      img: 'assets/images/product-clipper.png',
      alt: 'Calibre Noir 01 — Máquina inalámbrica con cuchilla de titanio DLC',
      tariff: 'CORTE DE ESTILO · 800 CUP · ~45 MIN',
      titleHtml: 'Calibre Noir <span class="serif-italic">01</span>',
      desc: 'Degradados limpios sin escalones visibles. Cuchilla fría de titanio DLC calibrada al milímetro y perfilado nítido de cejas incluido.',
      leftLabel: 'INGENIERÍA DE CORTE',
      leftValue: 'DLC TITANIUM · 0.1 MM',
      rightLabel: 'RITUAL ASOCIADO',
      rightValue: 'CORTE DE ESTILO · 800 CUP',
    },
    {
      variant: 'filo',
      serviceMatch: 'tradicional',
      word: 'NAVAJA',
      img: 'assets/images/product-razor.png',
      alt: 'Filo Damasco 67 — Navaja artesanal en acero Damasco y madera de ébano',
      tariff: 'CORTE TRADICIONAL · 600 CUP · ~30 MIN',
      titleHtml: 'Filo Damasco <span class="serif-italic">67</span>',
      desc: 'Geometría clásica y contornos trazados a pulso. Acero forjado en 67 capas sobre cachas de ébano mate para una terminación sobria e impecable.',
      leftLabel: 'ACERO ARTESANAL',
      leftValue: 'DAMASCO 67 CAPAS · ÉBANO',
      rightLabel: 'RITUAL ASOCIADO',
      rightValue: 'CORTE TRADICIONAL · 600 CUP',
    },
    {
      variant: 'alquimia',
      serviceMatch: 'premium',
      word: 'ELIXIR',
      img: 'assets/images/product-elixir.png',
      alt: 'Elixir Ámbar Botánico — Aceite esencial de barba en cristal ahumado',
      tariff: 'CORTE PREMIUM · 1000 CUP · ~60 MIN',
      titleHtml: 'Elixir Ámbar <span class="serif-italic">Botánico</span>',
      desc: 'Cierre sensorial de nuestra sesión integral: corte con degradado a medida, diseño escultórico de barba, perfilado de cejas e hidratación botánica.',
      leftLabel: 'NOTAS BOTÁNICAS',
      leftValue: 'CEDRO · ARGÁN · VETIVER',
      rightLabel: 'RITUAL ASOCIADO',
      rightValue: 'CORTE PREMIUM · 1000 CUP',
    },
  ];

  const heroSection = document.getElementById('escenario');
  const giantFill = document.getElementById('giantWordFill');
  const giantStroke = document.getElementById('giantWordStroke');
  const productImg = document.getElementById('heroProductImg');
  const productTilt = document.getElementById('heroProductTilt');
  const slideCounter = document.getElementById('slideCounter');
  const slideTariff = document.getElementById('slideTariff');
  const slideTitle = document.getElementById('slideTitle');
  const slideDesc = document.getElementById('slideDesc');
  const heroBookCta = document.getElementById('heroBookCta');
  const copyCard = document.getElementById('heroCopyCard');
  const flankLeft = document.getElementById('flankLeft');
  const flankRight = document.getElementById('flankRight');
  const flankLeftLabel = document.getElementById('flankLeftLabel');
  const flankLeftValue = document.getElementById('flankLeftValue');
  const flankRightLabel = document.getElementById('flankRightLabel');
  const flankRightValue = document.getElementById('flankRightValue');
  const variantTabs = Array.from(document.querySelectorAll('.variant-tab[data-slide]'));
  const prevBtn = document.getElementById('prevSlideBtn');
  const nextBtn = document.getElementById('nextSlideBtn');

  let currentSlide = 0;
  let isTransitioning = false;

  const revealHeroTitle = () => {
    const heroLine = document.querySelector('.js-hero-line');
    if (!heroLine) return;
    if (hasGSAP && !prefersReduced) {
      window.gsap.to(heroLine, {
        y: '0%',
        duration: 0.88,
        ease: 'expo.out',
        delay: 0.08,
      });
    } else {
      heroLine.style.transform = 'translate3d(0, 0, 0)';
    }
  };
  revealHeroTitle();

  function applySlideText(data) {
    if (slideTariff) slideTariff.textContent = data.tariff;
    if (slideTitle) slideTitle.innerHTML = data.titleHtml;
    if (slideDesc) slideDesc.textContent = data.desc;
    if (flankLeftLabel) flankLeftLabel.textContent = data.leftLabel;
    if (flankLeftValue) flankLeftValue.textContent = data.leftValue;
    if (flankRightLabel) flankRightLabel.textContent = data.rightLabel;
    if (flankRightValue) flankRightValue.textContent = data.rightValue;
    if (heroBookCta) heroBookCta.setAttribute('data-hero-book-service', data.serviceMatch);
  }

  function goToSlide(targetIdx, dir = 1) {
    const normalized = ((targetIdx % SLIDES.length) + SLIDES.length) % SLIDES.length;
    if (normalized === currentSlide || isTransitioning) return;

    isTransitioning = true;
    const nextData = SLIDES[normalized];
    currentSlide = normalized;

    if (heroSection) {
      heroSection.setAttribute('data-variant', nextData.variant);
    }

    variantTabs.forEach((btn, idx) => {
      const active = idx === normalized;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (slideCounter) {
      slideCounter.textContent = `0${normalized + 1} / 0${SLIDES.length}`;
    }

    if (prefersReduced) {
      if (giantFill) giantFill.textContent = nextData.word;
      if (giantStroke) giantStroke.textContent = nextData.word;
      if (productImg) {
        productImg.src = nextData.img;
        productImg.alt = nextData.alt;
      }
      applySlideText(nextData);
      isTransitioning = false;
      return;
    }

    const outClass = dir >= 0 ? 'is-out-next' : 'is-out-prev';
    const inPrepClass = dir >= 0 ? 'is-in-prep-next' : 'is-in-prep-prev';

    giantFill?.classList.add('is-sliding-out');
    giantStroke?.classList.add('is-sliding-out');
    productImg?.classList.add(outClass);
    copyCard?.classList.add('is-fading');
    flankLeft?.classList.add('is-fading');
    flankRight?.classList.add('is-fading');

    window.setTimeout(() => {
      if (giantFill) {
        giantFill.textContent = nextData.word;
        giantFill.classList.remove('is-sliding-out');
        giantFill.classList.add('is-sliding-in-prep');
      }
      if (giantStroke) {
        giantStroke.textContent = nextData.word;
        giantStroke.classList.remove('is-sliding-out');
        giantStroke.classList.add('is-sliding-in-prep');
      }

      if (productImg) {
        productImg.src = nextData.img;
        productImg.alt = nextData.alt;
        productImg.classList.remove(outClass);
        productImg.classList.add(inPrepClass);
      }

      applySlideText(nextData);

      void productImg?.offsetWidth;

      requestAnimationFrame(() => {
        giantFill?.classList.remove('is-sliding-in-prep');
        giantStroke?.classList.remove('is-sliding-in-prep');
        productImg?.classList.remove(inPrepClass);
        copyCard?.classList.remove('is-fading');
        flankLeft?.classList.remove('is-fading');
        flankRight?.classList.remove('is-fading');

        window.setTimeout(() => {
          isTransitioning = false;
        }, 460);
      });
    }, 280);
  }

  variantTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slide);
      if (!Number.isNaN(idx)) {
        goToSlide(idx, idx > currentSlide ? 1 : -1);
      }
    });
  });

  prevBtn?.addEventListener('click', () => goToSlide(currentSlide - 1, -1));
  nextBtn?.addEventListener('click', () => goToSlide(currentSlide + 1, 1));

  window.addEventListener('keydown', (e) => {
    if (!heroSection) return;
    if (document.querySelector('.modal-backdrop.is-open')) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const rect = heroSection.getBoundingClientRect();
    if (rect.bottom < window.innerHeight * 0.25) return;
    if (e.key === 'ArrowRight') {
      goToSlide(currentSlide + 1, 1);
    } else if (e.key === 'ArrowLeft') {
      goToSlide(currentSlide - 1, -1);
    }
  });

  if (heroSection) {
    let pointerStartX = null;
    let pointerStartY = null;

    heroSection.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
    });

    heroSection.addEventListener('pointerup', (e) => {
      if (pointerStartX === null || pointerStartY === null) return;
      const dx = e.clientX - pointerStartX;
      const dy = e.clientY - pointerStartY;
      pointerStartX = null;
      pointerStartY = null;

      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0) goToSlide(currentSlide + 1, 1);
        else goToSlide(currentSlide - 1, -1);
      }
    });
  }

  if (heroSection && productTilt && isFinePointer && !prefersReduced) {
    let targetX = 0;
    let targetY = 0;
    let targetRot = 0;
    let curX = 0;
    let curY = 0;
    let curRot = 0;
    let tiltRaf = null;

    const tickTilt = () => {
      curX += (targetX - curX) * 0.1;
      curY += (targetY - curY) * 0.1;
      curRot += (targetRot - curRot) * 0.1;
      productTilt.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0) rotate(${curRot.toFixed(2)}deg)`;

      if (
        Math.abs(targetX - curX) > 0.08 ||
        Math.abs(targetY - curY) > 0.08 ||
        Math.abs(targetRot - curRot) > 0.04
      ) {
        tiltRaf = requestAnimationFrame(tickTilt);
      } else {
        tiltRaf = null;
      }
    };

    heroSection.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      targetX = nx * 18;
      targetY = ny * 12;
      targetRot = nx * 2.6;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(tickTilt);
    });

    heroSection.addEventListener('pointerleave', () => {
      targetX = 0;
      targetY = 0;
      targetRot = 0;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(tickTilt);
    });
  }

  /* ------------------------------------------------------------------------
     3. LIVE API SERVICE SYNC BETWEEN HORIZONTAL GALLERY, HERO & APP.JS WIZARD
     ------------------------------------------------------------------------ */
  const bookingServiceGrid = document.getElementById('bookingServiceGrid');
  const activeBookingPanel = document.getElementById('activeBookingPanel');
  const bookingSection = document.getElementById('reservar');

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function findLiveServiceOption(matchKey) {
    if (!bookingServiceGrid) return null;
    const key = normalizeText(matchKey);
    const options = Array.from(bookingServiceGrid.querySelectorAll('[data-booking-service]'));
    return (
      options.find((btn) => {
        const name = normalizeText(btn.querySelector('.service-option-name')?.textContent);
        return name.includes(key);
      }) || options[0] || null
    );
  }

  function syncShowcasePanelsFromLiveApi() {
    if (!bookingServiceGrid) return;
    const liveBtns = Array.from(bookingServiceGrid.querySelectorAll('[data-booking-service]'));
    if (liveBtns.length === 0) return;

    const liveCatalog = liveBtns.map((btn) => ({
      id: btn.getAttribute('data-booking-service'),
      name: (btn.querySelector('.service-option-name')?.textContent || '').trim(),
      price: (btn.querySelector('.service-option-price')?.textContent || '').trim(),
      desc: (btn.querySelector('.service-option-sub')?.textContent || '').trim(),
    }));

    document.querySelectorAll('.ritual-panel[data-panel-match]').forEach((panel) => {
      const key = normalizeText(panel.getAttribute('data-panel-match'));
      const matched = liveCatalog.find((s) => normalizeText(s.name).includes(key));
      if (!matched) return;

      const titleEl = panel.querySelector('.ritual-title');
      const priceEl = panel.querySelector('.ritual-price-tag');
      const descEl = panel.querySelector('.ritual-desc');
      const actionBtn = panel.querySelector('.ritual-link');

      if (titleEl && matched.name) titleEl.textContent = matched.name;
      if (priceEl && matched.price) priceEl.textContent = matched.price;
      if (descEl && matched.desc) descEl.textContent = matched.desc;
      if (actionBtn && matched.id) {
        actionBtn.setAttribute('data-select-service', matched.id);
      }
    });

    SLIDES.forEach((slide, idx) => {
      const matched = liveCatalog.find((s) =>
        normalizeText(s.name).includes(normalizeText(slide.serviceMatch))
      );
      if (!matched) return;
      slide.rightValue = `${matched.name.toUpperCase()} · ${matched.price}`;
      slide.tariff = `${matched.name.toUpperCase()} · ${matched.price}`;
      if (idx === currentSlide) {
        if (slideTariff) slideTariff.textContent = slide.tariff;
        if (flankRightValue) flankRightValue.textContent = slide.rightValue;
      }
    });
  }

  if (bookingServiceGrid) {
    const svcObserver = new MutationObserver(syncShowcasePanelsFromLiveApi);
    svcObserver.observe(bookingServiceGrid, { childList: true, subtree: true });
    syncShowcasePanelsFromLiveApi();
  }

  document.addEventListener('click', (e) => {
    const ritualBtn = e.target.closest('[data-showcase-select]');
    if (!ritualBtn) return;

    if (ritualBtn.hasAttribute('data-select-service')) {
      return;
    }

    const key = ritualBtn.getAttribute('data-showcase-select');
    const isLocked = activeBookingPanel && !activeBookingPanel.hidden;
    if (!isLocked) {
      const liveBtn = findLiveServiceOption(key);
      if (liveBtn) liveBtn.click();
    }
    smoothScrollToTarget(bookingSection);
  });

  heroBookCta?.addEventListener('click', (e) => {
    const isLocked = activeBookingPanel && !activeBookingPanel.hidden;
    if (!isLocked) {
      const key = heroBookCta.getAttribute('data-hero-book-service');
      const liveBtn = findLiveServiceOption(key);
      if (liveBtn) {
        e.preventDefault();
        liveBtn.click();
        smoothScrollToTarget(bookingSection);
      }
    }
  });

  /* ------------------------------------------------------------------------
     4. CONTEXTUAL STICKY SCROLL-STORYTELLING (#anatomia)
     ------------------------------------------------------------------------ */
  const storyTrack = document.getElementById('anatomia');
  const storyModel = document.getElementById('storyModel');
  const storyBgWord = document.getElementById('storyBgWord');
  const storyProgressFill = document.getElementById('storyProgressFill');

  if (storyTrack && storyModel && !prefersReduced) {
    const chapters = Array.from(storyTrack.querySelectorAll('.story-chapter'));
    const pins = Array.from(storyTrack.querySelectorAll('.hotspot-pin'));
    const jumpBtns = Array.from(storyTrack.querySelectorAll('[data-jump-chapter]'));

    const CHAPTER_STATES = [
      { word: 'GEOMETRÍA', transform: 'scale(1.16) translate3d(-4%, 8%, 0) rotate(-5deg)' },
      { word: 'TORQUE', transform: 'scale(1.13) translate3d(7%, -1%, 0) rotate(11deg)' },
      { word: 'PRECISIÓN', transform: 'scale(1.04) translate3d(-2%, -5%, 0) rotate(2deg)' },
    ];

    let activeChapter = -1;

    const updateStoryProgress = () => {
      const rect = storyTrack.getBoundingClientRect();
      const maxScroll = Math.max(1, storyTrack.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / maxScroll));

      if (storyProgressFill) {
        storyProgressFill.style.transform = `scaleY(${Math.max(0.08, progress).toFixed(3)})`;
      }

      if (storyBgWord) {
        const shiftX = (0.5 - progress) * 16;
        storyBgWord.style.transform = `translate3d(${shiftX.toFixed(2)}%, 0, 0)`;
      }

      const idx = Math.min(
        CHAPTER_STATES.length - 1,
        Math.floor(progress * CHAPTER_STATES.length)
      );

      if (idx !== activeChapter) {
        activeChapter = idx;
        storyModel.style.transform = CHAPTER_STATES[idx].transform;
        if (storyBgWord) storyBgWord.textContent = CHAPTER_STATES[idx].word;
        chapters.forEach((el, i) => el.classList.toggle('is-active', i === idx));
        pins.forEach((el, i) => el.classList.toggle('is-active', i === idx));
        jumpBtns.forEach((el, i) => el.classList.toggle('is-active', i === idx));
      }
    };

    jumpBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.jumpChapter) || 0;
        const maxScroll = Math.max(1, storyTrack.offsetHeight - window.innerHeight);
        const trackTop = window.scrollY + storyTrack.getBoundingClientRect().top;
        const targetY = trackTop + ((idx + 0.35) / CHAPTER_STATES.length) * maxScroll;

        if (lenis) lenis.scrollTo(targetY, { duration: 1.05 });
        else window.scrollTo({ top: targetY, behavior: 'smooth' });
      });
    });

    let storyTicking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (!storyTicking) {
          storyTicking = true;
          requestAnimationFrame(() => {
            storyTicking = false;
            updateStoryProgress();
          });
        }
      },
      { passive: true }
    );
    updateStoryProgress();
  }

  /* ------------------------------------------------------------------------
     5. GSAP SCROLLTRIGGER: HORIZONTAL PINNED GALLERY & DYNAMIC SYNC
     ------------------------------------------------------------------------ */
  if (hasGSAP && !prefersReduced) {
    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;

    const mm = gsap.matchMedia();

    mm.add('(min-width: 1024px)', () => {
      const gallerySection = document.getElementById('rituales');
      const pinWrap = gallerySection?.querySelector('.h-gallery__pin');
      const track = document.getElementById('horizontalTrack');

      if (pinWrap && track) {
        const getScrollDistance = () =>
          -Math.max(0, track.scrollWidth - window.innerWidth);

        const horizontalTween = gsap.to(track, {
          x: getScrollDistance,
          ease: 'none',
          scrollTrigger: {
            trigger: pinWrap,
            start: 'top top',
            end: () => `+=${Math.abs(getScrollDistance())}`,
            pin: true,
            scrub: 0.65,
            invalidateOnRefresh: true,
          },
        });

        gsap.utils.toArray('.ritual-panel').forEach((panel, idx) => {
          if (idx === 0) return;
          const body = panel.querySelector('.ritual-panel__body');
          if (!body) return;
          gsap.from(body, {
            y: 24,
            opacity: 0.4,
            duration: 0.6,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: panel,
              containerAnimation: horizontalTween,
              start: 'left 88%',
            },
          });
        });
      }
    });

    ScrollTrigger.sort();
    ScrollTrigger.refresh();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => ScrollTrigger.refresh());
    }

    const mainEl = document.getElementById('atelierMain');
    if (mainEl && 'ResizeObserver' in window) {
      let lastH = mainEl.offsetHeight;
      let refreshTimer = null;
      const ro = new ResizeObserver(() => {
        const nextH = mainEl.offsetHeight;
        if (Math.abs(nextH - lastH) < 12) return;
        lastH = nextH;
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => {
          ScrollTrigger.refresh();
        }, 180);
      });
      ro.observe(mainEl);
    }
  }

  /* ------------------------------------------------------------------------
     6. TOP PROGRESS BAR & ACTIVE SECTION NAV PILL
     ------------------------------------------------------------------------ */
  const progressBar = document.getElementById('scrollProgressBar');
  const navLinks = Array.from(document.querySelectorAll('[data-nav-link]'));
  const observedSections = ['escenario', 'anatomia', 'rituales', 'campanas', 'reservar']
    .map((id) => document.getElementById(id))
    .filter(Boolean);

  let chromeTicking = false;
  const updateChrome = () => {
    chromeTicking = false;
    const sy = window.scrollY || window.pageYOffset;

    if (progressBar) {
      const docMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, sy / docMax));
      progressBar.style.transform = `scaleX(${p.toFixed(4)})`;
    }

    const probeY = window.innerHeight * 0.36;
    let currentId = 'escenario';
    for (const sec of observedSections) {
      if (sec.hidden) continue;
      const r = sec.getBoundingClientRect();
      if (r.top <= probeY) currentId = sec.id;
    }
    navLinks.forEach((link) => {
      link.classList.toggle('is-active', link.dataset.navLink === currentId);
    });
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!chromeTicking) {
        chromeTicking = true;
        requestAnimationFrame(updateChrome);
      }
    },
    { passive: true }
  );
  updateChrome();

  /* ------------------------------------------------------------------------
     7. MAGNETIC CTAS (Desktop Fine Pointer)
     ------------------------------------------------------------------------ */
  if (isFinePointer && !prefersReduced) {
    document.querySelectorAll('[data-magnetic]').forEach((wrap) => {
      const strength = Number(wrap.getAttribute('data-magnetic')) || 0.24;
      wrap.style.transition = 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';

      wrap.addEventListener('pointermove', (e) => {
        const r = wrap.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * strength;
        const dy = (e.clientY - (r.top + r.height / 2)) * strength;
        wrap.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      });

      wrap.addEventListener('pointerleave', () => {
        wrap.style.transform = 'translate3d(0, 0, 0)';
      });
    });
  }
})();
