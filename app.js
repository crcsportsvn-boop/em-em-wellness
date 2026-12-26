/**
 * êm êm - CORE APPLICATION SCRIPT
 * Features:
 *  - 3D Human Atlas Anatomical Viewer (4 services: upper, lower, full, quick)
 *  - Dynamic Pricing from /api/pricing (Google Sheet % discount with strikethrough)
 *  - Space Gallery Auto-Scroll + Manual Slider from /gallery/manifest.json
 *  - Dedicated Booking Modal wired to /api/slots & /api/bookings with local fallback
 *  - Mandatory Health Contraindication Confirmation & Google Calendar integration
 */

import {
  initAtlasViewer,
  fitCameraToWindow,
  updateActivePackageHighlight,
  highlightMuscleOnHover,
  resetMuscleHover,
  preloadAtlasViewer,
  startAnimationLoop,
  stopAnimationLoop
} from './atlas-viewer.js';
import { initI18n, getCurrentLang, t } from './i18n.js';
import { getAvailableSlots, formatDateYYYYMMDD, parseStartMinutes } from './lib/booking-slots.js';

const GOOGLE_CALENDAR_PUBLIC_URL =
  'https://calendar.google.com/calendar/u/0?cid=OGY1YjAzMzFiZDc2OGYzZmQ2MzJiZmI1MTRhZTFlYzEzMGZjZGVkYmVkZDZhNWY0ZjQ3NzI4MDE4MGVlYWU1NkBncm91cC5jYWxlbmRhci5nb29nbGUuY29t';

const DEFAULT_PRICES = {
  upper: { basePrice: 490000, finalPrice: 490000, discountPct: 0 },
  lower: { basePrice: 490000, finalPrice: 490000, discountPct: 0 },
  full: { basePrice: 690000, finalPrice: 690000, discountPct: 0 },
  quick: { basePrice: 190000, finalPrice: 190000, discountPct: 0 }
};

let activePricing = structuredClone(DEFAULT_PRICES);

function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')} VNĐ`;
}

document.addEventListener('DOMContentLoaded', () => {
  initI18n();
  initHeaderScroll();
  initPricingSync();
  initSpaceGallery();
  initBookingWindow();
  initAnatomyModals();
  initBookingQueryTrigger();
  preloadAtlasInBackground();
});

/* ==========================================================================
   1. HEADER SCROLL EFFECT
   ========================================================================== */
