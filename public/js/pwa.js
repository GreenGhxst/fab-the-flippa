import { detectDeviceOs, detectLaunchMode, trackEvent } from './tracker.js';

let deferredPrompt = null;

export function setupDialogLightDismissFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }

  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  }
}

function isInAppBrowser() {
  const ua = navigator.userAgent || '';
  return /Instagram|FBAN|FBAV|TikTok|BytedanceWebview|Snapchat|Twitter/i.test(ua);
}

function buildInstallInstructionsMarkup() {
  const os = detectDeviceOs();
  const isStandalone = detectLaunchMode() === 'standalone_pwa';
  const inApp = isInAppBrowser();

  if (isStandalone) {
    return `
      <div class="platform-note">
        <strong>You’re already running the installed Fab the Flippa app!</strong>
        You launched directly from your home screen shortcut with full-screen playback.
      </div>
    `;
  }

  if (os === 'iOS') {
    const inAppBanner = inApp
      ? `<div class="platform-note"><strong>Opened inside a social app browser?</strong> Tap the <strong>•••</strong> or <strong>Compass / Share</strong> menu and choose <strong>Open in Safari</strong> first so iOS allows adding the icon.</div>`
      : '';
    return `
      ${inAppBanner}
      <p>Install <strong>Fab the Flippa</strong> on your iPhone or iPad in 3 quick taps — it launches full-screen like a native app with zero web address to type:</p>
      <ol class="install-steps">
        <li class="install-step-item">
          <span class="step-num">1</span>
          <div>
            <strong>Tap the Safari Share button</strong>
            <p class="field-hint">Look for the square icon with an upward arrow at the bottom (or top) bar of Safari.</p>
          </div>
        </li>
        <li class="install-step-item">
          <span class="step-num">2</span>
          <div>
            <strong>Scroll down and tap “Add to Home Screen”</strong>
            <p class="field-hint">You’ll see the Fab the Flippa gold crest icon and title pre-filled.</p>
          </div>
        </li>
        <li class="install-step-item">
          <span class="step-num">3</span>
          <div>
            <strong>Tap “Add” in the top-right corner</strong>
            <p class="field-hint">The shortcut appears right on your home screen for instant music, video &amp; merch access.</p>
          </div>
        </li>
      </ol>
    `;
  }

  if (os === 'Android') {
    return `
      <p>Save <strong>Fab the Flippa</strong> directly to your Android home screen for one-tap audio/video streaming and drops:</p>
      ${
        deferredPrompt
          ? `<button type="button" id="dialog-native-install-trigger" class="btn btn-gold btn-lg">Install Shortcut Now (1 Tap)</button>`
          : `<div class="platform-note">If your browser hasn’t surfaced the one-tap prompt yet, use the Chrome menu steps below:</div>`
      }
      <ol class="install-steps">
        <li class="install-step-item">
          <span class="step-num">1</span>
          <div>
            <strong>Tap the browser menu (⋮)</strong>
            <p class="field-hint">In Chrome, Edge, or Samsung Internet at the top-right corner.</p>
          </div>
        </li>
        <li class="install-step-item">
          <span class="step-num">2</span>
          <div>
            <strong>Tap “Add to Home screen” or “Install app”</strong>
            <p class="field-hint">Confirm the Fab the Flippa icon when prompted.</p>
          </div>
        </li>
      </ol>
    `;
  }

  return `
    <p>Install <strong>Fab the Flippa</strong> as a standalone desktop or mobile shortcut so you never have to type the address again:</p>
    ${
      deferredPrompt
        ? `<button type="button" id="dialog-native-install-trigger" class="btn btn-gold btn-lg">Install App Shortcut</button>`
        : ''
    }
    <ol class="install-steps">
      <li class="install-step-item">
        <span class="step-num">1</span>
        <div>
          <strong>On Desktop (Chrome / Edge):</strong>
          <p class="field-hint">Click the Install App icon in the right side of your address bar, or open this link on your iPhone/Android.</p>
        </div>
      </li>
      <li class="install-step-item">
        <span class="step-num">2</span>
        <div>
          <strong>On iPhone (Safari) or Android (Chrome):</strong>
          <p class="field-hint">Tap <strong>Copy App Link</strong> below to open it on your phone, then tap <strong>Add to Home Screen</strong>.</p>
        </div>
      </li>
    </ol>
  `;
}

export function initPwaInstall({ showToast }) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }

  const headerBtn = document.getElementById('install-app-btn');
  const headerLabel = document.getElementById('install-btn-label');
  const heroBtn = document.getElementById('hero-install-shortcut');
  const footerBtn = document.getElementById('footer-install-btn');
  const dialog = document.getElementById('install-dialog');
  const dialogBody = document.getElementById('install-dialog-body');
  const copyBtn = document.getElementById('install-copy-url-btn');
  const shareBtn = document.getElementById('install-native-share-btn');

  const syncInstalledUi = () => {
    const installed = detectLaunchMode() === 'standalone_pwa';
    if (installed && headerLabel) {
      headerLabel.textContent = 'App Installed';
      if (heroBtn) heroBtn.querySelector('span').textContent = 'Shortcut Active on Device';
    }
  };
  syncInstalledUi();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (headerLabel) headerLabel.textContent = 'Install App';
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    trackEvent('pwa_installed', { category: 'pwa' });
    showToast('Fab the Flippa added to your home screen.');
    if (headerLabel) headerLabel.textContent = 'App Installed';
    if (dialog?.open) dialog.close();
  });

  async function triggerNativePromptOrModal() {
    trackEvent('pwa_install_prompt', { category: 'pwa' });

    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === 'accepted') {
        showToast('Installing Fab the Flippa shortcut…');
        return;
      }
    }

    dialogBody.innerHTML = buildInstallInstructionsMarkup();
    const nativeInnerBtn = document.getElementById('dialog-native-install-trigger');
    if (nativeInnerBtn) {
      nativeInnerBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
      });
    }
    dialog.showModal();
  }

  for (const btn of [headerBtn, heroBtn, footerBtn]) {
    if (btn) btn.addEventListener('click', triggerNativePromptOrModal);
  }

  const copyShareUrl = async () => {
    const shareUrl = `${window.location.origin}/?source=share`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      trackEvent('share_click', { category: 'copy_link' });
      showToast('App link copied to clipboard.');
    } catch {
      showToast(shareUrl);
    }
  };

  if (copyBtn) copyBtn.addEventListener('click', copyShareUrl);

  const shareApp = async () => {
    const shareUrl = `${window.location.origin}/?source=share`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Fab the Flippa',
          text: 'Stream beats, watch live sets, grab merch, and save the app to your home screen.',
          url: shareUrl,
        });
        trackEvent('share_click', { category: 'native_share' });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await copyShareUrl();
  };

  if (shareBtn) shareBtn.addEventListener('click', shareApp);

  const footerShareBtn = document.getElementById('footer-share-btn');
  if (footerShareBtn) footerShareBtn.addEventListener('click', shareApp);
}
