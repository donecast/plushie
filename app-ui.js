// ════════════════════════════════════════════════════════════════════
// app-ui.js — part 4 of 9 of the former monolithic app.js.
//
// These parts are plain (non-module) scripts that SHARE ONE GLOBAL SCOPE,
// exactly as the single file did. They are split only for navigability and
// smaller merge surface — there is no import/export between them. Load order
// is fixed in index.html; the final part (app-social.js) boots the app.
//
// This part: Card actions, restocks, notifications, toasts, filters, event wiring.
// ════════════════════════════════════════════════════════════════════

// ─── Card actions ────────────────────────────────────────────────────
async function onCardClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  // Capture scroll up front so any re-render triggered by the action
  // doesn't snap the user to the top. Actions that intentionally change
  // tabs (currently none — we removed the auto-jumps) would override
  // this by scrolling explicitly.
  try {
    await keepScroll(() => onCardClickInner(btn));
  } catch (err) {
    console.error('card action failed', err);
    const msg = err?.message || '';
    if (/column.*quantity/i.test(msg)) {
      toast('Run the latest SQL migration (db/0003_quantity.sql) — the quantity column is missing.');
    } else if (msg) {
      toast('Error: ' + msg);
    } else {
      toast('Something went wrong. See console.');
    }
  }
}

async function onCardClickInner(btn) {
  const { action, id, cid } = btn.dataset;

  if (action === 'edit' || action === 'open-detail') {
    const item = state.collection.find((x) => x.id === id) || state.wishlist.find((x) => x.id === id);
    if (!item) return;
    const isWish = !state.collection.some((x) => x.id === id);
    // On the wide rails layout, a plain tap opens the item in the right-rail
    // master-detail panel (Crypt Vitals steps aside). Otherwise fall back: the
    // collection has its full edit modal; the wish list (no editor) opens the
    // lightbox so there's still a "see it bigger" path on narrow screens.
    if (action === 'open-detail' && railRightVisible()) {
      state.railDetailId = id;
      renderRightRail();
    } else if (isWish) {
      const src = photoSrc(item) || catalogImageFor(item.catalogId);
      if (src) openLightbox(src, stripOutfitWord(item.name || ''));
    } else {
      openModal('collection', item);
    }
  } else if (action === 'zoom-photo') {
    const item = state.collection.find((x) => x.id === id) || state.wishlist.find((x) => x.id === id);
    const src = item && (photoSrc(item) || catalogImageFor(item.catalogId));
    if (src) openLightbox(src, stripOutfitWord(item.nickname || item.name || ''));
  } else if (action === 'move-up') {
    await moveCollectionItem(id, 'up');
  } else if (action === 'move-down') {
    await moveCollectionItem(id, 'down');
  } else if (action === 'move-up-wish') {
    await moveWishlistItem(id, 'up');
  } else if (action === 'move-down-wish') {
    await moveWishlistItem(id, 'down');
  } else if (action === 'delete') {
    await removeCollectionItem(id);
  } else if (action === 'got') {
    const item = state.wishlist.find((x) => x.id === id);
    if (!item) return;
    const collected = {
      id: crypto.randomUUID(),
      name: item.name,
      photo: item.photo || null,
      catalogId: item.catalogId || null,
      meaning: null,
      dateCollected: todayLocalDate(),
      acquiredHow: null,
      hasBag: true,
      missingAccessories: [],
      retired: !!item.retired,
      addedAt: Date.now(),
      updatedAt: Date.now(),
    };
    try {
      // Reuse the wishlist photo path so we don't re-upload — it's already in storage.
      // Pass keepPhoto:true so delete() doesn't sweep the file (collection still references it).
      collected.photoPath = item.photoPath || null;
      await data.put('collection', collected);
      await data.delete('wishlist', id, { keepPhoto: true });
      await loadAll();
      // Stay on Wish List — the user is probably marking multiple items
      // as 'got it' in a row. They can switch to Collection themselves
      // when they're done. Preserves their scroll position too.
      render();
      toast(`Moved “${item.name}” to collection. 🖤`);
    } catch (err) {
      console.error('Got It! failed', err);
      toast('Could not move to collection.');
    }
  } else if (action === 'cat-have') {
    // Bundles open a 'which of these do you own?' picker instead of
    // dropping a single bundle row into the collection.
    const raw = state.catalog.find((c) => c.id === cid);
    const it = raw ? resolveCatalogItem(raw) : null;
    if (it && it.isBundle) openBundlePickerModal(cid);
    else await addFromCatalog(cid, 'collection', { customize: true });
  } else if (action === 'cat-want') {
    await addFromCatalog(cid, 'wishlist');
  } else if (action === 'cat-detail') {
    // Catalog detail goes to the right rail on the wide layout, modal otherwise.
    if (railRightVisible()) {
      state.railDetailId = null;
      state.railCatalogId = cid;
      maybeRefreshCatalogDetail(cid);
      renderRightRail();
    } else {
      openCatalogDetailModal(cid);
    }
  } else if (action === 'cat-expand') {
    // Pop the rail's catalog detail back out into the full-screen modal.
    openCatalogDetailModal(cid);
  } else if (action === 'cat-suggest-photo') {
    const targetKind = btn.dataset.targetKind || 'shopify';
    const target = state.catalog.find((c) => c.id === cid);
    openSuggestPhotoModal(cid, targetKind, target ? cleanCatalogName(target.name) : '');
  } else if (action === 'cat-edit') {
    const owned = state.collection.find((x) => x.catalogId === cid);
    if (owned) openModal('collection', owned);
  } else if (action === 'cat-admin-edit') {
    if (window.currentUser?.isAdmin) openCatalogItemModal('edit', cid);
  } else if (action === 'cat-admin-override') {
    if (window.currentUser?.isAdmin) openCatalogOverrideModal(cid);
  } else if (action === 'offer-trade') {
    const item = state.collection.find((x) => x.id === id);
    if (item) await markForTrade(item, 'offering');
  } else if (action === 'sell-item') {
    const item = state.collection.find((x) => x.id === id);
    if (item) openSellModal(item, null);
  } else if (action === 'seek-trade') {
    const item = state.wishlist.find((x) => x.id === id);
    if (item) await markForTrade(item, 'seeking');
  } else if (action === 'assign-wearer') {
    openWearerPicker(id);
  } else if (action === 'detach-acc') {
    await setWearer(id, null);
  } else if (action === 'col-inc') {
    if (Date.now() - _lastQtyTap < 150) return;
    _lastQtyTap = Date.now();
    const item = state.collection.find((x) => x.id === id);
    if (!item) return;
    const next = (item.quantity || 1) + 1;
    item.quantity = next;
    render();   // optimistic
    await data.put('collection', { ...item, updatedAt: Date.now() });
    await loadAll();
    render();
  } else if (action === 'col-dec') {
    if (Date.now() - _lastQtyTap < 150) return;
    _lastQtyTap = Date.now();
    const item = state.collection.find((x) => x.id === id);
    if (!item) return;
    const next = (item.quantity || 1) - 1;
    if (next <= 0) {
      if (!confirm(`Remove “${item.name}” from your collection?`)) return;
      if (item.catalogId) {
        const ok = await syncOfferingToOwned(item.catalogId, 0);
        if (!ok) return;
      }
      await data.delete('collection', id);
    } else {
      // Trim a matching offering down to match (and bail if that would
      // orphan a reservation).
      if (item.catalogId) {
        const ok = await syncOfferingToOwned(item.catalogId, next);
        if (!ok) return;
      }
      item.quantity = next;
      render();   // optimistic
      await data.put('collection', { ...item, updatedAt: Date.now() });
    }
    await loadAll();
    render();
  }
}

// Getting a plush takes it off the wish list, same as "Got It!". keepPhoto:
// the collection row may point at the same stored picture.
async function clearFulfilledWish(catalogId) {
  for (const wish of state.wishlist.filter((x) => x.catalogId === catalogId)) {
    await data.delete('wishlist', wish.id, { keepPhoto: true });
  }
}

// One-tap add from a catalog card. No modal; commits a record with
// catalog-sourced fields and sensible defaults. If the user already owns
// this catalog id (collection only), bumps quantity on the existing row
// instead of creating a duplicate — duplicates are how trades happen.
async function addFromCatalog(catalogId, kind, { customize = false } = {}) {
  const cat = state.catalog.find((c) => c.id === catalogId);
  if (!cat) return;

  if (kind === 'collection') {
    const owned = state.collection.filter((x) => x.catalogId === cat.id);
    if (owned.length) {
      // If any owned copy has been individually NAMED (given a nickname), the
      // user is tracking copies as separate records rather than a quantity
      // tally — e.g. two of the same plush they've named differently. In that
      // case an interactive "Have" tap should add a fresh, separately-nameable
      // record (falls through below, and `customize` pops the naming modal so
      // the new copy can be named too). Otherwise — and always for bulk /
      // non-interactive callers (bundle picker, admin) — keep the frictionless
      // quantity bump. Duplicates are still how trades happen.
      const named = owned.some((x) => x.nickname && x.nickname.trim());
      if (!(named && customize)) {
        const existing = owned[0];
        const next = (existing.quantity || 1) + 1;
        await data.put('collection', { ...existing, quantity: next, updatedAt: Date.now() });
        await clearFulfilledWish(cat.id);
        await loadAll();
        // Stay on whatever tab the user is on — don't jump to Collection.
        render();
        toast(`Now you have ${next} of “${cleanCatalogName(cat.name)}”. 🖤`);
        return;
      }
    }
  } else {
    // Same idea on wishlist — don't duplicate, and don't jump tabs.
    const existing = state.wishlist.find((x) => x.catalogId === cat.id);
    if (existing) {
      render();
      toast(`Already on your wish list.`);
      return;
    }
  }

  // Snapshot the product photo so the card stays good even if upstream
  // rotates the URL (the Overthinking Bunny problem — same SKU, new
  // image). Routes through the img-proxy Worker for CORS + Shopify
  // ?width= resizing; on any failure, falls back to direct fetch, then
  // to storing the URL as a hot link.
  // Don't run the Shopify _NNNx URL mangler on non-Shopify images;
  // signed Supabase Storage URLs end with .jpg?token=… and the regex
  // would corrupt the token. Custom catalog items just use the URL
  // we already have.
  const isShopify = !!(cat.image && /^https:\/\/cdn\.shopify\.com\//.test(cat.image));
  const originalUrl = cat.image ? (isShopify ? shopifyImageVariant(cat.image, 800) : cat.image) : null;
  let photo = originalUrl;
  if (originalUrl) {
    const sources = [
      proxyImageUrl(originalUrl, 800),     // CORS-friendly via Worker
      originalUrl,                         // last-ditch direct (legacy)
    ].filter((u, i, a) => u && a.indexOf(u) === i); // dedupe if proxy not configured
    for (const src of sources) {
      try {
        const resp = await fetch(src, { mode: 'cors' });
        if (resp.ok) {
          const blob = await resp.blob();
          // Client-side downscale + JPEG re-encode; caps at ~800px /
          // ~80% quality so a 2 MB upstream becomes ~60-200 KB before
          // it ever touches Supabase Storage.
          photo = await compressImage(blob).catch(() => blob);
          break;
        }
      } catch { /* try next source */ }
    }
  }

  const base = {
    id: crypto.randomUUID(),
    // Variants share the product name; fold the variant label into the
    // snapshot so the owned row is self-describing (e.g. "Flower Crown — Purple").
    name: cleanCatalogName(cat.name) + (cat.isVariant && cat.formLabel ? ` — ${cat.formLabel}` : ''),
    photo,
    catalogId: cat.id,
    catalogHandle: cat.handle,
    addedAt: Date.now(),
    updatedAt: Date.now(),
  };

  let record;
  if (kind === 'collection') {
    record = {
      ...base,
      meaning: null,
      dateCollected: todayLocalDate(),
      acquiredHow: null,
      hasBag: true,
      missingAccessories: [],
      retired: !!cat.retired,
      quantity: 1,
    };
  } else {
    record = {
      ...base,
      url: PRODUCT_URL_BASE + cat.handle,
      outOfStock: !cat.available,
      retired: !!cat.retired,
    };
  }

  await data.put(kind, record);
  if (kind === 'collection') await clearFulfilledWish(cat.id);
  await loadAll();
  // Stay on Catalog when adding from there — keeps the user's place in
  // the grid so they can keep marking items. Just confirm with a toast.
  render();
  if (kind === 'collection') {
    toast(`Added “${cleanCatalogName(cat.name)}” to your collection. 🖤`);
    // Pop the customize modal so people discover they can rename it, add
    // meaning/date, mark missing accessories — and, for plush clothing,
    // say which plush is wearing it. Only on the single Have add, not
    // bulk/bundle/quantity paths.
    if (customize) {
      // If the Have came from the catalog detail modal, close it so the
      // customize modal isn't stacked on top.
      hideEl('catalog-detail-modal');
      const justAdded = state.collection.find((x) => x.id === record.id);
      if (justAdded) openModal('collection', justAdded, { fresh: true });
    }
  } else {
    toast('Added to wish list. 🕯');
  }
}

// ─── Gifts (db/0096) ───────────────────────────────────────────────────
// The send-a-gift flow: pick a Coven+ friend, add an optional note, and hand
// the plush off. It's a MOVE with a pending accept/decline holding state, so
// the warning copy is blunt on purpose.
function openGiftModal(item) {
  if (!item) return;
  state.giftDraft = { item };
  const friends = state.socFriends || [];
  const name = cleanCatalogName(item.nickname || item.name || 'this plush');
  const titleEl = document.getElementById('gift-modal-title');
  if (titleEl) titleEl.textContent = `Send “${name}” as a gift`;
  const picker = friends.length
    ? friends.map((f) => `
        <label class="gift-friend-row">
          <input type="radio" name="gift-recipient" value="${f.userId}" />
          ${socAvatar(f.avatarUrl, f.username)}
          <span class="gift-friend-name">@${escapeHtml(f.username)}</span>
          ${f.isCoffinBuddy ? '<span class="soc-rel-tag">⚰️</span>' : (f.isInner ? '<span class="soc-rel-tag">🏰</span>' : '')}
        </label>`).join('')
    : `<p class="empty-note">You need a friend in your Coven to gift to — add one first.</p>`;
  document.getElementById('gift-modal-body').innerHTML = `
    <p class="gift-warn">Gifting <strong>moves</strong> this plush out of your crypt into theirs once they accept — you won't have it any more, and it can't be undone.</p>
    <div class="gift-friend-list">${picker}</div>
    ${friends.length ? `
      <label class="field">
        <span>Add a note (optional)</span>
        <textarea id="gift-message" rows="3" maxlength="300" placeholder="Say something… they can remove it later."></textarea>
      </label>
      <div class="form-actions">
        <button type="button" class="btn-ghost" data-close-gift>Cancel</button>
        <button type="button" class="btn-primary" id="gift-send">Send gift 🎁</button>
      </div>` : `
      <div class="form-actions">
        <button type="button" class="btn-ghost" data-close-gift>Close</button>
      </div>`}`;
  showEl('gift-modal');
}

async function sendGiftFromModal() {
  const picked = document.querySelector('input[name="gift-recipient"]:checked');
  const item = state.giftDraft?.item;
  if (!item) return;
  if (!picked) { toast('Pick who it’s for.'); return; }
  const msg = document.getElementById('gift-message')?.value.trim() || null;
  const btn = document.getElementById('gift-send');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  try {
    await data.sendGift(item.id, picked.value, msg);
    hideEl('gift-modal');
    state.giftDraft = null;
    toast('Gift sent — waiting for them to accept. 🎁');
    await refreshGifts();
    render();
  } catch (err) {
    console.error('sendGift', err);
    toast(/Coven/.test(err?.message || '') ? 'You can only gift to friends in your Coven.' : 'Could not send the gift.');
    if (btn) { btn.disabled = false; btn.textContent = 'Send gift 🎁'; }
  }
}

// ─── Restocks ────────────────────────────────────────────────────────
function checkAllRestocks() {
  const urls = state.wishlist.map((w) => w.url).filter(Boolean);
  if (urls.length === 0) {
    toast('No saved URLs to check.');
    return;
  }
  if (urls.length > 6 && !confirm(`Open ${urls.length} tabs?`)) return;
  for (const url of urls) {
    window.open(url, '_blank', 'noopener');
  }
}

// ─── Notifications ───────────────────────────────────────────────────
// One name for the four states the UI has to tell apart. "off" and "blocked"
// used to render identically (an unchecked box), which is how someone could sit
// in permanent silence thinking they'd simply never turned reminders on.
//   unsupported — no Notification API at all (some in-app webviews)
//   blocked     — the browser refuses us; nothing in-app can change that
//   on          — permission granted AND the user wants reminders
//   off         — everything else (never asked, or deliberately opted out)
async function notifyState() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  return (await idb.getMeta('notify_enabled')) ? 'on' : 'off';
}