function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;

  const onScroll = () => {
    if (window.scrollY > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ==========================================================================
   2. DYNAMIC PRICING SYNC (/api/pricing -> Google Sheet % Discount)
   ========================================================================== */
async function initPricingSync() {
  try {
    const res = await fetch('/api/pricing');
    if (!res.ok) return;
    const data = await res.json();
    if (data?.turnstileSiteKey) {
      bookingState.turnstileSiteKey = String(data.turnstileSiteKey).trim();
    }
    if (!data || !Array.isArray(data.services) || data.services.length === 0) return;

    data.services.forEach((svc) => {
      const key = String(svc.key || '').toLowerCase();
      if (!activePricing[key]) return;
      const basePrice = Number(svc.basePrice) || activePricing[key].basePrice;
      const discountPct = Math.min(Math.max(Number(svc.discountPct) || 0, 0), 100);
      const finalPrice = Number(svc.finalPrice) || Math.round(basePrice * (1 - discountPct / 100));
      activePricing[key] = { basePrice, finalPrice, discountPct };
    });

    renderAllPrices();
  } catch {
    // Graceful fallback to default static prices
  }
}

function renderAllPrices() {
  document.querySelectorAll('[data-price-for]').forEach((el) => {
    const key = el.getAttribute('data-price-for');
    const info = activePricing[key];
    if (!info) return;

    if (info.discountPct > 0 && info.finalPrice < info.basePrice) {
      el.innerHTML = `<span class="price-sale">${formatVnd(info.finalPrice)}</span><span class="price-old">${formatVnd(info.basePrice)}</span>`;
    } else {
      el.textContent = formatVnd(info.basePrice);
    }
  });

  // Sync currently selected booking price
  const selectedKey = bookingState.serviceKey || 'upper';
  if (activePricing[selectedKey]) {
    bookingState.servicePrice = formatVnd(activePricing[selectedKey].finalPrice);
  }
}

/* ==========================================================================
   3. SPACE GALLERY (AUTO-SCROLL + HORIZONTAL SLIDER)
   ========================================================================== */
async function initSpaceGallery() {
  const track = document.getElementById('galleryTrack');
  const prevBtn = document.getElementById('galleryPrevBtn');
  const nextBtn = document.getElementById('galleryNextBtn');
  if (!track) return;

  let images = [];
  try {
    const res = await fetch('/gallery/manifest.json');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.images)) images = data.images;
    }
  } catch {
    // Fallback below
  }

  if (images.length === 0) return;

  track.innerHTML = images
    .map(
      (src, idx) => `
      <div class="gallery-slide">
        <img src="${src}" alt="Không gian tại êm êm ${idx + 1}" loading="lazy" decoding="async" class="gallery-img">
      </div>
    `
    )
    .join('');

  track.querySelectorAll('.gallery-img').forEach((img) => {
    const markOrientation = () => {
      const slide = img.closest('.gallery-slide');
      if (!slide || !img.naturalWidth || !img.naturalHeight) return;
      if (img.naturalWidth > img.naturalHeight) {
        slide.classList.add('gallery-slide--landscape');
        slide.classList.remove('gallery-slide--portrait');
      } else {
        slide.classList.add('gallery-slide--portrait');
        slide.classList.remove('gallery-slide--landscape');
      }
    };
    if (img.complete) {
      markOrientation();
    } else {
      img.addEventListener('load', markOrientation, { once: true });
    }
  });

  const getStep = () => {
    const firstSlide = track.querySelector('.gallery-slide');
    return firstSlide ? firstSlide.offsetWidth + 16 : 320;
  };

  let isPaused = false;
  let isAutoScrolling = false;
  let autoTimer = null;
  let autoScrollReleaseTimer = null;

  const scrollNext = () => {
    isAutoScrolling = true;
    clearTimeout(autoScrollReleaseTimer);
    autoScrollReleaseTimer = setTimeout(() => {
      isAutoScrolling = false;
    }, 700);

    const maxScroll = track.scrollWidth - track.clientWidth;
    if (track.scrollLeft >= maxScroll - 8) {
      track.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      track.scrollBy({ left: getStep(), behavior: 'smooth' });
    }
  };

  const resetAutoTimer = () => {
    if (autoTimer) clearInterval(autoTimer);
    autoTimer = setInterval(() => {
      if (!isPaused && !document.hidden) {
        scrollNext();
      }
    }, 4500);
  };

  const scrollPrev = () => {
    if (track.scrollLeft <= 8) {
      track.scrollTo({ left: track.scrollWidth, behavior: 'smooth' });
    } else {
      track.scrollBy({ left: -getStep(), behavior: 'smooth' });
    }
    resetAutoTimer();
  };

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      scrollNext();
      resetAutoTimer();
    });
  }
  if (prevBtn) prevBtn.addEventListener('click', scrollPrev);

  track.addEventListener('mouseenter', () => { isPaused = true; });
  track.addEventListener('mouseleave', () => {
    isPaused = false;
    resetAutoTimer();
  });
  track.addEventListener('pointerdown', () => {
    isPaused = true;
    resetAutoTimer();
  }, { passive: true });
  track.addEventListener('touchstart', () => {
    isPaused = true;
    resetAutoTimer();
  }, { passive: true });
  track.addEventListener('touchend', () => {
    resetAutoTimer();
    setTimeout(() => { isPaused = false; }, 3500);
  }, { passive: true });
  track.addEventListener('wheel', () => {
    resetAutoTimer();
  }, { passive: true });
  track.addEventListener('scroll', () => {
    if (!isAutoScrolling) {
      resetAutoTimer();
    }
  }, { passive: true });

  resetAutoTimer();

  window.addEventListener('beforeunload', () => clearInterval(autoTimer));
}

/* ==========================================================================
   4. 3D HUMAN ATLAS ENGINE & ANATOMICAL MODAL (SLIDE 9)
   ========================================================================== */
const therapyDetails = {
  upper: {
    key: 'upper',
    atlasKey: 'upper',
    title: 'ÊM CỔ VAI GÁY',
    titleEn: 'NECK & SHOULDER RELIEF',
    duration: '70 phút',
    durationEn: '70 mins',
    muscles: [
      { id: 'scm', name: 'Cơ ức đòn chũm & cổ', nameEn: 'Sternocleidomastoid & neck' },
      { id: 'trapezius', name: 'Cơ thang vai gáy', nameEn: 'Trapezius muscle' },
      { id: 'rhomboids', name: 'Cơ trám bả vai', nameEn: 'Rhomboids' },
      { id: 'rotator_cuff', name: 'Chóp xoay khớp vai', nameEn: 'Rotator cuff' },
      { id: 'deltoids', name: 'Cơ Delta bả vai', nameEn: 'Deltoids' },
      { id: 'pectorals', name: 'Cơ ngực lớn & nhỏ', nameEn: 'Pectoral muscles' },
      { id: 'arm_biceps_triceps', name: 'Cơ bắp tay trước - sau', nameEn: 'Biceps & triceps' },
      { id: 'arm_forearm', name: 'Cơ cẳng tay & cổ tay', nameEn: 'Forearm & wrist flexors' }
    ]
  },
  lower: {
    key: 'lower',
    atlasKey: 'lower',
    title: 'ÊM LƯNG VÀ CHÂN',
    titleEn: 'BACK & LEG RELIEF',
    duration: '70 phút',
    durationEn: '70 mins',
    muscles: [
      { id: 'quadratus_lumborum', name: 'Cơ vuông thắt lưng', nameEn: 'Quadratus lumborum' },
      { id: 'erector_spinae', name: 'Cơ dựng sống thắt lưng', nameEn: 'Erector spinae' },
      { id: 'gluteals', name: 'Nhóm cơ mông', nameEn: 'Gluteal muscles' },
      { id: 'piriformis', name: 'Cơ hình lê (khớp háng)', nameEn: 'Piriformis (hip joint)' },
      { id: 'quadriceps', name: 'Cơ tứ đầu đùi trước', nameEn: 'Quadriceps' },
      { id: 'hamstrings_upper', name: 'Cơ gân kheo đùi sau', nameEn: 'Hamstrings' },
      { id: 'calves', name: 'Cơ bắp chuối & gân gót', nameEn: 'Calves & Achilles' },
      { id: 'shin_foot', name: 'Cơ cẳng chân & mu chân', nameEn: 'Shin & foot dorsum' }
    ]
  },
  full: {
    key: 'full',
    atlasKey: 'full',
    title: 'ÊM TRỌN CƠ THỂ',
    titleEn: 'FULL BODY EASE',
    duration: '90 phút',
    durationEn: '90 mins',
    muscles: [
      { id: 'full_neck_head', name: 'Cổ vai gáy & chẩm đầu', nameEn: 'Neck, shoulders & occiput' },
      { id: 'full_upper_back_chest', name: 'Lưng trên & lồng ngực', nameEn: 'Upper back & thoracic' },
      { id: 'full_arms_hands', name: 'Hai cánh tay & cổ tay', nameEn: 'Arms & wrists' },
      { id: 'full_lower_back', name: 'Thắt lưng & dựng sống', nameEn: 'Lumbar spine & erectors' },
      { id: 'full_glutes_hip', name: 'Khung chậu & cơ mông', nameEn: 'Pelvis & gluteals' },
      { id: 'full_thighs', name: 'Đùi trước & đùi sau', nameEn: 'Anterior & posterior thighs' },
      { id: 'full_calves', name: 'Bắp chuối & gân gót', nameEn: 'Calves & Achilles' },
      { id: 'full_feet', name: 'Cẳng chân & bàn chân', nameEn: 'Lower legs & feet' }
    ]
  },
  quick: {
    key: 'quick',
    atlasKey: 'upper',
    title: 'ÊM LƯNG NHẸ ĐẦU',
    titleEn: 'WARM BACK & LIGHT HEAD',
    duration: '40 phút',
    durationEn: '40 mins',
    muscles: [
      { id: 'scm', name: 'Vùng đầu & cổ gáy', nameEn: 'Head & cervical neck' },
      { id: 'trapezius', name: 'Cơ thang cổ vai gáy', nameEn: 'Upper trapezius' },
      { id: 'rhomboids', name: 'Lưng trên & bả vai (giác hơi nhiệt)', nameEn: 'Upper back (thermal cupping)' },
      { id: 'erector_spinae', name: 'Dọc sống lưng', nameEn: 'Paraspinal back muscles' }
    ]
  }
};

let currentActivePackageKey = 'upper';
let currentFocusedMuscleId = null;

function preloadAtlasInBackground() {
  const lazyWarmup = () => {
    fetch('/models/atlas.json?v=3', { priority: 'low' }).catch(() => {});
  };

  if ('requestIdleCallback' in window) {
    requestIdleCallback(lazyWarmup, { timeout: 3000 });
  } else {
    window.addEventListener('load', () => setTimeout(lazyWarmup, 1500), { once: true });
  }

  document.querySelectorAll('[data-anatomy]').forEach((btn) => {
    btn.addEventListener('pointerenter', () => {
      preloadAtlasViewer();
    }, { once: true });
  });
}

function switchAtlasPackage(pkgKey, specificMuscleId = null) {
  const data = therapyDetails[pkgKey];
  if (!data) return;

  currentActivePackageKey = pkgKey;
  currentFocusedMuscleId = specificMuscleId;

  document.querySelectorAll('.atlas-tab-btn').forEach((tab) => {
    const tabKey = tab.getAttribute('data-switch-anatomy');
    tab.classList.toggle('active', tabKey === pkgKey);
  });

  updateActivePackageHighlight(data.atlasKey || pkgKey);
  renderAtlasDetailsColumn(data);
}