// Where the "allow notifications" control actually lives, per browser. There is
// no API for this — every vendor buries it somewhere different — so the honest
// thing is to name the path instead of a vague "check your browser settings".
// Order matters: Edge, Opera and Brave all carry "Chrome" in their UA string.
function notifyUnblockSteps() {
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return [
    'Open the iOS Settings app → Notifications.',
    'Find The Plush Crypt (or your browser) and switch Allow Notifications on.',
    'Come back here and tap “check again”.',
  ];
  if (/Edg\//.test(ua)) return [
    'Click the icon just left of the web address, at the top of this window.',
    'Set Notifications to Allow.',
    'Reload the page.',
  ];
  if (/Firefox\//.test(ua)) return [
    'Click the padlock just left of the web address.',
    'Next to “Send Notifications”, click the ✕ to clear the block.',
    'Reload the page — we’ll ask you again.',
  ];
  if (/Chrome\//.test(ua)) return [
    'Click the icon just left of the web address (a slider, padlock, or ⓘ).',
    'Set Notifications to Allow.',
    'Reload the page.',
  ];
  if (/Safari\//.test(ua)) return [
    'Open Safari → Settings → Websites → Notifications.',
    'Find plushcrypt.com in the list and set it to Allow.',
    'Come back here and click “check again”.',
  ];
  return [
    'Open your browser’s site settings for plushcrypt.com.',
    'Allow notifications for this site.',
    'Reload the page.',
  ];
}

// Paint the blocked-state help panel. Called from updateNotifyButton() so the
// panel tracks permission automatically rather than needing its own trigger.
function renderNotifyBlockedHelp(show) {
  const box = document.getElementById('acct-notify-blocked');
  if (!box) return;
  box.classList.toggle('hidden', !show);
  if (!show) return;
  const list = document.getElementById('acct-notify-steps');
  if (!list) return;
  list.innerHTML = '';
  for (const step of notifyUnblockSteps()) {
    const li = document.createElement('li');
    li.textContent = step;      // textContent, not innerHTML — these are plain strings
    list.appendChild(li);
  }
}

// Re-check permission after the user says they've fixed it in browser settings.
// A grant here also has to clear the opt-out latch (see maybeAutoEnable...),
// otherwise permission comes back and the app stays stubbornly silent.
async function recheckNotifyPermission() {
  if (!('Notification' in window)) { toast('Notifications not supported on this device.'); return; }
  if (Notification.permission === 'denied') {
    toast('Still blocked — the change may need a page reload.');
    return;
  }
  await idb.setMeta('notify_off_reason', null);
  if (Notification.permission === 'granted') {
    await idb.setMeta('notify_enabled', true);
    await updateNotifyButton();
    toast('Reminders on. 🦇');
    scheduleReminderCheck();
    ensurePushSubscription();
    return;
  }
  // Back to 'default' — the block is gone but we have to ask again, and we can
  // do it right now because this ran from a real click.
  await idb.setMeta('notify_enabled', null);
  await toggleNotifications();
  await updateNotifyButton();
}

async function toggleNotifications() {
  if (!('Notification' in window)) {
    toast('Notifications not supported on this device.');
    return;
  }
  if (Notification.permission === 'granted') {
    const wasOn = await idb.getMeta('notify_enabled');
    await idb.setMeta('notify_enabled', !wasOn);
    // A deliberate off records no reason, which is what makes it permanent —
    // only a *blocked* off is ever auto-cleared later.
    await idb.setMeta('notify_off_reason', null);
    await updateNotifyButton();
    toast(wasOn ? 'Reminders off.' : 'Reminders on.');
    if (!wasOn) { scheduleReminderCheck(); ensurePushSubscription(); }
    else disablePushSubscription();
  } else if (Notification.permission === 'denied') {
    // Dead end no more: show the way out instead of just naming the problem.
    await updateNotifyButton();
    document.getElementById('acct-notify-blocked')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    toast('Your browser is blocking notifications — see the steps below.');
  } else {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      await idb.setMeta('notify_enabled', true);
      await idb.setMeta('notify_off_reason', null);
      await updateNotifyButton();
      toast('Reminders on.');
      scheduleReminderCheck();
      ensurePushSubscription();
    } else {
      if (perm === 'denied') await idb.setMeta('notify_off_reason', 'blocked');
      await updateNotifyButton();   // surfaces the help panel if they just blocked us
    }
  }
}

// Notifications default to ON. A brand-new user (no stored preference) is
// treated as opted in: subscribe immediately if the OS already allows it,
// otherwise ask for permission on their first interaction. iOS Safari only
// shows the permission prompt from inside an installed PWA and only in
// response to a user gesture, so we can't prompt on boot — we arm a one-shot
// listener instead. An explicit OFF (notify_enabled === false) is always
// respected: we never re-nag someone who turned reminders off, and an OS-level
// block is likewise left alone.
async function maybeAutoEnableNotifications() {
  if (!('Notification' in window)) return;
  await unlatchBlockedOptOut();
  const pref = await idb.getMeta('notify_enabled');
  if (pref === false) return;                        // explicitly opted out
  if (Notification.permission === 'denied') {        // OS-blocked; can't prompt
    await updateNotifyButton();                            // …but do explain why
    return;
  }
  if (Notification.permission === 'granted') {
    // Already allowed at OS level → honor default-on: mark enabled (if the user
    // never chose) and make sure this device is subscribed for real push.
    if (pref == null) await idb.setMeta('notify_enabled', true);
    await updateNotifyButton();
    ensurePushSubscription();
    return;
  }
  // permission === 'default' and not opted out → ask on the first user gesture.
  armNotifyPrompt();
}

// One-shot: the next tap/keypress requests notification permission, then
// subscribes (grant) or remembers the refusal (deny, so we stop asking). A
// dismissed prompt leaves the preference unset so we can gently ask again on a
// later visit — that's the "default ON" intent.
function armNotifyPrompt() {
  if (window._notifyPromptArmed) return;
  window._notifyPromptArmed = true;
  const ask = async () => {
    document.removeEventListener('pointerdown', ask, true);
    document.removeEventListener('keydown', ask, true);
    if (Notification.permission !== 'default') return;
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        await idb.setMeta('notify_enabled', true);
        await updateNotifyButton();
        ensurePushSubscription();
        scheduleReminderCheck();
      } else if (perm === 'denied') {
        // Honor the refusal and stop asking — but record WHY, so that if they
        // later allow us in browser settings we can reopen instead of staying
        // silent forever.
        await idb.setMeta('notify_enabled', false);
        await idb.setMeta('notify_off_reason', 'blocked');
        await updateNotifyButton();
      }
    } catch (e) { console.warn('auto notify prompt failed', e); }
  };
  document.addEventListener('pointerdown', ask, true);
  document.addEventListener('keydown', ask, true);
}

// Reflect the current reminders state onto the Settings toggle (the header
// bell is gone — notifications now live under Account & settings). Safe to
// call any time; no-ops if the checkbox isn't in the DOM yet. Also drives the
// blocked-state help panel, so permission and explanation can never disagree.
async function updateNotifyButton() {
  const st = await notifyState();
  const chk = document.getElementById('acct-notify');
  if (chk) {
    chk.checked = st === 'on';
    // Blocked or unsupported: the switch genuinely cannot do anything, so stop
    // pretending it can. The help panel below says what to do instead.
    chk.disabled = st === 'blocked' || st === 'unsupported';
  }
  renderNotifyBlockedHelp(st === 'blocked');
}

// A `false` written because the browser prompt was denied is NOT the same as
// someone deliberately switching reminders off — but until we recorded the
// reason the two were indistinguishable, so fixing the browser permission left
// the app silent forever with no way back short of clearing site data. Only the
// block-induced case is ever reopened; a deliberate off carries no reason and
// stays off for good. Returns true if it un-latched.
async function unlatchBlockedOptOut() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'denied') return false;
  if ((await idb.getMeta('notify_enabled')) !== false) return false;
  if ((await idb.getMeta('notify_off_reason')) !== 'blocked') return false;
  await idb.setMeta('notify_enabled', null);
  await idb.setMeta('notify_off_reason', null);
  return true;
}

// Run whenever the Settings surface opens. Two jobs nothing used to do: paint
// the toggle to match reality (it rendered the raw HTML default until you
// touched it, so someone with reminders ON saw an unchecked box), and reopen a
// block-induced opt-out now that the browser block is gone — the one step
// between "I allowed it again" and still receiving nothing.
async function syncNotifySettingsUI() {
  await unlatchBlockedOptOut();
  await updateNotifyButton();
}

async function scheduleReminderCheck() {
  // Check now and every hour while page is open
  await maybeFireReminder();
  if (window._reminderTimer) clearInterval(window._reminderTimer);
  window._reminderTimer = setInterval(maybeFireReminder, 60 * 60 * 1000);
}

// Compares each open trade's "needs my action" signature against what we
// fired notifications for last time. Whenever something fresh appears
// (their accept arrived, they shipped, they confirmed receipt), drop a
// local notification. No backend push — this only runs while the app
// is open or being loaded, which is fine for a hobby tracker.
async function maybeFireTradeNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!(await idb.getMeta('notify_enabled'))) return;
  // Real push already covers every trade transition (offer/counter/accept/
  // decline/ship). Stay quiet only when server push is CONFIRMED deliverable to
  // this device, so we don't double up with an OS banner. If push isn't
  // actually wired up (subscription never stored), local remains the fallback.
  if (await serverPushDeliverable()) return;
  if (!Array.isArray(state.trades) || state.trades.length === 0) return;

  const seen = (await idb.getMeta('notified_trade_events')) || {};
  const uid = window.currentUser?.id;
  const fresh = [];

  for (const t of state.trades) {
    const isMine = t.proposer_id === uid;
    const status = tradeStatusLabel(t, uid, isMine);
    if (status.kind !== 'your') continue;
    // Stable signature per trade × action. If the partner advances the
    // trade so the action required of me changes, the signature changes
    // and we notify again.
    const sig = `${t.status}|${t.proposer_shipped_at ? '1' : '0'}|${t.recipient_shipped_at ? '1' : '0'}|${t.proposer_received_at ? '1' : '0'}|${t.recipient_received_at ? '1' : '0'}`;
    if (seen[t.id] === sig) continue;
    seen[t.id] = sig;
    const other = isMine ? t.recipient?.username : t.proposer?.username;
    fresh.push({ other: other || 'a collector', text: status.text, tradeId: t.id });
  }

  // Prune entries for trades that no longer require action so the meta
  // doesn't grow forever.
  const liveIds = new Set(state.trades.map((t) => t.id));
  for (const id of Object.keys(seen)) {
    if (!liveIds.has(id)) delete seen[id];
  }
  await idb.setMeta('notified_trade_events', seen);

  if (fresh.length === 0) return;
  const title = '🦇 The Plush Crypt';
  const body = fresh.length === 1
    ? `@${fresh[0].other}: ${fresh[0].text.replace(/^Your turn · /, '')}`
    : `${fresh.length} trades need your attention.`;
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(title, {
        body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'trade-action',
      });
    } else {
      new Notification(title, { body, icon: 'icon-192.png' });
    }
  } catch (e) {
    console.warn('Trade notification failed', e);
  }
}

async function fireLocalNotification(title, body, tag) {
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(title, { body, icon: 'icon-192.png', badge: 'icon-192.png', tag });
    } else {
      new Notification(title, { body, icon: 'icon-192.png' });
    }
  } catch (e) {
    console.warn('notification failed', e);
  }
}

// ─── Web Push subscription ───────────────────────────────────────────
// Real push (reaches a closed app) layered on top of the local
// fire-while-open notifications above. Subscribing is best-effort and
// always degrades gracefully: if the browser can't do push (no
// PushManager, iOS Safari outside an installed PWA, VAPID key unset, or
// the table/edge function not deployed yet), we just keep the local
// notifications and move on. The eventual Capacitor wrap swaps the
// transport (APNs/FCM device token) but reuses the same push_subscriptions
// table and send-push function.

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function pushSupported() {
  return 'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    !!window.VAPID_PUBLIC_KEY;
}

// True when THIS device has a live push subscription, i.e. the backend will
// deliver friend/trade/social events as real push (reaching the app even when
// closed). The local fire-while-open helpers use this to step aside so you get
// exactly ONE notification per event: push when subscribed, local only as a
// fallback for browsers where push isn't available.
async function pushActive() {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    return !!(await reg.pushManager.getSubscription());
  } catch (_) {
    return false;
  }
}

// True only when server push is genuinely deliverable to THIS device: the
// browser holds a live subscription AND we confirmed it landed in our
// push_subscriptions table (so send-push can actually reach it). The local
// fire-while-open fallbacks gate on THIS, not on pushActive() alone. The
// difference matters: a browser subscription whose DB upsert silently failed
// makes pushActive() true while the server has nothing to send to — which
// would suppress the local fallback AND get no server push, leaving the user
// with zero notifications. Gating on confirmed registration means we fall
// back to local whenever server delivery isn't actually wired up.
async function serverPushDeliverable() {
  if (!(await pushActive())) return false;
  return !!(await idb.getMeta('push_registered'));
}