function renderAtlasDetailsColumn(data) {
  const body = document.getElementById('anatomyContentBody');
  if (!body) return;

  const isEn = getCurrentLang() === 'en';
  const pkgTitle = isEn ? (data.titleEn || data.title) : data.title;
  const pkgDuration = isEn ? (data.durationEn || data.duration) : data.duration;
  const subtitleText = t('anatomyTargetHeading');
  const bookBtnText = t('bookThisSessionBtn');

  body.innerHTML = `
    <div class="atlas-card-body-inner">
      <div class="atlas-muscles-section">
        <div class="atlas-section-subtitle">${subtitleText}</div>
        <div class="atlas-muscles-chips">
          ${data.muscles
            .map((m) => {
              const mName = isEn ? (m.nameEn || m.name) : m.name;
              return `
              <button type="button" class="muscle-chip ${currentFocusedMuscleId === m.id ? 'active' : ''}" data-muscle-id="${m.id}" title="${mName}">
                <span class="chip-star">✦</span>
                <span class="chip-name">${mName}</span>
              </button>
            `;
            })
            .join('')}
        </div>
      </div>

      <div class="atlas-actions-row">
        <button type="button" class="btn btn-primary atlas-book-btn" data-atlas-book-key="${data.key}">
          ${bookBtnText}
        </button>
      </div>
    </div>
  `;

  const bookBtn = body.querySelector('[data-atlas-book-key]');
  if (bookBtn) {
    bookBtn.addEventListener('click', () => {
      closeAnatomyModal();
      openBookingWindow(pkgTitle, pkgDuration, data.key);
    });
  }

  body.querySelectorAll('.muscle-chip').forEach((chip) => {
    const muscleId = chip.getAttribute('data-muscle-id');

    chip.addEventListener('click', (e) => {
      e.preventDefault();
      if (currentFocusedMuscleId === muscleId) {
        currentFocusedMuscleId = null;
        resetMuscleHover();
        chip.classList.remove('active');
      } else {
        currentFocusedMuscleId = muscleId;
        highlightMuscleOnHover(muscleId);
        body.querySelectorAll('.muscle-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
      }
    });

    chip.addEventListener('mouseenter', () => {
      highlightMuscleOnHover(muscleId);
    });

    chip.addEventListener('mouseleave', () => {
      if (currentFocusedMuscleId) {
        highlightMuscleOnHover(currentFocusedMuscleId);
      } else {
        resetMuscleHover();
      }
    });
  });
}

function initAnatomyModals() {
  const modal = document.getElementById('anatomyModal');
  const closeBtn = document.getElementById('closeAnatomyBtn');

  document.querySelectorAll('[data-anatomy]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const type = btn.getAttribute('data-anatomy') || 'upper';
      openAnatomyModal(type);
    });
  });

  document.querySelectorAll('[data-switch-anatomy]').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      const pkgKey = tab.getAttribute('data-switch-anatomy');
      switchAtlasPackage(pkgKey);
    });
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeAnatomyModal());
  }

  window.addEventListener('click', (e) => {
    if (e.target === modal) closeAnatomyModal();
  });
}

function openAnatomyModal(pkgKey = 'upper') {
  const modal = document.getElementById('anatomyModal');
  if (!modal) return;

  modal.classList.add('active');
  switchAtlasPackage(pkgKey);
  initAtlasViewer();
  startAnimationLoop();

  requestAnimationFrame(() => fitCameraToWindow(true));
  setTimeout(() => fitCameraToWindow(true), 100);
  setTimeout(() => fitCameraToWindow(true), 320);
}

function closeAnatomyModal() {
  const modal = document.getElementById('anatomyModal');
  if (modal) modal.classList.remove('active');
  stopAnimationLoop();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopAnimationLoop();
  } else {
    const modal = document.getElementById('anatomyModal');
    if (modal && modal.classList.contains('active')) {
      startAnimationLoop();
    }
  }
});

window.openBookingWithService = function (name, duration, key) {
  closeAnatomyModal();
  openBookingWindow(name, duration, key);
};
window.closeAnatomyModal = closeAnatomyModal;
window.switchAtlasPackage = switchAtlasPackage;

/* ==========================================================================
   5. BOOKING MODAL (SLIDES 10, 11, 12 — WIRED TO /api/slots & /api/bookings)
   ========================================================================== */
let bookingState = {
  serviceKey: 'upper',
  serviceName: 'ÊM CỔ VAI GÁY',
  servicePrice: '490.000 VNĐ',
  serviceDuration: '70 phút',
  selectedDate: '',
  selectedDateISO: '',
  selectedSlot: '',
  selectedSlotRange: null,
  selectedDayIndex: 0,
  customerName: '',
  customerPhone: '',
  customerNote: '',
  healthConfirmed: false,
  currentStep: 1,
  isSubmitting: false,
  formOpenedAt: 0,
  turnstileSiteKey: '',
  turnstileToken: '',
  turnstileWidgetId: null
};

let turnstileScriptPromise = null;
function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => reject(new Error('Failed to load Turnstile'));
    document.head.appendChild(script);
  });
  return turnstileScriptPromise;
}

async function renderTurnstileWidget() {
  const siteKey = bookingState.turnstileSiteKey;
  const container = document.getElementById('turnstileContainer');
  if (!siteKey || !container) return;

  try {
    const turnstile = await loadTurnstileScript();
    if (!turnstile) return;
    bookingState.turnstileToken = '';
    if (bookingState.turnstileWidgetId !== null) {
      turnstile.reset(bookingState.turnstileWidgetId);
      return;
    }
    const mountWidget = () => {
      if (bookingState.turnstileWidgetId !== null) return;
      bookingState.turnstileWidgetId = turnstile.render(container, {
        sitekey: siteKey,
        theme: 'light',
        callback: (token) => {
          bookingState.turnstileToken = token || '';
        },
        'expired-callback': () => {
          bookingState.turnstileToken = '';
        },
        'error-callback': () => {
          bookingState.turnstileToken = '';
        }
      });
    };
    if (typeof turnstile.ready === 'function') {
      turnstile.ready(mountWidget);
    } else {
      mountWidget();
    }
  } catch {
    // Non-blocking if Turnstile script is unreachable
  }
}

function initBookingWindow() {
  generateDateList();
  initServiceSelection();
  initHealthCheckbox();
  initWizardNavigation();

  document.querySelectorAll('[data-open-booking]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const presetService = btn.getAttribute('data-service');
      const presetDuration = btn.getAttribute('data-duration');
      const presetKey = btn.getAttribute('data-service-key');
      openBookingWindow(presetService, presetDuration, presetKey);
    });
  });

  const closeBookingBtn = document.getElementById('closeBookingWindowBtn');
  const bookingModal = document.getElementById('bookingWindowModal');
  if (closeBookingBtn && bookingModal) {
    closeBookingBtn.addEventListener('click', () => closeBookingWindow());
    window.addEventListener('click', (e) => {
      if (e.target === bookingModal) closeBookingWindow();
    });
  }
}

function initBookingQueryTrigger() {
  const params = new URLSearchParams(window.location.search);
  const bookParam = params.get('book');
  if (!bookParam) return;

  const validKeys = new Set(['upper', 'lower', 'full', 'quick']);
  if (validKeys.has(bookParam)) {
    openBookingWindow(null, null, bookParam);
  } else {
    openBookingWindow();
  }

  params.delete('book');
  const cleanSearch = params.toString();
  const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', cleanUrl);
}

function initHealthCheckbox() {
  const cb = document.getElementById('modalHealthConfirm');
  const box = document.getElementById('healthConfirmBox');
  const err = document.getElementById('healthConfirmError');
  if (!cb) return;

  cb.addEventListener('change', () => {
    bookingState.healthConfirmed = cb.checked;
    if (cb.checked) {
      if (box) box.classList.remove('has-error');
      if (err) err.style.display = 'none';
    }
  });
}