// Ensure this device has a push subscription stored server-side. Idempotent:
// reuses any existing browser subscription, upserts the row keyed on
// (user, endpoint). Returns true if a subscription is registered.
async function ensurePushSubscription() {
  // TEMPORARY diagnostics (db/0078 analytics): push_subscriptions is empty in
  // prod, so no device is registering for closed-app push and we can't see why
  // from here. Record the exact bail point on each attempt so we can query
  // analytics_events (event='push_debug') and pinpoint it, then remove this.
  const dbg = (step, extra) => { try { data.track?.('push_debug', { step, ...(extra || {}) }); } catch (_) {} };

  // Any bail here means server push is NOT deliverable to this device, so we
  // clear the confirmed-registered flag — that's what keeps the local
  // fire-while-open notifications firing as the fallback (see
  // serverPushDeliverable). Only a clean upsert below sets it true.
  if (!pushSupported()) {
    // Break out WHICH capability is missing (esp. PushManager on a non-installed
    // iOS PWA, or an empty VAPID key) rather than a bare "unsupported".
    dbg('unsupported', {
      sw: 'serviceWorker' in navigator,
      pushManager: 'PushManager' in window,
      notification: 'Notification' in window,
      vapid: !!window.VAPID_PUBLIC_KEY,
      standalone: window.matchMedia?.('(display-mode: standalone)')?.matches ?? null,
    });
    await idb.setMeta('push_registered', false);
    return false;
  }
  if (Notification.permission !== 'granted') {
    dbg('not_granted', { perm: Notification.permission });
    await idb.setMeta('push_registered', false);
    return false;
  }
  const uid = window.currentUser?.id;
  if (!uid || !window.sb) { dbg('no_user', { hasUid: !!uid, hasSb: !!window.sb }); return false; }
  try {
    // Self-sufficient: if this session never registered the SW (the old
    // load-listener race), register it now rather than depending on boot's
    // registerSW() having won. And NEVER await .ready bare — it's a promise
    // that simply never settles when no SW activates, which is exactly how
    // this function used to hang silently before its first diagnostic.
    if (!(await navigator.serviceWorker.getRegistration())) {
      await navigator.serviceWorker.register('./sw.js');
    }
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('sw-ready-timeout')), 15000)),
    ]);
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(window.VAPID_PUBLIC_KEY),
      });
    }
    const json = sub.toJSON();
    const { error } = await window.sb.from('push_subscriptions').upsert({
      user_id: uid,
      platform: 'web',
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh || null,
      auth: json.keys?.auth || null,
      user_agent: navigator.userAgent,
      last_seen_at: new Date().toISOString(),
    }, { onConflict: 'user_id,endpoint' });
    if (error) {
      // Upsert failed → server can't reach us. Leave local as the fallback.
      console.warn('push subscribe upsert failed', error.message);
      dbg('upsert_error', { message: error.message, code: error.code });
      await idb.setMeta('push_registered', false);
      return false;
    }
    // Confirmed stored server-side: server push will deliver, so the local
    // fallbacks can now stand down.
    dbg('ok', {});
    await idb.setMeta('push_registered', true);
    return true;
  } catch (e) {
    // Most likely a pushManager.subscribe() rejection (bad key, iOS push
    // service error, permission edge). Capture the error identity.
    console.warn('push subscribe failed', e);
    dbg('exception', { name: e?.name || null, message: String(e?.message || e).slice(0, 200) });
    await idb.setMeta('push_registered', false);
    return false;
  }
}

// Tear down this device's subscription when the user turns reminders off.
async function disablePushSubscription() {
  if (!('serviceWorker' in navigator)) return;
  await idb.setMeta('push_registered', false);
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => {});
    if (window.sb && window.currentUser?.id) {
      await window.sb.from('push_subscriptions')
        .delete()
        .eq('user_id', window.currentUser.id)
        .eq('endpoint', endpoint)
        .then(undefined, () => {});
    }
  } catch (e) {
    console.warn('push unsubscribe failed', e);
  }
}

// Verification helper: ask the edge function to push a test to THIS user's
// own devices. Exposed on window so it can be triggered from the console
// (or an admin button later) before any automated trigger exists.
async function sendSelfTestPush() {
  if (!window.sb) { toast('Not signed in.'); return; }
  const { data, error } = await window.sb.functions.invoke('send-push', {
    body: { title: '🦇 The Plush Crypt', body: 'Push is wired up. 🎉', tag: 'self-test' },
  });
  if (error) { console.warn('send-push failed', error); toast('Test push failed — see console.'); return; }
  console.log('send-push result', data);
  toast('Test push sent.');
}
window.sendSelfTestPush = sendSelfTestPush;

// Local notification when a new incoming friend request appears. Same
// model as trades/reminders: fires while the app is open or loading (no
// backend push). Tracks the set of request user-ids we've already
// notified for in IDB; the first run after enabling seeds silently so a
// backlog of pending requests doesn't dump all at once.
async function maybeFireFriendNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!(await idb.getMeta('notify_enabled'))) return;
  // Friend requests already arrive as real push; skip the local copy only when
  // server push is CONFIRMED deliverable to this device, so you don't get two.
  // If push isn't actually wired up, local remains the fallback (otherwise a
  // half-subscribed device gets neither).
  if (await serverPushDeliverable()) return;

  const reqs = state.socRequests || [];
  const prev = await idb.getMeta('notified_friend_reqs');   // null on first run
  const seen = new Set(prev || []);
  await idb.setMeta('notified_friend_reqs', reqs.map((r) => r.userId));
  if (prev === null) return;                                 // seed silently

  const fresh = reqs.filter((r) => !seen.has(r.userId));
  if (fresh.length === 0) return;
  const body = fresh.length === 1
    ? `@${fresh[0].username} sent you a friend request 🦇`
    : `${fresh.length} new friend requests in the crypt`;
  await fireLocalNotification('🦇 The Plush Crypt', body, 'friend-request');
}

// New private message(s) landed while the app is open. Same stance as
// friend requests: real push covers it when confirmed deliverable; local
// is the fallback so a half-subscribed device still hears about it.
async function maybeFireDmNotification(unread) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!(await idb.getMeta('notify_enabled'))) return;
  if (await serverPushDeliverable()) return;
  // Don't buzz about a conversation the user is literally looking at.
  if (state.tab === 'home' && state.socSubTab === 'messages') return;
  const body = unread === 1 ? 'You have a new message 💌' : `${unread} unread messages in the crypt 💌`;
  await fireLocalNotification('🦇 The Plush Crypt', body, 'dm-unread');
}

// ─── Notification inbox drain (db/0085) ──────────────────────────────
// Every server-side push event also queues a `notifications` row, even when
// the recipient has no push subscription. This poll (piggybacking the 5-min
// social check) locally fires whatever real push didn't deliver — the
// uniform fallback that finally covers post events (comments, replies,
// likes, mentions, feedback, approvals) while the app is open. Tags whose
// bespoke pollers already announce them (friends, trades, DMs) are marked
// delivered but not re-shown, so nothing ever doubles up.
const QUEUE_OWNED_ELSEWHERE = (tag) =>
  !tag ? false
  : tag === 'friend-request' || tag === 'friend-accept'   // maybeFireFriendNotifications
    || tag.startsWith('dm-')                              // maybeFireDmNotification
    || tag.startsWith('trade-');                          // maybeFireTradeNotifications

let _queueDrainInFlight = false;
async function maybeFireQueuedNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!(await idb.getMeta('notify_enabled'))) return;
  if (_queueDrainInFlight) return;
  _queueDrainInFlight = true;
  try {
    const rows = await data.listUndeliveredNotifications();
    if (!rows.length) return;
    // With confirmed server push, the OS banner already showed these —
    // just clear the queue. Otherwise we ARE the delivery.
    if (!(await serverPushDeliverable())) {
      const show = rows.filter((r) => !QUEUE_OWNED_ELSEWHERE(r.tag));
      if (show.length > 3) {
        // A pile (first open in a while): one digest instead of a buzz-storm.
        await fireLocalNotification('🦇 The Plush Crypt',
          `${show.length} things happened in the crypt while you were away 🦇`, 'crypt-digest');
      } else {
        for (const r of show) await fireLocalNotification(r.title, r.body, r.tag);
      }
    }
    await data.markNotificationsDelivered(rows.map((r) => r.id));
  } catch (e) {
    console.warn('notification queue drain', e);
  } finally {
    _queueDrainInFlight = false;
  }
}

// ─── In-app notification bell (🔔, db/0085 seen_at) ──────────────────
// OS banners are transient (and desktop browsers often never get permission),
// so notifications also need a place you can LOOK: the 🔔 header icon lists
// the recent queue rows, badges the unseen count, and marks everything seen
// when opened — Facebook-style. Delivery (delivered_at) is a separate axis:
// a push that buzzed your phone still counts as unseen here until you've
// actually looked at the inbox.

// Which tab a notification lands on, by tag prefix. Mirror of sw.js
// tabForTag() — the SW is a separate scope, so keep the two in sync.
function notifTabForTag(tag) {
  if (!tag) return null;
  if (tag.startsWith('dm-') || tag === 'dm-unread') return 'messages';
  if (tag.startsWith('gift-')) return 'crypt';   // pending-gifts tray lives in My Crypt
  if (tag.startsWith('trade-') || tag.startsWith('feedback-') || tag === 'trade-action') return 'trade';
  if (tag.startsWith('admin-')) return 'admin';
  if (tag === 'photo-approved' || tag === 'catalog-approved') return 'catalog';
  if (tag === 'friend-request' || tag === 'friend-accept' ||
      tag === 'coffin-buddy' ||
      tag.startsWith('post-') || tag.startsWith('like-') || tag.startsWith('comment-')) {
    return 'home';
  }
  return null;
}

// ─── Keep the phone's bottom bar on the *screen's* bottom edge ───────────
// Amber: "the bottom bar is not sticky and it keeps moving up to the middle."
//
// Two theories have already been wrong about WHY (#188 input auto-zoom, #228
// the iOS keyboard leaving the visual viewport scrolled). The on-device
// telemetry from #229 killed the second one outright: every recorded drift had
// vvTop 0, scale 1 and an error of ±1–21px — URL-bar and overscroll noise, not
// the hundreds of pixels in the screenshot.
//
// So stop theorising about the cause and correct the SYMPTOM. Measure where the
// bar actually paints (getBoundingClientRect, which includes every transform,
// containing-block and compositing quirk in the chain) against where the bottom
// of the visible screen is. Any disagreement gets translated away. That holds
// whether the cause is a transformed ancestor stealing the containing block, a
// WebKit compositing bug, a stale layout viewport, or something we haven't
// thought of yet — none of which we have to name to cancel out.
//
// The correction is computed from the bar's RESTING position (painted position
// minus the correction already applied), so it converges in one step instead of
// oscillating. Errors under NAV_DEAD_ZONE are left alone: iOS moves the bar a
// few px legitimately as the URL bar collapses and during overscroll bounce,
// and chasing that would only make the bar jitter.
//
// Testable: `vv` is injectable so the maths can be driven without a real
// keyboard (scripts/repro-bottom-nav-viewport.mjs).
const KEYBOARD_MIN_PX = 150;   // visual viewport this much shorter than layout = keyboard
const NAV_DEAD_ZONE = 24;      // measured real-world noise tops out at 21px

function bottomNavAppliedFix() {
  const v = document.documentElement.style.getPropertyValue('--nav-fix');
  return v ? (parseFloat(v) || 0) : 0;
}

function syncBottomNavToViewport(vv = window.visualViewport) {
  const nav = document.querySelector('.bottom-nav');
  const root = document.documentElement;
  if (!nav || !vv || !nav.offsetHeight) {   // wide screens: the bar isn't shown
    root.style.removeProperty('--nav-fix');
    root.classList.remove('nav-adrift');
    nav?.classList.remove('kb-up');
    return null;
  }
  const applied = bottomNavAppliedFix();
  // Where the bar paints right now, minus what we already moved it by — i.e.
  // where the browser would put it left to its own devices, this frame.
  const restingBottom = nav.getBoundingClientRect().bottom - applied;
  // The bottom of what the user can actually see.
  const screenBottom = vv.offsetTop + vv.height;
  // A pinch-zoom shrinks the visual viewport too, but reports scale > 1; the
  // keyboard doesn't. Only the keyboard hides the bar — while zoomed it just
  // follows the visible bottom edge like always.
  const keyboardUp = (vv.scale || 1) <= 1.01
    && vv.height < root.clientHeight - KEYBOARD_MIN_PX;
  const error = Math.round(screenBottom - restingBottom);
  const fix = (keyboardUp || Math.abs(error) < NAV_DEAD_ZONE) ? 0 : error;
  nav.classList.toggle('kb-up', keyboardUp);
  // The class gates the CSS transform, so a healthy bar carries none at all.
  root.classList.toggle('nav-adrift', !!fix);
  if (fix) root.style.setProperty('--nav-fix', `${fix}px`);
  else root.style.removeProperty('--nav-fix');
  return { fix, error, keyboardUp, restingBottom, screenBottom };
}

function wireBottomNavViewport() {
  const vv = window.visualViewport;
  if (!vv) return;   // no visual-viewport API: plain fixed positioning it is
  let wasKeyboardUp = false;
  let wasAdrift = false;
  const onChange = () => {
    const r = syncBottomNavToViewport(vv);
    // Keyboard just closed: give Safari a no-op scroll so it re-clamps the
    // visual viewport to the layout one (the documented nudge for the
    // standalone bug). If it doesn't, --nav-fix is already covering for it.
    if (wasKeyboardUp && r && !r.keyboardUp && r.fix > 0) {
      window.scrollTo(window.scrollX, window.scrollY);
      requestAnimationFrame(() => syncBottomNavToViewport(vv));
    }
    wasKeyboardUp = !!r?.keyboardUp;
    // Record the first frame of a real drift (not every tick while it lasts,
    // and not the ±20px noise that burned the last cap). If the correction is
    // NOT enough, these rows are what tells us so.
    const adrift = !!r && !r.keyboardUp && Math.abs(r.error) >= NAV_DEAD_ZONE;
    if (adrift && !wasAdrift) trackBottomNavDrift(vv, r);
    wasAdrift = adrift;
  };
  vv.addEventListener('resize', onChange);
  vv.addEventListener('scroll', onChange);
  // Belt and braces: iOS doesn't reliably fire visualViewport events for every
  // transition (a stuck layout viewport after the keyboard, a PWA resumed from
  // the background), so also re-measure on the window's own events, and a few
  // times after focus leaves a field — the keyboard animates out over ~300ms
  // and the settled geometry only exists at the end of it.
  window.addEventListener('resize', onChange);
  window.addEventListener('orientationchange', onChange);
  window.addEventListener('pageshow', onChange);
  document.addEventListener('visibilitychange', onChange);
  let scrollTick = false;
  window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => { scrollTick = false; onChange(); });
  }, { passive: true });
  const settle = () => { for (const ms of [50, 200, 400, 800]) setTimeout(onChange, ms); };
  document.addEventListener('focusin', settle);
  document.addEventListener('focusout', settle);
  onChange();
}