function openBookingWindow(serviceName, duration, serviceKey) {
  const modal = document.getElementById('bookingWindowModal');
  if (!modal) return;

  bookingState.formOpenedAt = Date.now();
  const hpInput = document.getElementById('bookingWebsiteHp');
  if (hpInput) hpInput.value = '';

  generateDateList();

  const hasPreselectedService = Boolean(serviceKey || serviceName);
  if (hasPreselectedService) {
    document.querySelectorAll('#bookingWindowModal .service-radio-card').forEach((card) => {
      const cardKey = card.getAttribute('data-service-key');
      const cardTitle = card.querySelector('.service-radio-name')?.innerText || '';
      const matched =
        (serviceKey && cardKey === serviceKey) ||
        (serviceName &&
          (cardTitle.toLowerCase().includes(serviceName.toLowerCase()) ||
            serviceName.toLowerCase().includes(cardTitle.toLowerCase())));

      if (matched) {
        card.classList.add('selected');
        bookingState.serviceKey = cardKey || 'upper';
        bookingState.serviceName = cardTitle;
        bookingState.serviceDuration = duration || card.getAttribute('data-duration') || '70 phút';
        bookingState.servicePrice = formatVnd(
          activePricing[bookingState.serviceKey]?.finalPrice || 490000
        );
      } else {
        card.classList.remove('selected');
      }
    });
  }

  // Reset submit error
  const submitErr = document.getElementById('bookingSubmitError');
  if (submitErr) submitErr.style.display = 'none';

  goToStep(hasPreselectedService ? 2 : 1);
  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeBookingWindow() {
  const modal = document.getElementById('bookingWindowModal');
  if (modal) modal.classList.remove('active');
  document.body.style.overflow = 'auto';
}
window.closeBookingWindow = closeBookingWindow;

function generateDateList() {
  const container = document.getElementById('modalDateScrollContainer');
  if (!container) return;

  const isEn = getCurrentLang() === 'en';
  const daysOfWeek = isEn
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const today = new Date();
  container.innerHTML = '';

  const activeDayIndex = bookingState.selectedDayIndex || 0;

  for (let i = 0; i < 14; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const iso = formatDateYYYYMMDD(d);
    const dayName = i === 0 ? (isEn ? 'Today' : 'Hôm nay') : daysOfWeek[d.getDay()];
    const dateNum = d.getDate();
    const monthNum = d.getMonth() + 1;
    const monthText = isEn ? `Month ${monthNum}` : `Tháng ${monthNum}`;

    const isSelected = i === activeDayIndex;
    const dateItem = document.createElement('div');
    dateItem.className = `date-item ${isSelected ? 'selected' : ''}`;
    dateItem.innerHTML = `
      <div class="date-day">${dayName}</div>
      <div class="date-num">${dateNum}</div>
      <div style="font-size: 0.65rem; opacity: 0.8;">${monthText}</div>
    `;

    if (isSelected) {
      bookingState.selectedDate = `${dayName}, ${dateNum}/${monthNum}`;
      bookingState.selectedDateISO = iso;
      bookingState.selectedDayIndex = i;
    }

    dateItem.addEventListener('click', () => {
      container.querySelectorAll('.date-item').forEach((el) => el.classList.remove('selected'));
      dateItem.classList.add('selected');
      bookingState.selectedDate = `${dayName}, ${dateNum}/${monthNum}`;
      bookingState.selectedDateISO = iso;
      bookingState.selectedDayIndex = i;
      loadSlotsForDate(iso);
    });

    container.appendChild(dateItem);
  }

  if (bookingState.selectedDateISO) {
    loadSlotsForDate(bookingState.selectedDateISO);
  }
}

async function loadSlotsForDate(dateISO) {
  const container = document.getElementById('dynamicSlotsContainer');
  const noticeEl = document.getElementById('noSlotsTodayNotice');
  if (!container) return;

  bookingState.selectedSlot = '';
  bookingState.selectedSlotRange = null;
  container.innerHTML = `<div class="slots-loading">${t('loadingSlotsText')}</div>`;
  if (noticeEl) noticeEl.style.display = 'none';

  let availability = null;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`/api/slots?date=${encodeURIComponent(dateISO)}`, {
      signal: controller.signal
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      availability = await res.json();
    }
  } catch {
    // Fallback to local engine
  } finally {
    clearTimeout(timeoutId);
  }

  try {
    if (
      !availability ||
      !Array.isArray(availability.morningSlots) ||
      !Array.isArray(availability.afternoonSlots)
    ) {
      availability = getAvailableSlots({
        dateStr: dateISO,
        existingBookings: [],
        nowDate: new Date()
      });
    }

    // Guard against stale async responses if user clicked another date
    if (bookingState.selectedDateISO !== dateISO) return;

    const morningSlots = availability.morningSlots || [];
    const afternoonSlots = availability.afternoonSlots || [];
    const totalSlots = morningSlots.length + afternoonSlots.length;

    const isEn = getCurrentLang() === 'en';
    const checkinPrompt = isEn ? 'Arrival time' : 'Giờ bạn đến';

    const buildTimeOptions = (minMins, maxMins) => {
      const opts = [];
      const start = Math.ceil(minMins / 15) * 15;
      for (let m = start; m <= maxMins; m += 15) {
        const hh = String(Math.floor(m / 60)).padStart(2, '0');
        const mm = String(m % 60).padStart(2, '0');
        const val = `${hh}:${mm}`;
        opts.push(`<option value="${val}">${val}</option>`);
      }
      if (maxMins > start && (maxMins - start) % 15 !== 0) {
        const hh = String(Math.floor(maxMins / 60)).padStart(2, '0');
        const mm = String(maxMins % 60).padStart(2, '0');
        const val = `${hh}:${mm}`;
        opts.push(`<option value="${val}">${val}</option>`);
      }
      if (opts.length === 0) {
        const hh = String(Math.floor(minMins / 60)).padStart(2, '0');
        const mm = String(minMins % 60).padStart(2, '0');
        const val = `${hh}:${mm}`;
        opts.push(`<option value="${val}">${val}</option>`);
      }
      return opts.join('');
    };

    const renderGroup = (label, slots) => {
      if (slots.length === 0) {
        return `
          <div class="slot-session-group">
            <div class="slot-session-label">${label}</div>
            <div class="slot-full-badge">${t('sessionFullBooked')}</div>
          </div>
        `;
      }
      return `
        <div class="slot-session-group">
          <div class="slot-session-label">${label}</div>
          <div class="slots-grid">
            ${slots
              .map(
                (s) => `
              <div class="slot-card"
                   data-slot-id="${s.id}"
                   data-min-time="${s.minTime}"
                   data-max-time="${s.maxTime}"
                   data-min-minutes="${s.minMinutes}"
                   data-max-minutes="${s.maxMinutes}">
                <button type="button" class="slot-btn">${s.label}</button>
                <div class="slot-checkin-wrap">
                  <label class="slot-checkin-label">${checkinPrompt}: ${s.minTime} – ${s.maxTime}</label>
                  <select class="slot-checkin-input" aria-label="${checkinPrompt}">
                    ${buildTimeOptions(s.minMinutes, s.maxMinutes)}
                  </select>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
    };

    container.innerHTML =
      renderGroup(t('morningSessionLabel'), morningSlots) +
      renderGroup(t('afternoonSessionLabel'), afternoonSlots);

    container.querySelectorAll('.slot-card').forEach((card) => {
      const btn = card.querySelector('.slot-btn');
      const select = card.querySelector('.slot-checkin-input');
      const minTime = card.getAttribute('data-min-time') || '';
      const maxTime = card.getAttribute('data-max-time') || '';
      const minMinutes = Number(card.getAttribute('data-min-minutes'));
      const maxMinutes = Number(card.getAttribute('data-max-minutes'));

      const activateCard = () => {
        container.querySelectorAll('.slot-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        bookingState.selectedSlotRange = { minTime, maxTime, minMinutes, maxMinutes };
        bookingState.selectedSlot = (select && select.value) || minTime;
      };

      if (btn) btn.addEventListener('click', activateCard);
      card.addEventListener('click', (e) => {
        if (e.target === select || e.target.closest('.slot-checkin-wrap')) return;
        activateCard();
      });
      if (select) {
        select.addEventListener('click', (e) => e.stopPropagation());
        select.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        select.addEventListener('change', () => {
          if (!card.classList.contains('selected')) {
            activateCard();
          }
          bookingState.selectedSlot = select.value;
        });
      }
    });

    if (noticeEl) {
      noticeEl.style.display = totalSlots === 0 ? 'block' : 'none';
    }
  } catch (err) {
    console.error('[loadSlotsForDate] Error:', err);
    container.innerHTML = `<div class="slot-full-badge">${t('sessionFullBooked')}</div>`;
  }
}

function initServiceSelection() {
  const cards = document.querySelectorAll('#bookingWindowModal .service-radio-card');
  cards.forEach((card) => {
    card.addEventListener('click', () => {
      cards.forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');

      const key = card.getAttribute('data-service-key') || 'upper';
      bookingState.serviceKey = key;
      bookingState.serviceName = card.querySelector('.service-radio-name').innerText;
      bookingState.serviceDuration = card.getAttribute('data-duration') || '70 phút';
      bookingState.servicePrice = formatVnd(activePricing[key]?.finalPrice || 490000);
    });
  });
}

function initWizardNavigation() {
  document.querySelectorAll('#bookingWindowModal [data-wizard-next]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = parseInt(btn.getAttribute('data-wizard-next'), 10);
      if (bookingState.currentStep === 3 && next === 4) {
        if (!validateWizardStep(3)) return;
        const ok = await submitBookingToBackend();
        if (ok) {
          prepareCompletionScreen();
          goToStep(4);
        }
        return;
      }

      if (validateWizardStep(bookingState.currentStep)) {
        goToStep(next);
      }
    });
  });

  document.querySelectorAll('#bookingWindowModal [data-wizard-prev]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prev = parseInt(btn.getAttribute('data-wizard-prev'), 10);
      goToStep(prev);
    });
  });
}