// Anything in the bar's ancestor chain that can steal the containing block from
// a position:fixed child (transform, filter, backdrop-filter, perspective,
// contain, will-change) or clip it (overflow). Tag + up to two class names, so
// it stays non-PII. This is the diagnostic that names the cause if the
// correction above ever fails to hold.
function bottomNavAncestry(nav) {
  const out = [];
  for (let el = nav.parentElement; el && el !== document.documentElement; el = el.parentElement) {
    const cs = getComputedStyle(el);
    const odd = [];
    const backdrop = cs.backdropFilter || cs.webkitBackdropFilter;
    if (cs.transform && cs.transform !== 'none') odd.push('transform');
    if (cs.filter && cs.filter !== 'none') odd.push('filter');
    if (backdrop && backdrop !== 'none') odd.push('backdrop');
    if (cs.perspective && cs.perspective !== 'none') odd.push('perspective');
    if (cs.contain && cs.contain !== 'none') odd.push('contain');
    if (cs.willChange && cs.willChange !== 'auto') odd.push('will-change');
    if (cs.overflow !== 'visible') odd.push(`overflow:${cs.overflow}`);
    if (!odd.length) continue;
    const cls = [...el.classList].slice(0, 2).join('.');
    out.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}[${odd.join(',')}]`);
    if (out.length >= 6) break;
  }
  return out;
}

// Non-PII geometry snapshot → analytics_events (event='bottom_nav_drift'),
// capped per session so a long scroll while drifted can't flood the table.
// Read it with: select created_at, props from analytics_events
//               where event = 'bottom_nav_drift' order by created_at desc;
const BOTTOM_NAV_DRIFT_CAP = 12;
let bottomNavDriftSent = 0;
function trackBottomNavDrift(vv, r) {
  if (bottomNavDriftSent >= BOTTOM_NAV_DRIFT_CAP) return;
  bottomNavDriftSent++;
  const nav = document.querySelector('.bottom-nav');
  const rect = nav?.getBoundingClientRect();
  const cs = nav ? getComputedStyle(nav) : null;
  try {
    data.track?.('bottom_nav_drift', {
      v: 235,
      fix: r.fix, err: r.error, kb: r.keyboardUp,
      resting: Math.round(r.restingBottom), screen: Math.round(r.screenBottom),
      vvTop: Math.round(vv.offsetTop), vvH: Math.round(vv.height), vvScale: +(vv.scale || 1).toFixed(2),
      innerH: window.innerHeight, clientH: document.documentElement.clientHeight,
      navTop: Math.round(nav?.offsetTop ?? -1), navH: Math.round(nav?.offsetHeight ?? -1),
      rectBottom: Math.round(rect?.bottom ?? -1),
      // If this is anything but "fixed", the bar is in normal flow and every
      // viewport correction in the world is beside the point.
      navPos: cs?.position || null,
      offParent: nav?.offsetParent ? nav.offsetParent.tagName.toLowerCase() : null,
      anc: bottomNavAncestry(nav),
      scrollY: Math.round(window.scrollY),
      standalone: window.matchMedia?.('(display-mode: standalone)')?.matches ?? null,
      focused: document.activeElement?.tagName || null,
    });
  } catch (_) { /* diagnostics must never break the bar */ }
}

// Pull the recent inbox + paint the badge. Piggybacks the same triggers as
// the other badges (boot, the 5-min social poll, the realtime stream).
// Put the inbox under the bell. It's a top-level element (the header's
// backdrop-filter makes the header a containing block for fixed children, which
// silently threw the panel off-screen), so the anchoring that used to come free
// from `position: absolute; top: 100%` is done here instead. On phones the CSS
// sheet rules own the geometry — clear the inline values so they can.
function positionNotifPanel() {
  const panel = document.getElementById('notif-panel');
  const btn = document.getElementById('notif-btn');
  if (!panel || !btn) return;
  // Must match the bottom-nav breakpoint in styles.css, NOT PHONE_MEDIA (768px):
  // the sheet rules live in the same @media block as the bottom bar, and inline
  // top/right would out-rank them for the 769–860px band.
  if (window.matchMedia?.('(max-width: 860px)').matches) {
    panel.style.top = panel.style.right = '';
    return;
  }
  const r = btn.getBoundingClientRect();
  panel.style.top = `${Math.round(r.bottom + 8)}px`;
  panel.style.right = `${Math.round(Math.max(8, window.innerWidth - r.right))}px`;
}

async function refreshNotifBell() {
  const badge = document.getElementById('notif-badge');
  if (!badge || !window.currentUser) return;
  try {
    state._notifInbox = await data.listRecentNotifications();
    // Resolve the distinct actors once so rows can show a Facebook-style
    // avatar. Best-effort: a failed lookup just falls back to an initial.
    try {
      const ids = [...new Set((state._notifInbox || []).map((r) => r.actor_id).filter(Boolean))];
      state._notifActors = ids.length ? await data._resolveProfiles(ids) : new Map();
    } catch (_) { state._notifActors = state._notifActors || new Map(); }
  } catch (e) { console.warn('notif inbox', e); return; }
  const n = state._notifInbox.filter((r) => !r.seen_at).length;
  // Header bell and the phone's 🔔 Alerts tab show the same count.
  for (const id of ['notif-badge', 'bn-notif-badge']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.textContent = n;
    el.classList.toggle('hidden', n === 0);
  }
  // Keep an open panel current (a realtime arrival while it's up).
  const panel = document.getElementById('notif-panel');
  if (panel && !panel.classList.contains('hidden')) renderNotifPanel();
}

function renderNotifPanel() {
  const panel = document.getElementById('notif-panel');
  if (!panel) return;
  const rows = state._notifInbox || [];
  const actors = state._notifActors || new Map();
  panel.innerHTML = `
    <div class="notif-panel-head">Notifications</div>
    ${rows.length ? rows.map((r) => {
      const actor = r.actor_id ? actors.get(r.actor_id) : null;
      const avatar = actor
        ? socAvatar(actor.avatarUrl, actor.username, 'notif-avatar')
        : '<span class="soc-avatar soc-avatar-fallback notif-avatar">🦇</span>';
      // The excerpt is the whole point of the redesign: show WHAT happened.
      const excerpt = r.excerpt
        ? `<span class="notif-row-excerpt">“${escapeHtml(r.excerpt)}”</span>` : '';
      return `
      <button type="button" class="notif-row${r.seen_at ? '' : ' notif-unseen'}" data-notif-id="${escapeHtml(r.id)}">
        ${avatar}
        <span class="notif-row-main">
          <span class="notif-row-body">${escapeHtml(r.body)}</span>
          ${excerpt}
          <span class="notif-row-when">${escapeHtml(socTimeAgo(r.created_at))}</span>
        </span>
      </button>`; }).join('')
    : `<p class="notif-empty">Nothing yet. Comments, reactions, mentions, friend requests, and trade news land here. 🖤</p>`}`;
}

// Dispatch a tapped in-app notification to its target. Content events with a
// post carry a deep-link (scroll to + highlight the exact post/comment);
// everything else falls back to the tab its tag routes to.
function openNotification(row) {
  if (!row) return;
  if (row.post_id && typeof openPostDeepLink === 'function') {
    openPostDeepLink(row.post_id, row.comment_id || null);
    return;
  }
  const tab = notifTabForTag(row.tag || '');
  if (tab) goToTab(tab);
}

// Parse a notification deep-link hash ('#post-<uuid>[_c_<uuid>]', authored by
// _push_send) into its target ids. Returns null for a plain tab hash.
function parseNotifDeepLink(hash) {
  const h = (hash || '').replace(/^#/, '');
  if (!h.startsWith('post-')) return null;
  const rest = h.slice('post-'.length);
  const [postId, commentId] = rest.split('_c_');
  if (!postId) return null;
  return { postId, commentId: commentId || null };
}

let _reminderInFlight = false;
// Fire a notification ONLY when a wishlist plush actually comes back into
// stock — the event people care about. This replaced the old daily "N items
// still out of stock" nag, which fired every day just to say nothing had
// changed. We track which wishlist items were out of stock last time we
// looked; anything that was out then and is available now is a genuine
// restock, so we announce it once. No time throttle: a restock is a one-off
// transition, and the tracked set is what stops it repeating.
async function maybeFireReminder() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!(await idb.getMeta('notify_enabled'))) return;
  // scheduleReminderCheck() runs on boot, after edits, and on toggle, so two
  // calls can overlap. This synchronous guard lets only one through at a time
  // so concurrent calls can't each fire (or race the stored set).
  if (_reminderInFlight) return;
  // Stock + retirement are read from the live catalog, so a check that runs
  // before the catalog has loaded would see nothing. At boot this fires
  // before loadCatalog() resolves, so bail until the catalog is in hand — the
  // hourly interval (and the post-catalog boot call) re-runs it once loaded.
  if (!state.catalog || state.catalog.length === 0) return;
  _reminderInFlight = true;
  try {
    // Which wishlist items are OUT OF STOCK right now, keyed by catalog id.
    // The live catalog is the source of truth (the wishlist row's own
    // `outOfStock` is a snapshot from when it was added, so it goes stale).
    // Retired plush are dropped entirely: they're gone for good and can't
    // restock, so they'd otherwise sit in the tracked set forever. Items
    // without a catalog match have no live stock signal, so we can't tell.
    const oosNow = new Set();
    for (const w of state.wishlist) {
      const liveCat = w.catalogId ? catalogForItem(w) : null;
      if (!liveCat) continue;
      if (w.retired || liveCat.retired) continue;
      if (!liveCat.available) oosNow.add(w.catalogId);
    }

    const prev = await idb.getMeta('oos_wishlist');   // array of catalogIds; null on first run
    await idb.setMeta('oos_wishlist', [...oosNow]);
    // First run after enabling (or after this feature ships): seed the set
    // silently so a wishlist full of long-standing out-of-stock items doesn't
    // all "restock" at once on the very first check.
    if (prev === null) return;

    // Restocked = was out of stock last time, is available now, still on the
    // wishlist, not retired. Pull the name from the wishlist row / live
    // catalog at report time.
    const prevSet = new Set(prev);
    const restocked = [];
    for (const w of state.wishlist) {
      if (!w.catalogId || !prevSet.has(w.catalogId) || oosNow.has(w.catalogId)) continue;
      const liveCat = catalogForItem(w);
      if (!liveCat || liveCat.retired || !liveCat.available) continue;
      restocked.push(w.name || cleanCatalogName(liveCat.name));
    }
    if (restocked.length === 0) return;

    const body = restocked.length === 1
      ? `${restocked[0]} is back in stock! 🖤`
      : `${restocked.length} wishlist plushes are back in stock 🖤`;
    await fireLocalNotification('🦇 The Plush Crypt', body, 'restock-alert');
  } finally {
    _reminderInFlight = false;
  }
}

// Backup/restore removed — Supabase syncs your account across devices.

// ─── Toast ───────────────────────────────────────────────────────────
let toastTimer = null;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2400);
}

// ─── Filter + scroll persistence ─────────────────────────────────────
// Filters survive page reload via localStorage; scroll position per tab is
// kept in memory for the lifetime of the page so flipping between tabs
// always lands where you left off.
const FILTERS_KEY = 'filters';
// The active tab lives in sessionStorage (not localStorage) on purpose: it
// survives a page refresh within the same session but is cleared when the tab
// /app is closed. So a manual refresh keeps you where you were, while coming
// back fresh (a new visit) lands on the default Social tab.
const SESSION_TAB_KEY = 'activeTab';
const tabScroll = new Map();

// Capture window.scrollY before an action that triggers render() and put
// it back after the next paint, so list re-renders don't snap the user
// to the top. Use for actions that should leave the user where they
// were on the same tab (catalog Own/Want, wishlist Got It, etc.).
async function keepScroll(fn) {
  const y = window.scrollY;
  try {
    await fn();
  } finally {
    requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
  }
}

function saveFilters() {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify({
      tab: state.tab,
      colSubTab: state.colSubTab,
      filter: state.filter,
      colCategory: state.colCategory,
      colDupes: state.colDupes,
      colNoBag: state.colNoBag,
      colSort: state.colSort,
      colView: state.colView,
      wishCategory: state.wishCategory,
      wishInStock: state.wishInStock,
      wishSort: state.wishSort,
      wishView: state.wishView,
      catalogFilter: state.catalogFilter,
      catalogStatuses: [...state.catalogStatuses],
      catalogUnowned: state.catalogUnowned,
      catalogOriginal: state.catalogOriginal,
      catalogTheme: state.catalogTheme,
      catalogColor: state.catalogColor,
      catalogSort: state.catalogSort,
      // Per-section search text (each remembered independently).
      colQuery: state.colQuery,
      catQuery: state.catQuery,
      wishQuery: state.wishQuery,
      tradeFilter: state.tradeFilter,
      tradeSubTab: state.tradeSubTab,
    }));
  } catch { /* localStorage blocked or full — non-fatal */ }
  // Remember the active tab for this session only, so a refresh restores it.
  try { sessionStorage.setItem(SESSION_TAB_KEY, state.tab); } catch { /* blocked — non-fatal */ }
}

function loadFilters() {
  // Restore the active tab from sessionStorage: present only when this is a
  // refresh of an already-open session (kept you where you were), absent on a
  // fresh return so the app lands on the default Social tab. Done before the
  // filter parse so the legacy-tab migrations below also fix it up.
  try {
    const savedTab = sessionStorage.getItem(SESSION_TAB_KEY);
    if (savedTab) state.tab = savedTab;
  } catch { /* sessionStorage blocked — fall through to default tab */ }
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (typeof s !== 'object' || !s) return;
    // Copy known scalar keys, fall back to current default if missing.
    // Note: 'tab' is NOT restored from localStorage — a fresh return lands on
    // the default Social tab. (A same-session refresh restores it from
    // sessionStorage above.) Filters/sub-tabs still persist so each tab keeps
    // its settings once you switch to it.
    const scalars = [
      'colSubTab', 'filter', 'colCategory', 'colSort', 'colView', 'wishCategory', 'wishSort', 'wishView',
      'catalogFilter', 'catalogTheme', 'catalogColor', 'catalogSort',
      'colQuery', 'catQuery', 'wishQuery', 'tradeSubTab', 'tradeFilter',
    ];
    for (const k of scalars) if (k in s) state[k] = s[k];
    // Back-compat: the old single shared search ('query') seeds the collection.
    if (typeof s.query === 'string' && !('colQuery' in s)) state.colQuery = s.query;
    const bools = ['colDupes', 'colNoBag', 'wishInStock', 'catalogUnowned', 'catalogOriginal'];
    for (const k of bools) if (k in s) state[k] = !!s[k];
    if (Array.isArray(s.catalogStatuses)) state.catalogStatuses = new Set(s.catalogStatuses);
    // Legacy migration: 'pens' was a top-level tab pre-v52; users who had
    // it saved should land on Collection → Pens sub-tab instead so they
    // don't see an empty / non-existent tab.
    if (state.tab === 'pens') { state.tab = 'crypt'; state.colSubTab = 'pens'; }
    // IA v2: 'Social' → 'home'; 'My Collection' + 'Wish List' merged into the
    // 'crypt' tab (Wish List becomes a sub-tab). Map any saved value forward.
    if (state.tab === 'social') state.tab = 'home';
    if (state.tab === 'collection') state.tab = 'crypt';
    if (state.tab === 'wishlist') { state.tab = 'crypt'; state.colSubTab = 'wishlist'; }
    // The collection sub-tabs were split from 'plushies'/'pens' into
    // plushes/minis/accessories/other/pens (+ wishlist in v2). Map the old
    // plushies value and guard against any unknown stored value.
    if (state.colSubTab === 'plushies') state.colSubTab = 'plushes';
    if (!['plushes', 'minis', 'accessories', 'other', 'pens', 'wishlist'].includes(state.colSubTab)) {
      state.colSubTab = 'plushes';
    }
    // Sync the search box to whichever section we're restoring into (render()
    // also keeps it in sync on every tab/sub-tab switch).
    const searchEl = document.getElementById('search');
    const qKey = activeQueryKey();
    if (searchEl && qKey) searchEl.value = state[qKey] || '';
  } catch { /* corrupt JSON — ignore */ }
}

// ─── Catalog change feed ("Stirrings") ───────────────────────────────
// The main ticker is deliberately "things that already exist and can be — or
// could once have been — bought": new releases, restocks, sold-outs, retires.
// Concepts that don't exist yet (FYC) and pre-releases you still can't buy
// (Coming Soon) are split off into a separate "In Development" list so they
// never masquerade as a purchasable "New" bun. See splitStirrings().
const STIR_META = {
  added:     { icon: '✨', label: 'New' },
  restocked: { icon: '🔄', label: 'Restocked' },
  sold_out:  { icon: '💔', label: 'Sold out' },
  retired:   { icon: '🪦', label: 'Retired' },
  unretired: { icon: '↩️', label: 'Back' },
};
// "In Development" rows, keyed by the item's current status. Distinct icons so
// an unmade concept (🧪) reads apart from a real-but-not-yet-buyable pre-release
// (⏳) at a glance.
const STIR_DEV_META = {
  fyc:         { icon: '🧪', label: 'Concept' },
  coming_soon: { icon: '⏳', label: 'Coming Soon' },
};

const STIR_FETCH = 80;                              // wide enough to surface In-Development rows past the main churn
const STIR_MAIN_MAX = 12;                           // main list cap after aging
const STIR_MAIN_MAX_AGE_MS = 10 * 24 * 3600 * 1000; // main list ages out at 10 days
const STIR_DEV_LATEST = 5;                          // "5 latest" branch of the In-Development rule
const STIR_DEV_WEEK_MS = 7 * 24 * 3600 * 1000;      // "all in the last week" branch

// Split the raw change feed into the main ticker and the "In Development" list.
// Classification is by each item's CURRENT status (looked up in the loaded
// catalog by handle), so a concept that graduates to a real, buyable plush
// moves out of In Development on its own — no backfill, no stale tag. Pure and
// time-injected so it's unit-testable.
//   main: non-FYC / non-coming-soon events, aged to 10 days, capped.
//   dev:  FYC + Coming Soon events — all within the last week, or the latest
//         5, whichever set is larger. Each row carries a `devType` for its icon.
function splitStirrings(events, catalog, nowMs) {
  const byHandle = new Map();
  for (const c of (catalog || [])) {
    if (!c || !c.handle) continue;
    // Prefer the canonical (non-variant, non-custom) row for a handle, matching
    // how openStirringItem resolves a Stirring to its item.
    if (!byHandle.has(c.handle) || (!c.isVariant && !c.isCustom)) byHandle.set(c.handle, c);
  }
  const main = [];
  const dev = [];
  for (const e of (events || [])) {
    const item = e && e.handle ? byHandle.get(e.handle) : null;
    const status = item && typeof itemStatus === 'function' ? itemStatus(item) : null;
    // Only a plain "added" (a first appearance) is ambiguous enough to be an
    // unmade concept masquerading as "New". A restock / sold-out / retire /
    // unretire event is itself proof the item was really on sale — you can't
    // restock or retire a concept — so it stays in the main ticker even when a
    // stale Shopify 'coming soon' / 'fyc' tag makes its CURRENT status read as
    // in-development (common on non-plush merch: stickers, patches, card decks,
    // where there's no photo/lore graduation signal to clear the stale tag).
    const ambiguousNew = !e.kind || e.kind === 'added';
    if (ambiguousNew && (status === 'fyc' || status === 'coming_soon')) dev.push({ ...e, devType: status });
    else main.push(e);
  }
  const cutoff = nowMs - STIR_MAIN_MAX_AGE_MS;
  const mainShown = main
    .filter((e) => !e.created_at || +new Date(e.created_at) >= cutoff)
    .slice(0, STIR_MAIN_MAX);
  const weekCutoff = nowMs - STIR_DEV_WEEK_MS;
  const week = dev.filter((e) => e.created_at && +new Date(e.created_at) >= weekCutoff);
  const devShown = week.length > STIR_DEV_LATEST ? week : dev.slice(0, STIR_DEV_LATEST);
  return { main: mainShown, dev: devShown };
}

// Push the current store state so the DB can record changes. Only rails users
// (admins/allowlist) see the feed, so only their sessions drive the sync —
// once per session is plenty, and it bounds the cost.
async function maybeSyncCatalogEvents() {
  if (state._stirSynced) return;
  if (!(typeof data !== 'undefined' && data.featureEnabled && data.featureEnabled('feature.side_rails', false))) return;
  state._stirSynced = true;
  const items = (state.catalog || [])
    .filter((c) => c.handle && !c.isVariant && !c.variantParent && !c.isCustom)
    .map((c) => ({
      handle: c.handle,
      name: typeof cleanCatalogName === 'function' ? cleanCatalogName(c.name) : c.name,
      image: c.image || null,
      available: !!c.available,
      retired: !!c.retired,
      price: c.price ?? null,
    }));
  try { await data.syncCatalogEvents(items); } catch { /* best-effort */ }
  loadCatalogEvents();
}

async function loadCatalogEvents() {
  if (!document.body.classList.contains('rails-on')) return;
  state._stirrings = await data.listCatalogEvents(STIR_FETCH);
  renderRailStirrings();
}

// One Stirrings row. `meta` is {icon,label} — from STIR_META (main list, keyed
// by event kind) or STIR_DEV_META (In Development, keyed by the item's status).
function stirRow(e, meta) {
  const name = escapeHtml(e.name || e.handle || '');
  const handle = escapeHtml(e.handle || '');
  const q = escapeHtml(cleanCatalogName ? cleanCatalogName(e.name || e.handle || '') : (e.name || e.handle || ''));
  const when = e.created_at
    ? new Date(e.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : '';
  return `<li class="rail-stir" data-tab="catalog" data-stir-handle="${handle}" data-stir-name="${q}" role="button" title="${meta.label}: ${name} — open this item">
    <span class="rail-stir-ico">${meta.icon}</span>
    <span class="rail-stir-text">
      <span class="rail-stir-name">${name}</span>
      <span class="rail-stir-kind">${meta.label}${when ? ` · ${escapeHtml(when)}` : ''}</span>
    </span>
  </li>`;
}

// Compact "what changed in the store" ticker in the left rail. Two lists: the
// main Stirrings (real, buyable-or-once-buyable items) and, below it, an "In
// Development" list of unmade concepts (FYC) and not-yet-buyable pre-releases
// (Coming Soon). splitStirrings() does the classification + windowing.
function renderRailStirrings() {
  const el = document.getElementById('rail-stirrings');
  const homeEl = document.getElementById('home-stirrings');
  if (!el && !homeEl) return;
  const { main, dev } = splitStirrings(state._stirrings || [], state.catalog || [], Date.now());
  const sig = main.map((e) => e.id).join(',') + '|' + dev.map((e) => `${e.id}:${e.devType}`).join(',');
  const html = stirringsHtml(main, dev);
  for (const target of [el, homeEl]) {
    if (!target || target._sig === sig) continue;   // no change — skip repaint
    target._sig = sig;
    target.innerHTML = html;
  }
}

// Markup for both surfaces: the desktop left rail and the phone's Home card.
function stirringsHtml(main, dev) {
  if (!main.length && !dev.length) return '';
  const mainHtml = main.length ? `
    <div class="rail-stir-head">Stirrings 🕯️</div>
    <ul class="rail-stir-list">
      ${main.map((e) => stirRow(e, STIR_META[e.kind] || { icon: '•', label: e.kind })).join('')}
    </ul>` : '';
  const devHtml = dev.length ? `
    <div class="rail-stir-head rail-stir-subhead">In Development 🧪</div>
    <ul class="rail-stir-list">
      ${dev.map((e) => stirRow(e, STIR_DEV_META[e.devType] || { icon: '•', label: e.devType })).join('')}
    </ul>` : '';
  return mainHtml + devHtml;
}

// ─── Experimental "rails" layout (insider feature.side_rails) ────────
// The left rail is a slim identity card + vertical nav + a compose CTA; the
// right rail is a contextual companion that mirrors the stage. Everything here
// is a no-op unless body.rails-on is set (admins/allowlist) — the markup lives
// in index.html and stays display:none for everyone else.

// Header account button: the user's avatar (falling back to a heart), which
// opens the account popover. Replaces the old @name + caret pill. Kept in sync
// from render() and whenever the avatar/username changes.
function updateUserBadge() {
  const badge = document.getElementById('user-badge');
  const slot = document.getElementById('user-avatar');
  if (!badge || !slot || !window.currentUser) return;
  badge.classList.remove('hidden');
  const u = window.currentUser.username || 'you';
  badge.title = `@${u}`;
  badge.setAttribute('aria-label', `@${u} — account menu`);
  const sig = state._myAvatarUrl || '';
  if (slot._avSig === sig) return;   // avatar unchanged — skip repaint
  slot._avSig = sig;
  slot.innerHTML = state._myAvatarUrl
    ? `<img src="${escapeHtml(state._myAvatarUrl)}" alt="" class="user-avatar-img" />`
    : '<span class="user-avatar-fallback">🖤</span>';
}

// Left rail identity card — avatar, @name, a one-line vital. Clicking it jumps
// to My Crypt (delegated via the .app-shell [data-tab] handler).
function renderRailIdentity() {
  const el = document.getElementById('rail-identity');
  if (!el || !window.currentUser) return;
  const u = window.currentUser;
  const avatar = state._myAvatarUrl
    ? `<img src="${escapeHtml(state._myAvatarUrl)}" alt="" class="rail-avatar-img" />`
    : '<span class="rail-avatar-fallback">🖤</span>';
  const owned = (state.collection || []).filter(isBun).length;
  const sig = `${u.username || ''}|${state._myAvatarUrl || ''}|${owned}`;
  if (el._idSig === sig && el.childNodes.length) return;  // skip needless repaints
  el._idSig = sig;
  el.innerHTML = `
    <button class="rail-id-card" data-tab="crypt" type="button" title="View my crypt">
      <span class="rail-avatar">${avatar}</span>
      <span class="rail-id-text">
        <span class="rail-id-name">@${escapeHtml(u.username || 'you')}</span>
        <span class="rail-id-stat">${owned} ${owned === 1 ? 'bun' : 'buns'} in the crypt</span>
      </span>
    </button>`;
}

// True when the right rail is actually on screen (wide rails layout). Below the
// 1180px breakpoint the CSS hides it, so item taps fall back to the modal.
function railRightVisible() {
  return document.body.classList.contains('rails-on') && window.innerWidth > 1180;
}

// Right rail dispatcher: one slot, many faces. A selected item (master-detail)
// wins; otherwise My Crypt shows Vitals; other tabs collapse the rail.
function renderRightRail() {
  const el = document.getElementById('rail-right');
  if (!el) return;
  let detailItem = null;
  if (state.railDetailId) {
    detailItem = (state.collection || []).find((x) => x.id === state.railDetailId)
      || (state.wishlist || []).find((x) => x.id === state.railDetailId)
      || null;
    if (!detailItem) state.railDetailId = null;   // item gone (deleted) — drop it
  }
  let html = '';
  if (detailItem) {
    html = renderRailItemDetail(detailItem);
  } else if (state.railCatalogId) {
    // Catalog master-detail (the richer Lore / Set Includes / Have-Want-Buy view).
    const body = typeof catalogDetailBodyHtml === 'function' ? catalogDetailBodyHtml(state.railCatalogId, { forRail: true }) : null;
    if (body == null) state.railCatalogId = null;
    else html = `
      <section class="vitals-card rail-detail rail-catalog-detail">
        <div class="rail-detail-head">
          <h2 class="rail-head">Details</h2>
          <button class="rail-detail-close" data-rail-action="close-detail" type="button" aria-label="Close details">×</button>
        </div>
        ${body}
      </section>`;
  } else if (state.tab === 'crypt') {
    html = renderCryptVitals();
  }
  if (el._railHtml === html) return;  // identical — skip repaint (avoids thumb flicker)
  el._railHtml = html;
  el.innerHTML = html;
  el.classList.toggle('rail-right--active', !!html);
  // Collapse the reserved right-rail grid track when there's no rail content, so
  // the stage (Catalog / Trade / Admin …) gets that width back instead of a gap.
  document.querySelector('.app-shell')?.classList.toggle('has-right-rail', !!html);
}

// Right-rail master-detail panel for a collection item: photo, name, meaning,
// a few facts, and Edit (full modal) / Close. Read-only summary by design —
// the heavy edit form stays in the familiar modal.
function renderRailItemDetail(item) {
  const src = (typeof photoSrc === 'function' ? photoSrc(item) : null)
    || (typeof catalogImageFor === 'function' ? catalogImageFor(item.catalogId) : '');
  const photo = src
    ? `<img src="${escapeHtml(src)}" alt="" class="rail-detail-photo" loading="lazy" />`
    : '<div class="rail-detail-photo rail-detail-noimg">🖤</div>';

  // Wish-list items have no editor — show the whole picture, name, notes and a
  // Buy link instead of the collection's facts + Edit.
  const isWish = !(state.collection || []).some((x) => x.id === item.id);
  if (isWish) {
    return `
      <section class="vitals-card rail-detail">
        <div class="rail-detail-head">
          <h2 class="rail-head">Details</h2>
          <button class="rail-detail-close" data-rail-action="close-detail" type="button" aria-label="Close details">×</button>
        </div>
        ${photo}
        <h3 class="rail-detail-name">${escapeHtml(stripOutfitWord(item.name || ''))}</h3>
        ${itemOutOfStock(item) ? '<p class="rail-detail-product">Out of stock</p>' : ''}
        ${item.notes ? `<p class="rail-detail-meaning">${escapeHtml(item.notes)}</p>` : ''}
        ${item.url ? `<a class="rail-detail-edit" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">Buy ↗</a>` : ''}
      </section>`;
  }

  const name = item.nickname
    ? `<h3 class="rail-detail-name">${escapeHtml(item.nickname)}</h3>
       <p class="rail-detail-product">${escapeHtml(stripOutfitWord(item.name || ''))}</p>`
    : `<h3 class="rail-detail-name">${escapeHtml(stripOutfitWord(item.name || ''))}</h3>`;
  const facts = [];
  if (item.dateCollected) facts.push(['Collected', item.dateCollected]);
  if (item.acquiredHow)   facts.push(['How', item.acquiredHow]);
  if ((item.quantity || 1) > 1) facts.push(['Quantity', `×${item.quantity}`]);
  if (item.retired) facts.push(['Status', 'Retired']);
  const factsHtml = facts.length
    ? `<dl class="rail-detail-facts">${facts.map(([k, v]) =>
        `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join('')}</dl>`
    : '';
  return `
    <section class="vitals-card rail-detail">
      <div class="rail-detail-head">
        <h2 class="rail-head">Details</h2>
        <button class="rail-detail-close" data-rail-action="close-detail" type="button" aria-label="Close details">×</button>
      </div>
      ${photo}
      ${name}
      ${item.meaning ? `<p class="rail-detail-meaning">${escapeHtml(item.meaning)}</p>` : ''}
      ${factsHtml}
      <button class="rail-detail-edit" data-rail-action="edit-detail" data-id="${item.id}" type="button">Edit</button>
    </section>`;
}

// Crypt Vitals — your collection at a glance: total buns, a category split,
// pens progress, and the TOP of your wish list (priority order) as a little
// most-wanted shortlist. Deliberately NO "collect them all" % — this community
// isn't completionist. The thumbnails carry data-tab/data-subtab so the
// .app-shell handler routes a click straight to your wish list.
function renderCryptVitals() {
  const col = state.collection || [];
  // Buns = plushes + minis only. Clothing/accessories/other aren't buns.
  let plush = 0, mini = 0, acc = 0;
  for (const it of col) {
    if (isWearableItem(it)) continue;          // clothing isn't a bun
    const c = itemCategory(it);
    if (c === 'plush') plush++;
    else if (c === 'mini') mini++;
    else if (c === 'accessory') acc++;
  }
  const owned = plush + mini;

  const pensTotal = (typeof activePens === 'function' ? activePens() : []).length;
  let pensOwned = 0;
  if (state.pensOwned && state.pensOwned.forEach) state.pensOwned.forEach((n) => { if (n > 0) pensOwned++; });

  const wlAll = state.wishlist || [];
  const top = (typeof sortWishlist === 'function' ? sortWishlist(wlAll.slice(), 'manual') : wlAll).slice(0, 5);
  const wishHtml = top.length ? `
    <div class="vitals-missing">
      <div class="vitals-sub"><span>Top of your wish list</span></div>
      <div class="vitals-missing-row">
        ${top.map((it) => {
          const src = (typeof photoSrc === 'function' ? photoSrc(it) : null)
            || (typeof catalogImageFor === 'function' ? catalogImageFor(it.catalogId) : '');
          return `
          <button class="vitals-miss" data-tab="crypt" data-subtab="wishlist" type="button" title="${escapeHtml(it.name || '')}">
            ${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" />` : '<span class="no-photo">🖤</span>'}
          </button>`;
        }).join('')}
      </div>
    </div>` : '';

  return `
    <section class="vitals-card">
      <h2 class="rail-head">Crypt Vitals 🕯️</h2>
      <div class="vitals-big">
        <span class="vitals-num">${owned}</span>
        <span class="vitals-big-label">buns in the crypt</span>
      </div>
      <div class="vitals-chips">
        <span class="vitals-chip">🧸 ${plush} plush</span>
        <span class="vitals-chip">🐭 ${mini} mini</span>
        <span class="vitals-chip">🎀 ${acc} acc</span>
      </div>
      <div class="vitals-stats">
        <div class="vitals-stat"><span class="vitals-stat-n">${pensOwned}/${pensTotal}</span><span class="vitals-stat-l">pens</span></div>
        <div class="vitals-stat"><span class="vitals-stat-n">${wlAll.length}</span><span class="vitals-stat-l">wish list</span></div>
      </div>
      ${wishHtml}
    </section>`;
}

// Which per-section query the single search box is driving right now, or null
// when search doesn't apply (Pens / Trade / Home / Admin). Keeps Collection,
// Catalog, and Wish List searches independent.
function activeQueryKey() {
  if (state.tab === 'catalog') return 'catQuery';
  if (state.tab === 'crypt') {
    if (state.colSubTab === 'wishlist') return 'wishQuery';
    if (state.colSubTab === 'pens') return null;
    return 'colQuery';
  }
  return null;
}

// Switch to a top-level tab by name (home/catalog/crypt/trade), or one of the
// surfaces that live outside the header tab strip: 'messages' (the 💬 icon)
// and 'admin' (the user-menu entry). Clicks the owning control so each reuses
// its full enter logic. Returns false if the target isn't present (e.g.
// signed-out shell). Used by notification taps (hash + notification-nav).
function goToTab(tab) {
  if (tab === 'messages') {
    const dm = document.getElementById('dm-btn');
    if (dm) { dm.click(); return true; }
    return false;
  }
  if (tab === 'coven') {
    const cv = document.getElementById('coven-btn');
    if (cv) { cv.click(); return true; }
    return false;
  }
  if (tab === 'admin') {
    const item = document.querySelector('#user-menu [data-go="admin"]');
    if (item) { item.click(); return true; }
    return false;
  }
  const top = document.querySelector(`header .tabs .tab[data-tab="${tab}"]`);
  if (top) { top.click(); return true; }
  return false;
}

// Focus the catalog on a single item by name — used by the Stirrings feed so a
// change-feed entry links to the plush it refers to. We set the search box and
// clear the other catalog filters so the target is guaranteed visible whatever
// its status (a "sold out" stirring still surfaces its item, not an empty list).
// The caller switches to the catalog tab right after, so render() re-syncs the
// search input and repaints the filter chips from this state.
function focusCatalogItem(name) {
  if (!name) return;
  state.catQuery = name;
  state.catalogFilter = 'all';
  state.catalogStatuses = new Set();
  state.catalogTheme = 'all';
  state.catalogColor = 'all';
  state.catalogUnowned = false;
  state.catalogOriginal = false;
}

// Open the exact catalog item a Stirrings entry refers to. Resolves the feed's
// handle to its catalog row and opens that item's detail — the right-rail
// master-detail on the wide layout, the full modal otherwise — reusing the same
// path a catalog card's "details" tap uses. Falls back to a name-filtered
// catalog view only when the handle isn't in the loaded catalog (e.g. removed),
// so the user still lands somewhere sensible.
function openStirringItem(handle, fallbackName) {
  const raw = handle && (
    state.catalog.find((c) => c.handle === handle && !c.isVariant && !c.isCustom)
    || state.catalog.find((c) => c.handle === handle)
  );
  if (raw) {
    // Stirrings get the loud treatment: on the wide layout we light up the
    // right-rail companion *and* throw open the full modal at once, so a change
    // in the store lands right in the user's face instead of quietly in a
    // column they might not be looking at. Narrow layouts just get the modal.
    if (railRightVisible()) {
      state.railDetailId = null;
      state.railCatalogId = raw.id;
      renderRightRail();
    }
    openCatalogDetailModal(raw.id);
    return;
  }
  focusCatalogItem(fallbackName);
  goToTab('catalog');
}

// When the app is launched from a tapped notification it carries the target
// tab in the hash (./#trade). Land there, then strip the hash so a later
// manual refresh doesn't keep forcing that tab.
function handleNotificationHash() {
  const raw = location.hash || '';
  if (!raw || raw === '#') return;
  // A post deep-link ('#post-<id>[_c_<id>]') lands on the exact post; a plain
  // hash is a top-level tab. Either way, strip it after so a later manual
  // refresh doesn't keep forcing the same destination.
  const deep = parseNotifDeepLink(raw);
  if (deep) {
    if (typeof openPostDeepLink === 'function') openPostDeepLink(deep.postId, deep.commentId);
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  if (goToTabFromNotification(raw.replace(/^#/, ''))) {
    history.replaceState(null, '', location.pathname + location.search);
  }
}

// Trade notifications all point at ./#trade, but a For Sale one (an offer, a
// payment, a shipment) is useless landing on Trade → Browse. So a notification
// that opens Trade asks it to open on For Sale when something there is waiting
// on you ('auto'); '#trade-sale' asks for For Sale outright. The Trade tab's
// click handler reads state.tradeLanding once its data has loaded.
function goToTabFromNotification(tab) {
  if (tab === 'trade' || tab === 'trade-sale') {
    state.tradeLanding = tab === 'trade-sale' ? 'sale' : 'auto';
    const ok = goToTab('trade');
    if (!ok) state.tradeLanding = null;
    return ok;
  }
  return goToTab(tab);
}

// ─── Event wiring ────────────────────────────────────────────────────
function wireEvents() {
  // Typed text is never lost to a stray backdrop tap (app-core).
  wireModalDraftGuard();
  // The phone's bottom bar follows the visual viewport (iOS keyboard bug).
  wireBottomNavViewport();
  // A notification tapped while the app is already open posts us the tab to
  // show (the SW can't navigate an existing client itself).
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (!e.data || e.data.type !== 'notification-nav') return;
      // A post deep-link (from the tapped push banner) wins over the tab.
      const deep = e.data.url ? parseNotifDeepLink((e.data.url.split('#')[1] || '')) : null;
      if (deep && typeof openPostDeepLink === 'function') { openPostDeepLink(deep.postId, deep.commentId); return; }
      if (e.data.tab) goToTabFromNotification(e.data.tab);
    });
  }
  // Rails navigation is delegated: rail buttons (nav, identity card, vitals
  // thumbnails) carry data-tab but aren't bound by the .tab loop below (some are
  // rendered dynamically). Route them through the matching header tab so they
  // reuse its full enter logic (data loads, scroll restore) — single source.
  const shell = document.querySelector('.app-shell');
  if (shell) {
    shell.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (!t) return;
      // Messages and Coven are Home sub-surfaces, not top-level tabs — route
      // the bottom-nav 💬/👥 through their header icons so each pair shares
      // one enter logic.
      if (t.dataset.tab === 'messages') { document.getElementById('dm-btn')?.click(); return; }
      if (t.dataset.tab === 'coven') { document.getElementById('coven-btn')?.click(); return; }
      // Same idea for 🔔 Alerts: it's an inbox, not a tab, so hand it to the
      // header bell rather than duplicating the open + mark-seen logic.
      if (t.dataset.tab === 'notifs') { document.getElementById('notif-btn')?.click(); return; }
      // A data-subtab (e.g. the wishlist thumbnails) lands on that crypt sub-tab.
      if (t.dataset.subtab) state.colSubTab = t.dataset.subtab;
      // Stirrings feed entries open the exact item they refer to (detail rail or
      // modal), rather than just switching tabs.
      if (t.dataset.stirHandle) { openStirringItem(t.dataset.stirHandle, t.dataset.stirName || ''); return; }
      const top = document.querySelector(`header .tabs .tab[data-tab="${t.dataset.tab}"]`);
      if (top) { top.click(); return; }
      // No header tab (Admin lives in the user menu, not the top tab bar) —
      // drive it through the matching menu item so it reuses that enter logic.
      const menuItem = document.querySelector(`#user-menu [data-go="${t.dataset.tab}"]`);
      if (menuItem) menuItem.click();
    });
  }
  const railCompose = document.getElementById('rail-compose');
  if (railCompose) railCompose.addEventListener('click', () => {
    if (typeof openComposer === 'function') openComposer();
  });
  // Right-rail master-detail controls (Edit → full modal, Close → back to Vitals).
  const railRightEl = document.getElementById('rail-right');
  if (railRightEl) {
    railRightEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-rail-action]');
      if (!a) return;
      if (a.dataset.railAction === 'close-detail') {
        state.railDetailId = null;
        state.railCatalogId = null;
        renderRightRail();
      } else if (a.dataset.railAction === 'edit-detail') {
        const item = state.collection.find((x) => x.id === a.dataset.id);
        if (item) openModal('collection', item);
      }
    });
    // Catalog detail in the rail carries the normal card actions (Have / Want /
    // Buy / admin edit) — route them through the same handler the cards use.
    railRightEl.addEventListener('click', onCardClick);
  }

  document.querySelectorAll('.tab').forEach((t) => {
    t.addEventListener('click', async () => {
      // Remember the scroll position of the tab we're leaving so we can
      // restore it when the user comes back.
      tabScroll.set(state.tab, window.scrollY);
      state.railDetailId = null;   // leaving the tab closes any rail master-detail
      state.railCatalogId = null;
      state.tab = t.dataset.tab;
      data.track?.('tab_view', { tab: state.tab });   // feature-engagement signal (db/0078)
      if (state.tab === 'trade') {
        state.tradeSubTab = 'browse';   // always land on Browse (item 21)
        const landing = state.tradeLanding;   // set by a tapped notification
        state.tradeLanding = null;
        await loadTradeData();          // refresh from server on enter
        // …unless a notification brought us here and For Sale is what it's about.
        if (landing && marketEnabled() && (landing === 'sale' || marketTurnCount() > 0)) {
          state.tradeSubTab = 'sale';
          if (marketTurnCount() > 0) state.saleFilter = 'offers';
        }
      }
      if (state.tab === 'home') {
        state.socProfile = null;       // always land on the feed, not a stale profile
        state.socSubTab = 'feed';
        await loadSocialData();
      }
      if (state.tab === 'crypt') {
        // My Crypt's masthead reads the my-profile cache; refresh it on enter.
        await loadMyProfileCache();
      }
      if (state.tab === 'admin') {
        state.adminUserView = null;
        await loadAdminUsers();
      }
      render();
      // Defer to next frame so the new tab's grid has laid out.
      requestAnimationFrame(() => {
        // A notification deep-link into the feed owns the scroll — don't restore
        // the saved position on top of it (that's what used to land you at the
        // old feed spot instead of the linked comment). openPostDeepLink clears
        // the flag once it's centered.
        if (state.tab === 'home' && state._pendingDeepLink) return;
        window.scrollTo({ top: tabScroll.get(state.tab) || 0, behavior: 'instant' });
      });
      saveFilters();
    });
  });

  // Collection sub-tabs (Plushies / Pens). Scroll is tracked per
  // sub-tab using a composite key so the lists keep their places.
  document.querySelectorAll('#collection-subtabs .subtab').forEach((s) => {
    s.addEventListener('click', () => {
      const key = `collection:${state.colSubTab}`;
      tabScroll.set(key, window.scrollY);
      state.railDetailId = null;   // changing sub-tab closes any rail master-detail
      state.railCatalogId = null;
      state.colSubTab = s.dataset.colSubtab;
      render();
      requestAnimationFrame(() => {
        const nextKey = `collection:${state.colSubTab}`;
        window.scrollTo({ top: tabScroll.get(nextKey) || 0, behavior: 'instant' });
      });
      saveFilters();
    });
  });

  // Collection filters: native selects + a details/checkbox group for the
  // multi-select toggles. Each select fires 'change'; each checkbox fires
  // 'change' too.
  const wireSelect = (id, target) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => { state[target] = el.value; render(); });
  };
  wireSelect('col-state', 'filter');
  wireSelect('col-view', 'colView');
  // Compact list view is desktop-only (hidden + forced off on phones). Re-render
  // when crossing that breakpoint so a desktop→phone resize drops back to cards,
  // and back to the saved compact layout when widening again.
  const phoneMq = window.matchMedia(PHONE_MEDIA);
  const onPhoneBreakpoint = () => render();
  if (phoneMq.addEventListener) phoneMq.addEventListener('change', onPhoneBreakpoint);
  else if (phoneMq.addListener) phoneMq.addListener(onPhoneBreakpoint);
  // Sort menu: switching to any sort other than "My order" leaves arrange mode
  // (you can't drag a date/name-sorted list into a custom order).
  const sortSel = document.getElementById('col-sort');
  if (sortSel) sortSel.addEventListener('change', () => {
    state.colSort = sortSel.value;
    if (state.colSort !== 'manual') state.arranging = false;
    render();
  });
  // Arrange button: tap to start arranging (which switches the view to the
  // saved "My order" so you're dragging the real order), tap again when done.
  // Finishing leaves the collection *showing* My order — it just turns off the
  // live drag handles — so the order you set sticks (item 20).
  const arrangeBtn = document.getElementById('col-arrange');
  if (arrangeBtn) arrangeBtn.addEventListener('click', () => {
    if (state.arranging) {
      state.arranging = false;          // done — keep colSort on 'manual' so the order shows
    } else {
      state.arranging = true;
      state.colSort = 'manual';
    }
    render();
  });
  // Bulk editor: the toolbar button, the in-grid nudge, and the modal's own
  // controls. Selection lives in state.bulkSel (the list re-renders as you
  // filter), so the change handler is the only place that writes it.
  document.getElementById('col-bulk')?.addEventListener('click', openBulkEditor);
  document.getElementById('collection-grid').addEventListener('click', (e) => {
    // A nudge can name the scope it's nagging about, so the editor opens
    // already filtered to those rows.
    const open = e.target.closest('[data-bulk-open]');
    if (open) { openBulkEditor(open.dataset.bulkOpen || null); return; }
    if (e.target.closest('[data-acquire-confirm]')) confirmAcquireBackfill();
  });
  const bulkModal = document.getElementById('bulk-modal');
  if (bulkModal) {
    bulkModal.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-bulk]')) closeBulkEditor();
    });
    bulkModal.addEventListener('change', (e) => {
      const cb = e.target.closest('.bulk-check');
      if (!cb) return;
      if (cb.checked) state.bulkSel.add(cb.dataset.bulkId);
      else state.bulkSel.delete(cb.dataset.bulkId);
      cb.closest('.bulk-row')?.classList.toggle('selected', cb.checked);
      syncBulkApply();
    });
  }
  document.getElementById('bulk-search')?.addEventListener('input', (e) => {
    state.bulkQuery = e.target.value;
    renderBulkList();
  });
  document.getElementById('bulk-scope')?.addEventListener('change', (e) => {
    state.bulkScope = e.target.value;
    renderBulkList();
  });
  document.getElementById('bulk-select-all')?.addEventListener('click', () => bulkSelectVisible(true));
  document.getElementById('bulk-select-none')?.addEventListener('click', () => bulkSelectVisible(false));
  document.getElementById('bulk-apply')?.addEventListener('click', applyBulkEdit);

  document.querySelectorAll('#col-extras input[data-col-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.dataset.colToggle === 'dupes') state.colDupes = cb.checked;
      else if (cb.dataset.colToggle === 'nobag') state.colNoBag = cb.checked;
      syncCollectionChips();
      render();
    });
  });

  // Wishlist filters
  wireSelect('wish-cat', 'wishCategory');
  wireSelect('wish-view', 'wishView');
  // Sort menu mirrors the collection: leaving "My order" turns off arrange mode.
  const wishSortSel = document.getElementById('wish-sort');
  if (wishSortSel) wishSortSel.addEventListener('change', () => {
    state.wishSort = wishSortSel.value;
    if (state.wishSort !== 'manual') state.wishArranging = false;
    render();
  });
  // Arrange button: start dragging (snaps the sort to "My order"); tap again
  // when done — the saved priority order keeps showing.
  const wishArrangeBtn = document.getElementById('wish-arrange');
  if (wishArrangeBtn) wishArrangeBtn.addEventListener('click', () => {
    if (state.wishArranging) {
      state.wishArranging = false;
    } else {
      state.wishArranging = true;
      state.wishSort = 'manual';
    }
    render();
  });
  document.querySelectorAll('#wish-extras input[data-wish-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.dataset.wishToggle === 'instock') state.wishInStock = cb.checked;
      syncWishlistChips();
      render();
    });
  });

  // Catalog filters
  wireSelect('cat-category-sel', 'catalogFilter');
  wireSelect('cat-sort', 'catalogSort');
  document.querySelectorAll('#cat-status-multi input[data-cat-status]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const s = cb.dataset.catStatus;
      if (cb.checked) state.catalogStatuses.add(s);
      else state.catalogStatuses.delete(s);
      syncCatalogChips();
      render();
    });
  });
  document.querySelectorAll('#cat-extras input[data-cat-toggle]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.dataset.catToggle === 'unowned') state.catalogUnowned = cb.checked;
      else if (cb.dataset.catToggle === 'original') state.catalogOriginal = cb.checked;
      syncCatalogChips();
      render();
    });
  });

  // Clear filters buttons (per tab)
  document.querySelectorAll('[data-clear-tab]').forEach((btn) => {
    btn.addEventListener('click', () => clearTabFilters(btn.dataset.clearTab));
  });

  // Active-filters bar: keep the per-pill click-to-drop affordance.
  document.getElementById('active-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-clear]');
    if (btn) clearFilter(btn.dataset.clear);
  });

  const themeEl = document.getElementById('cat-theme');
  if (themeEl) {
    themeEl.addEventListener('change', () => {
      state.catalogTheme = themeEl.value;
      render();
    });
  }
  const colorEl = document.getElementById('cat-color');
  if (colorEl) {
    colorEl.addEventListener('change', () => {
      state.catalogColor = colorEl.value;
      render();
    });
  }

  // Search is per-section: route the input to whichever section is showing so
  // the text doesn't leak between Collection / Catalog / Wish List, and each
  // restores its own on return (render() re-syncs the box — see below).
  // Debounce the re-render: each keystroke used to re-filter + re-sort the
  // whole catalog/collection and rebuild the grid innerHTML synchronously,
  // making typing janky on large lists. The query state is updated
  // immediately (so the box + the debounced render both see the latest
  // text); only the expensive render is coalesced. Mirrors the friends
  // search debounce in app-social.js.
  let _searchDebounce;
  document.getElementById('search').addEventListener('input', (e) => {
    const key = activeQueryKey();
    if (key) state[key] = e.target.value;
    clearTimeout(_searchDebounce);
    _searchDebounce = setTimeout(render, 160);
  });

  document.getElementById('check-restocks').addEventListener('click', checkAllRestocks);
  // Share links (db/0089): read-only public pages for the wish list / crypt.
  document.getElementById('wish-share')?.addEventListener('click', () => openShareListModal('wishlist'));
  document.getElementById('col-share')?.addEventListener('click', () => openShareListModal('collection'));
  document.getElementById('acct-notify-recheck')?.addEventListener('click', recheckNotifyPermission);
  const notifyChk = document.getElementById('acct-notify');
  if (notifyChk) notifyChk.addEventListener('change', async () => {
    await toggleNotifications();
    await updateNotifyButton();   // resync (e.g. if permission was denied, revert the box)
  });

  document.querySelectorAll('[data-close]').forEach((el) =>
    el.addEventListener('click', closeModal)
  );

  document.getElementById('plushie-form').addEventListener('submit', submitForm);
  document.getElementById('modal-remove').addEventListener('click', async () => {
    if (!state.editingId) return;
    const ok = await removeCollectionItem(state.editingId);
    if (ok) closeModal();
  });

  // Gifts (db/0096). The present checkbox pins visibility; "Send as a gift"
  // hands off to the gift modal; the note-clear button drops a received note.
  document.getElementById('f-present')?.addEventListener('change', syncPresentVisibility);
  // Oddful reason: show/hide on acquired-how change; the bag quick-picks set the
  // bag's state in the accessories checklist (no bag → Missing, damaged → Damaged).
  document.getElementById('f-acquired')?.addEventListener('change', syncOddfulField);
  document.querySelectorAll('[data-oddful-bag]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const stateVal = btn.dataset.oddfulBag;
      const bagSel = [...document.querySelectorAll('#accessory-checklist select[data-accessory-key]')]
        .find((s) => /\bbag\b/i.test(s.dataset.accessoryKey));
      if (bagSel) { bagSel.value = stateVal; toast(stateVal === 'damaged' ? 'Bag marked damaged.' : 'Bag marked missing.'); }
      else toast('No bag on this one to mark.');
    }));
  document.getElementById('modal-send-gift')?.addEventListener('click', () => {
    const item = state.collection.find((x) => x.id === state.editingId);
    if (!item) return;
    closeModal();
    openGiftModal(item);
  });
  document.getElementById('gift-note-clear')?.addEventListener('click', async () => {
    const id = state.editingId;
    if (!id) return;
    try {
      await data.clearGiftMessage(id);
      document.getElementById('field-gift-note')?.classList.add('hidden');
      await loadAll();
      toast('Note removed.');
    } catch (err) { console.error('clearGiftMessage', err); toast('Could not remove the note.'); }
  });
  // Send-gift modal: close affordances + the send button.
  document.querySelectorAll('[data-close-gift]').forEach((el) =>
    el.addEventListener('click', () => { hideEl('gift-modal'); state.giftDraft = null; }));
  document.getElementById('gift-modal').addEventListener('click', (e) => {
    if (e.target.id === 'gift-send') sendGiftFromModal();
  });

  // Reflect the chosen photo filename next to the picker.
  document.getElementById('f-photo').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    document.getElementById('f-photo-name').textContent = file ? '✓ ' + file.name : '';
  });

  document.getElementById('collection-grid').addEventListener('click', onCardClick);
  // Drag-and-drop manual reordering (item 20) — active only in 'My order' mode
  // where cards carry data-reorder-id. Touch users use the ▲▼ arrows instead.
  const colGrid = document.getElementById('collection-grid');
  colGrid.addEventListener('dragstart', (e) => {
    const card = e.target.closest('[data-reorder-id]');
    if (!card) return;
    state._dragId = card.dataset.reorderId;
    card.classList.add('dragging');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  colGrid.addEventListener('dragover', (e) => {
    if (state._dragId) e.preventDefault();
  });
  colGrid.addEventListener('dragend', () => {
    colGrid.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    state._dragId = null;
  });
  colGrid.addEventListener('drop', async (e) => {
    if (!state._dragId) return;
    e.preventDefault();
    const target = e.target.closest('[data-reorder-id]');
    const dragId = state._dragId;
    state._dragId = null;
    colGrid.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    if (target && target.dataset.reorderId !== dragId) {
      await dropReorder(dragId, target.dataset.reorderId);
    }
  });
  document.getElementById('unworn-clothing-grid').addEventListener('click', onCardClick);
  document.getElementById('wishlist-grid').addEventListener('click', onCardClick);
  document.getElementById('catalog-grid').addEventListener('click', onCardClick);

  // Wish-list drag-and-drop (same mechanics as the collection grid, item 20).
  const wishGrid = document.getElementById('wishlist-grid');
  wishGrid.addEventListener('dragstart', (e) => {
    const card = e.target.closest('[data-reorder-id]');
    if (!card) return;
    state._dragId = card.dataset.reorderId;
    card.classList.add('dragging');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  wishGrid.addEventListener('dragover', (e) => { if (state._dragId) e.preventDefault(); });
  wishGrid.addEventListener('dragend', () => {
    wishGrid.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    state._dragId = null;
  });
  wishGrid.addEventListener('drop', async (e) => {
    if (!state._dragId) return;
    e.preventDefault();
    const target = e.target.closest('[data-reorder-id]');
    const dragId = state._dragId;
    state._dragId = null;
    wishGrid.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    if (target && target.dataset.reorderId !== dragId) {
      await dropReorderWish(dragId, target.dataset.reorderId);
    }
  });

  // Add-your-own clothing: open from the closet header, plus modal wiring.
  document.getElementById('add-custom-clothing-btn').addEventListener('click', (e) => {
    openCustomClothingModal(e.currentTarget.dataset.scale || 'full');
  });
  document.getElementById('custom-clothing-modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-close-cc]')) closeCustomClothingModal();
  });
  document.getElementById('custom-clothing-form').addEventListener('submit', submitCustomClothing);
  document.getElementById('cc-photo').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    document.getElementById('cc-photo-name').textContent = file ? '✓ ' + file.name : '';
  });

  // Wearer picker modal — pick a plush to attach an accessory to.
  document.getElementById('wearer-modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-close-wearer]')) { closeWearerModal(); return; }
    const pick = e.target.closest('[data-action="pick-wearer"]');
    if (pick) setWearer(pick.dataset.accId, pick.dataset.plushId);
  });
  // The detail modal also renders data-action buttons (Have, Want, Buy,
  // admin Edit). Wire them through the same dispatcher.
  document.getElementById('catalog-detail-modal').addEventListener('click', onCardClick);

  // Trade tab wiring
  document.querySelectorAll('.subtab').forEach((s) => {
    s.addEventListener('click', () => setTradeSubTab(s.dataset.subtab));
  });
  document.getElementById('trade-view').addEventListener('click', onTradeClick);
  document.getElementById('trade-view').addEventListener('click', onTradeFilterClick);
  document.getElementById('admin-view').addEventListener('click', onAdminClick);
  // The admin queue + dispute review modals live OUTSIDE #admin-view
  // (top-level siblings) so their clicks don't bubble to the handler
  // above. Bind those modals to the same dispatcher so Approve /
  // Reject / Merge / Resolve buttons fire.
  document.getElementById('admin-queue-modal').addEventListener('click', onAdminClick);
  document.getElementById('dispute-review-modal')?.addEventListener('click', onAdminClick);
  // The catalog override modal hosts the community/extra photos manager
  // (Add / Delete use data-admin-action), so bind it to the same dispatcher.
  document.getElementById('catalog-override-modal')?.addEventListener('click', onAdminClick);

  // Offer modal
  document.querySelectorAll('[data-close-offer]').forEach((el) =>
    el.addEventListener('click', closeOfferModal)
  );
  document.getElementById('offer-send').addEventListener('click', sendOffer);
  document.getElementById('offer-builder').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-picker]');
    if (!btn) return;
    pickerAdjust(btn.dataset.picker, btn.dataset.id, parseInt(btn.dataset.delta, 10));
  });

  // Trade-list modal (quantity + required real proof photos).
  document.querySelectorAll('[data-close-tradelist]').forEach((el) =>
    el.addEventListener('click', closeTradeListModal)
  );
  document.getElementById('tl-add-photo').addEventListener('click', () =>
    document.getElementById('tl-photo-input').click()
  );
  document.getElementById('tl-photo-input').addEventListener('change', async (e) => {
    await onTradeListAddPhotos(e.target.files);
    e.target.value = '';   // allow re-picking the same file
  });
  document.getElementById('tl-photos').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tl-remove]');
    if (btn) removeTradeListPhoto(parseInt(btn.dataset.tlRemove, 10));
  });
  document.getElementById('tl-suggestion').addEventListener('click', (e) => {
    if (e.target.closest('#tl-use-collection')) useCollectionPhoto();
  });
  document.getElementById('tl-extras').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tl-extra]');
    if (btn) setTradeListExtra(parseInt(btn.dataset.tlExtra, 10), btn.dataset.tlExtraVal === 'yes');
  });
  document.getElementById('tl-save').addEventListener('click', saveTradeList);

  // For Sale: sell modal (list / edit) and offer modal (offer / counter).
  document.querySelectorAll('[data-close-sell]').forEach((el) =>
    el.addEventListener('click', closeSellModal)
  );
  document.getElementById('ms-add-photo').addEventListener('click', () =>
    document.getElementById('ms-photo-input').click()
  );
  document.getElementById('ms-photo-input').addEventListener('change', async (e) => {
    await onSellAddPhotos(e.target.files);
    e.target.value = '';
  });
  document.getElementById('ms-photos').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ms-remove]');
    if (btn) removeSellPhoto(parseInt(btn.dataset.msRemove, 10));
  });
  document.getElementById('ms-extras').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ms-extra]');
    if (btn) setSellExtra(parseInt(btn.dataset.msExtra, 10), btn.dataset.msExtraVal === 'yes');
  });
  document.getElementById('ms-price').addEventListener('input', renderSellFees);
  document.getElementById('ms-services').addEventListener('change', (e) => {
    const box = e.target.closest('[data-ms-service]');
    if (box) toggleSellService(box.dataset.msService, box.checked);
  });
  document.getElementById('ms-shipfrom').addEventListener('click', (e) => {
    if (e.target.closest('[data-action="ms-shipfrom-edit"]')) editSellShipFrom();
  });
  document.querySelectorAll('[data-close-sterms]').forEach((el) =>
    el.addEventListener('click', closeSellerTerms)
  );
  document.getElementById('st-check').addEventListener('change', (e) => {
    document.getElementById('st-accept').disabled = !e.target.checked;
  });
  document.getElementById('st-accept').addEventListener('click', acceptSellerTerms);
  document.querySelectorAll('[data-close-mpay]').forEach((el) =>
    el.addEventListener('click', closeMarketPayModal)
  );
  document.getElementById('mp-rates').addEventListener('click', fetchMarketRates);
  document.getElementById('mp-options').addEventListener('change', (e) => {
    const r = e.target.closest('[data-mp-rate]');
    if (r) chooseMarketRate(r.dataset.mpRate);
  });
  document.querySelector('#market-pay-modal .mp-address').addEventListener('input', clearMarketRates);
  document.getElementById('mp-pay').addEventListener('click', payMarketOrder);
  document.getElementById('ms-save').addEventListener('click', saveSellListing);
  document.querySelectorAll('[data-close-mproblem]').forEach((el) =>
    el.addEventListener('click', closeMarketProblemModal)
  );
  document.getElementById('mpr-note').addEventListener('input', renderMarketProblemCount);
  document.getElementById('mpr-send').addEventListener('click', sendMarketProblem);
  document.querySelectorAll('[data-close-moffer]').forEach((el) =>
    el.addEventListener('click', closeMarketOfferModal)
  );
  document.getElementById('mo-amount').addEventListener('input', renderMarketOfferHint);
  document.getElementById('mo-send').addEventListener('click', sendMarketOffer);

  // Feedback modal — three structured thumbs.
  document.querySelectorAll('[data-close-feedback]').forEach((el) =>
    el.addEventListener('click', closeFeedbackModal)
  );
  document.querySelectorAll('#feedback-modal .thumb-row').forEach((row) => {
    const cat = row.dataset.category;
    row.querySelectorAll('.thumb-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setFeedbackRating(cat, btn.dataset.value === 'up');
      });
    });
  });
  document.getElementById('feedback-submit').addEventListener('click', submitFeedback);

  // Mini-profile popover — opens whenever a [data-mini-uid] element is
  // clicked anywhere in the app. Single delegated listener avoids
  // re-wiring after every render.
  document.body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-mini-uid]');
    if (t) { e.preventDefault(); openMiniProfile(t.dataset.miniUid); }
  });
  document.querySelectorAll('[data-close-mini]').forEach((el) =>
    el.addEventListener('click', closeMiniProfile)
  );

  // Account dropdown under the user badge (replaces the old direct-to-modal
  // click). Houses View my crypt / Account / Admin (is_admin only) / Sign out.
  const userBadge = document.getElementById('user-badge');
  const userMenu = document.getElementById('user-menu');
  const closeUserMenu = () => {
    userMenu.classList.add('hidden');
    userBadge.setAttribute('aria-expanded', 'false');
  };
  userBadge.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = userMenu.classList.contains('hidden');
    userMenu.classList.toggle('hidden', !open);
    userBadge.setAttribute('aria-expanded', open ? 'true' : 'false');
    // Admin entry mirrors the old hidden admin tab's is_admin gate — now also
    // shown to moderators, who get a reports-only view of the console.
    document.getElementById('menu-admin').classList.toggle('hidden', !window.currentUser?.canModerate);
  });
  document.addEventListener('click', (e) => {
    if (userMenu.classList.contains('hidden')) return;
    if (!userMenu.contains(e.target) && !userBadge.contains(e.target)) closeUserMenu();
  });
  userMenu.addEventListener('click', async (e) => {
    const item = e.target.closest('[data-go]');
    if (!item) return;
    closeUserMenu();
    const go = item.dataset.go;
    if (go === 'profile') { openProfileModal(); return; }
    if (go === 'settings') { openSettingsModal(); return; }
    if (go === 'invite') { shareApp(); return; }
    if (go === 'signout') { handleSignOut(); return; }
    // crypt | admin — switch tabs the same way a .tab click would.
    tabScroll.set(state.tab, window.scrollY);
    state.tab = go;
    if (go === 'crypt') await loadMyProfileCache();
    if (go === 'admin') { state.adminUserView = null; await loadAdminUsers(); }
    render();
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    saveFilters();
  });

  // Coven (friends / requests) — ambient header icon. Lands on Home and opens
  // the friends surface (the old Social → Friends sub-tab).
  document.getElementById('coven-btn').addEventListener('click', async () => {
    tabScroll.set(state.tab, window.scrollY);
    state.tab = 'home';
    state.socProfile = null;
    await loadSocialData();
    state.socSubTab = 'friends';
    render();
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    saveFilters();
  });

  // Messages (💬) — same ambient pattern as the Coven icon: land on Home,
  // open the thread list (or straight back into the conversation that was
  // open before, if any — matches Messenger's "resume where you were").
  document.getElementById('dm-btn')?.addEventListener('click', async () => {
    tabScroll.set(state.tab, window.scrollY);
    state.tab = 'home';
    state.socProfile = null;
    state.socSubTab = 'messages';
    try { await loadDmThreads(); } catch (e) { console.warn('dm threads', e); }
    render();
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    saveFilters();
  });

  // Notification bell (🔔) — dropdown inbox, same popover manners as the
  // account menu: toggle on the button, click-away closes, one open at once.
  const notifBtn = document.getElementById('notif-btn');
  const notifPanel = document.getElementById('notif-panel');
  if (notifBtn && notifPanel) {
    const closeNotifPanel = () => {
      notifPanel.classList.add('hidden');
      notifBtn.setAttribute('aria-expanded', 'false');
    };
    notifBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!notifPanel.classList.contains('hidden')) { closeNotifPanel(); return; }
      positionNotifPanel();
      notifPanel.classList.remove('hidden');
      notifBtn.setAttribute('aria-expanded', 'true');
      if (!state._notifInbox) await refreshNotifBell();
      renderNotifPanel();
      // Opening the inbox = you've seen what's in it: clear the badge and
      // stamp the rows (this open still shows them highlighted; the next
      // one won't).
      const unseen = (state._notifInbox || []).filter((r) => !r.seen_at);
      if (unseen.length) {
        document.getElementById('notif-badge')?.classList.add('hidden');
        document.getElementById('bn-notif-badge')?.classList.add('hidden');
        try { await data.markNotificationsSeen(unseen.map((r) => r.id)); } catch (err) { console.warn('notif seen', err); }
        const stamp = new Date().toISOString();
        unseen.forEach((r) => { r.seen_at = stamp; });
      }
    });
    document.addEventListener('click', (e) => {
      if (notifPanel.classList.contains('hidden')) return;
      // The phone's 🔔 Alerts tab opens this by clicking the bell — but the
      // real click keeps bubbling to here, and without this the panel would
      // close in the same gesture that opened it.
      if (e.target.closest?.('[data-tab="notifs"]')) return;
      if (!notifPanel.contains(e.target) && !notifBtn.contains(e.target)) closeNotifPanel();
    });
    notifPanel.addEventListener('click', (e) => {
      const el = e.target.closest('[data-notif-id]');
      if (!el) return;
      closeNotifPanel();
      const row = (state._notifInbox || []).find((r) => r.id === el.dataset.notifId);
      openNotification(row);
    });
  }

  // Catalog item create + suggest photo + admin queue modals.
  document.querySelectorAll('[data-close-catalog-item]').forEach((el) =>
    el.addEventListener('click', () => hideEl('catalog-item-modal'))
  );
  document.querySelectorAll('[data-close-catalog-detail]').forEach((el) =>
    el.addEventListener('click', () => hideEl('catalog-detail-modal'))
  );
  document.querySelectorAll('[data-close-bundle-picker]').forEach((el) =>
    el.addEventListener('click', () => hideEl('bundle-picker-modal'))
  );
  document.getElementById('bundle-picker-form').addEventListener('submit', submitBundlePickerForm);
  // Merge tool wiring.
  document.querySelectorAll('[data-close-catalog-merge]').forEach((el) =>
    el.addEventListener('click', () => hideEl('catalog-merge-modal'))
  );
  document.getElementById('cm-search').addEventListener('input', onMergeSearchInput);
  document.getElementById('cm-results').addEventListener('click', (e) => {
    const t = e.target.closest('[data-merge-id]');
    if (t) onMergeSelectWinner(t.dataset.mergeId, t.dataset.mergeName, t.dataset.mergeHandle);
  });
  document.getElementById('cm-submit').addEventListener('click', submitCatalogMerge);
  document.getElementById('catalog-item-form').addEventListener('submit', submitCatalogItemForm);
  // Shopify catalog overrides (admin lore / symbolism / Set Includes edits).
  document.querySelectorAll('[data-close-catalog-override]').forEach((el) =>
    el.addEventListener('click', () => hideEl('catalog-override-modal'))
  );
  document.getElementById('catalog-override-form').addEventListener('submit', submitCatalogOverrideForm);
  document.getElementById('co-image').addEventListener('change', updateCoverPhotoPreview);
  // Public 'Suggest a plushie' button on the catalog toolbar.
  document.getElementById('suggest-plushie-btn')?.addEventListener('click', () => openCatalogItemModal('user'));
  // Photo source tabs (admin-only) + user picker autocomplete + plushie thumb click.
  document.querySelectorAll('.ci-source-tab').forEach((b) =>
    b.addEventListener('click', () => setSourceTab(b.dataset.ciSource))
  );
  document.getElementById('ci-pick-user').addEventListener('input', onPickUserInput);
  document.getElementById('ci-pick-user-list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-pick-uid]');
    if (t) onPickUserSelect(t.dataset.pickUid, t.dataset.pickUsername);
  });
  document.getElementById('ci-pick-plushie-list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-pick-photo-path]');
    if (t) onPickPlushieSelect(t.dataset.pickPhotoPath, t.dataset.pickName);
  });
  document.querySelectorAll('[data-close-suggest-photo]').forEach((el) =>
    el.addEventListener('click', () => hideEl('suggest-photo-modal'))
  );
  document.getElementById('suggest-photo-form').addEventListener('submit', submitSuggestPhotoForm);
  document.querySelectorAll('[data-close-admin-queue]').forEach((el) =>
    el.addEventListener('click', () => hideEl('admin-queue-modal'))
  );
  document.querySelectorAll('[data-close-dispute-stmt]').forEach((el) =>
    el.addEventListener('click', () => hideEl('dispute-statement-modal'))
  );
  document.getElementById('dispute-statement-form').addEventListener('submit', submitDisputeStatementForm);
  document.getElementById('report-form').addEventListener('submit', submitReport);
  document.querySelectorAll('[data-close-report]').forEach((el) =>
    el.addEventListener('click', () => hideEl('report-modal'))
  );
  document.querySelectorAll('[data-close-dispute-review]').forEach((el) =>
    el.addEventListener('click', () => hideEl('dispute-review-modal'))
  );

  // Account modal
  document.querySelectorAll('[data-close-account]').forEach((el) =>
    el.addEventListener('click', closeAccountModal)
  );
  document.getElementById('acct-save-username').addEventListener('click', saveUsername);
  document.getElementById('acct-save-email').addEventListener('click', saveEmail);
  document.getElementById('acct-save-address').addEventListener('click', saveDefaultAddress);
  document.getElementById('acct-save-profile').addEventListener('click', saveAccountProfile);
  document.getElementById('acct-save-name').addEventListener('click', saveAccountName);
  document.getElementById('acct-avatar').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) { state._acctAvatarBlob = null; syncAcctAvatarPreview(); return; }
    try {
      state._acctAvatarBlob = await compressPickedPhoto(file);
      document.getElementById('acct-avatar-name').textContent = '✓ ' + file.name;
      syncAcctAvatarPreview();
    } catch (err) { toast(err.message); }
  });

  document.getElementById('acct-theme').addEventListener('change', (e) => setTheme(e.target.value));
  document.getElementById('acct-default-visibility')?.addEventListener('change', async (e) => {
    const v = e.target.value;
    try {
      await data.updateMyProfile({ defaultItemVisibility: v });
      state._myDefaultItemVisibility = v;
      toast('Default visibility saved. 🖤');
    } catch (err) { console.error('save default visibility', err); toast('Could not save that setting.'); }
  });
  document.getElementById('theme-btn').addEventListener('click', () => {
    // Debounce: this is a *relative* toggle, so if the handler ever fires
    // twice for one tap (stacked listeners from a re-run, a synthesized
    // click on touch, etc.) the two flips cancel out and the theme
    // appears not to change. Swallow a second invocation within 300ms.
    const now = Date.now();
    if (now - (window._lastThemeToggle || 0) < 300) return;
    window._lastThemeToggle = now;
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    setTheme(current === 'dark' ? 'light' : 'dark');
  });
  syncThemeButton();
  document.getElementById('acct-share').addEventListener('click', () => {
    closeAccountModal();
    openShareModal();
  });
  document.getElementById('acct-signout').addEventListener('click', () => {
    closeAccountModal();
    handleSignOut();
  });
  // Delete account — opens the exit survey + final confirm (app-account.js).
  document.getElementById('acct-delete')?.addEventListener('click', openDeleteAccountModal);
  document.getElementById('delacct-confirm')?.addEventListener('click', submitAccountDeletion);
  document.querySelectorAll('[data-close-delacct]').forEach((el) =>
    el.addEventListener('click', closeDeleteAccountModal));
  // Demo mode: a per-device recording aid that hides everything non-public.
  // Reload so auth re-derives identity and every gate re-evaluates cleanly
  // (no half-applied UI). Writes nothing server-side; fully reversible.
  document.getElementById('acct-demo-mode')?.addEventListener('change', (e) => {
    data.setDemoMode(e.target.checked);
    window.location.reload();
  });
  document.getElementById('acct-collections').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-switch-cid]');
    if (btn) {
      closeAccountModal();
      switchCollection(btn.dataset.switchCid);
    }
  });

  // Share modal
  document.querySelectorAll('[data-close-share]').forEach((el) =>
    el.addEventListener('click', closeShareModal)
  );
  document.getElementById('generate-invite').addEventListener('click', generateInvite);
  document.getElementById('copy-invite').addEventListener('click', copyInviteLink);
  document.getElementById('share-members').addEventListener('click', onShareClick);

  // Address modal
  document.querySelectorAll('[data-close-address]').forEach((el) =>
    el.addEventListener('click', closeAddressModal)
  );
  document.getElementById('address-save').addEventListener('click', saveAddress);

  document.getElementById('pens-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.pen-btn');
    if (btn) {
      const id = btn.dataset.penId;
      const delta = parseInt(btn.dataset.penDelta, 10);
      if (id && delta) adjustPen(id, delta);
      return;
    }
    // Suggest-a-photo on a pen with no image yet.
    const suggest = e.target.closest('[data-action="pen-suggest-photo"]');
    if (suggest) {
      openSuggestPhotoModal(suggest.dataset.penId, 'pen', suggest.dataset.penName);
      return;
    }
    // Click the pen thumbnail to open it full-size.
    const thumb = e.target.closest('img.pen-thumb');
    if (thumb) {
      const row = thumb.closest('.pen-row');
      const name = row?.querySelector('.pen-name')?.textContent || '';
      openLightbox(thumb.src, name);
    }
  });

  // Lightbox close — backdrop, card, and × button all carry the
  // data-close-lightbox attribute. Tapping the image closes it too:
  // on a phone the photo fills the screen, so tap-anywhere-to-dismiss
  // is the only closing gesture that reliably works (the backdrop
  // margin is a thin sliver and the × can hide under a notch).
  document.querySelectorAll('[data-close-lightbox]').forEach((el) =>
    el.addEventListener('click', () => hideEl('lightbox-modal'))
  );

  document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('modal');
    if (e.key !== 'Escape' || modal.classList.contains('hidden')) return;
    // Escape is as easy to hit by accident as the backdrop — same guard.
    if (modal.dataset.touched === '1' && modalHasTypedText(modal)) {
      toast('Kept what you typed — use Cancel or × to close.');
      return;
    }
    closeModal();
  });
}