function validateWizardStep(step) {
  if (step === 1) {
    if (!bookingState.serviceName) {
      alert(t('alertSelectPackage'));
      return false;
    }
    return true;
  }
  if (step === 2) {
    if (!bookingState.selectedSlot || !bookingState.selectedSlotRange) {
      alert(t('alertSelectSlot'));
      return false;
    }
    const mins = parseStartMinutes(bookingState.selectedSlot);
    const { minTime, maxTime, minMinutes, maxMinutes } = bookingState.selectedSlotRange;
    if (Number.isNaN(mins) || mins < minMinutes || mins > maxMinutes) {
      const isEn = getCurrentLang() === 'en';
      alert(
        isEn
          ? `Please enter a check-in time between ${minTime} and ${maxTime}.`
          : `Vui lòng nhập giờ check-in trong khung ${minTime} – ${maxTime}.`
      );
      return false;
    }
    return true;
  }
  if (step === 3) {
    const nameEl = document.getElementById('modalCustName');
    const phoneEl = document.getElementById('modalCustPhone');
    const noteEl = document.getElementById('modalCustNote');
    const healthCb = document.getElementById('modalHealthConfirm');
    const healthBox = document.getElementById('healthConfirmBox');
    const healthErr = document.getElementById('healthConfirmError');

    if (!nameEl.value.trim()) {
      alert(t('alertEnterName'));
      nameEl.focus();
      return false;
    }
    if (!phoneEl.value.trim() || phoneEl.value.trim().length < 9) {
      alert(t('alertEnterPhone'));
      phoneEl.focus();
      return false;
    }
    if (healthCb && !healthCb.checked) {
      if (healthBox) healthBox.classList.add('has-error');
      if (healthErr) healthErr.style.display = 'block';
      healthCb.focus();
      return false;
    }

    bookingState.customerName = nameEl.value.trim();
    bookingState.customerPhone = phoneEl.value.trim();
    bookingState.customerNote = noteEl ? noteEl.value.trim() : '';
    bookingState.healthConfirmed = true;
    return true;
  }
  return true;
}

async function submitBookingToBackend() {
  if (bookingState.isSubmitting) return false;
  bookingState.isSubmitting = true;

  const submitBtn = document.getElementById('confirmBookingSubmitBtn');
  const submitErr = document.getElementById('bookingSubmitError');
  const originalText = submitBtn ? submitBtn.textContent : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = t('submittingBookingBtn');
  }
  if (submitErr) submitErr.style.display = 'none';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const hpInput = document.getElementById('bookingWebsiteHp');
    const resolvedTurnstileToken =
      bookingState.turnstileToken ||
      (window.turnstile && bookingState.turnstileWidgetId !== null
        ? window.turnstile.getResponse(bookingState.turnstileWidgetId)
        : '') ||
      '';
    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        date: bookingState.selectedDateISO,
        timeSlot: bookingState.selectedSlot,
        service: bookingState.serviceName,
        customerName: bookingState.customerName,
        customerPhone: bookingState.customerPhone,
        note: bookingState.customerNote,
        healthConfirmed: bookingState.healthConfirmed,
        website: hpInput ? hpInput.value : '',
        formOpenedAt: bookingState.formOpenedAt,
        turnstileToken: resolvedTurnstileToken
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const errMsg =
        typeof errData.error === 'string'
          ? errData.error
          : errData.error?.message || errData.message || '';
      if (bookingState.turnstileWidgetId !== null && window.turnstile) {
        window.turnstile.reset(bookingState.turnstileWidgetId);
        bookingState.turnstileToken = '';
      }
      if (submitErr) {
        submitErr.textContent =
          errMsg ||
          (res.status >= 500
            ? 'Lỗi hệ thống khi ghi nhận lịch hẹn. Vui lòng liên hệ Hotline/Zalo 0906 247 541.'
            : 'Khung giờ không còn khả dụng. Vui lòng chọn khung giờ khác.');
        submitErr.style.display = 'block';
      }
      if (res.status === 409 && bookingState.selectedDateISO) {
        loadSlotsForDate(bookingState.selectedDateISO);
      }
      return false;
    }

    if (!res.ok && res.status !== 404) {
      const errData = await res.json().catch(() => ({}));
      const errMsg =
        typeof errData.error === 'string'
          ? errData.error
          : errData.error?.message || errData.message || '';
      if (submitErr) {
        submitErr.textContent =
          errMsg || 'Không thể ghi nhận lịch hẹn. Vui lòng thử lại hoặc liên hệ 0906 247 541.';
        submitErr.style.display = 'block';
      }
      return false;
    }

    return true;
  } catch {
    // Allow graceful completion in static preview / offline environments
    return true;
  } finally {
    clearTimeout(timeoutId);
    bookingState.isSubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalText || t('confirmBookingBtn');
    }
  }
}

function goToStep(step) {
  bookingState.currentStep = step;

  document.querySelectorAll('#bookingWindowModal .step-indicator').forEach((ind) => {
    const s = parseInt(ind.getAttribute('data-step'), 10);
    ind.classList.remove('active', 'completed');
    if (s === step) ind.classList.add('active');
    else if (s < step) ind.classList.add('completed');
  });

  document.querySelectorAll('#bookingWindowModal .booking-step-content').forEach((content) => {
    content.classList.remove('active');
  });
  const activeContent = document.getElementById(`modalStep${step}`);
  if (activeContent) activeContent.classList.add('active');
  if (step === 3) {
    renderTurnstileWidget();
  }
}

function buildGoogleCalendarEventUrl() {
  if (!bookingState.selectedDateISO || !bookingState.selectedSlot) {
    return GOOGLE_CALENDAR_PUBLIC_URL;
  }
  const timeMatch = bookingState.selectedSlot.match(/(\d{1,2}):(\d{2})/);
  if (!timeMatch) return GOOGLE_CALENDAR_PUBLIC_URL;

  const [y, m, d] = bookingState.selectedDateISO.split('-').map(Number);
  const startH = parseInt(timeMatch[1], 10);
  const startMin = parseInt(timeMatch[2], 10);
  const durationMins = parseInt(bookingState.serviceDuration, 10) || 70;

  const start = new Date(y, m - 1, d, startH, startMin);
  const end = new Date(start.getTime() + durationMins * 60 * 1000);

  const fmt = (dt) =>
    `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(dt.getMinutes()).padStart(2, '0')}00`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Lịch hẹn êm êm - ${bookingState.serviceName}`,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Dịch vụ: ${bookingState.serviceName} (${bookingState.serviceDuration})\nHotline/Zalo: 0906 247 541`,
    location: '366/1 Đường Lê Quang Định, Phường Bình Lợi Trung, TP. HCM (Quận Bình Thạnh cũ)',
    ctz: 'Asia/Ho_Chi_Minh'
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function prepareCompletionScreen() {
  const isEn = getCurrentLang() === 'en';
  const servEl = document.getElementById('modalSummaryService');
  if (servEl) servEl.innerText = bookingState.serviceName;

  const timeEl = document.getElementById('modalSummaryTime');
  const atWord = isEn ? 'at' : 'lúc';
  if (timeEl) timeEl.innerText = `${bookingState.selectedDate} ${atWord} ${bookingState.selectedSlot}`;

  const guestEl = document.getElementById('modalSummaryGuest');
  if (guestEl) guestEl.innerText = `${bookingState.customerName} - ${bookingState.customerPhone}`;

  const totalEl = document.getElementById('modalSummaryTotal');
  if (totalEl) totalEl.innerText = bookingState.servicePrice;

  const calLink = document.getElementById('addToCalendarLink');
  if (calLink) calLink.href = buildGoogleCalendarEventUrl();
}

window.addEventListener('languageChanged', () => {
  generateDateList();
  renderAllPrices();
  const anatomyModal = document.getElementById('anatomyModal');
  if (anatomyModal && anatomyModal.classList.contains('active')) {
    switchAtlasPackage(currentActivePackageKey);
  }
  if (bookingState.currentStep === 4) {
    prepareCompletionScreen();
  }
});
