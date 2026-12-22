/* Pharmacist dashboard: list / add / update status / delete. */
'use strict';

const $ = (id) => document.getElementById(id);
const notice = $('notice');
const pharmacySelect = $('pharmacy');
let allItems = [];
let pharmacies = new Map();

function say(text, warn) {
  notice.textContent = text;
  notice.className = 'notice' + (warn ? ' warn' : '');
  notice.hidden = !text;
  if (text && !warn) setTimeout(() => { if (notice.textContent === text) notice.hidden = true; }, 3000);
}

function errorText(err) {
  if (err.status === 401) return 'انتهت الجلسة، سجّل الدخول من جديد.';
  if (err.status === 403) return 'لا تملك صلاحية التعديل.';
  if (err.details) return 'بيانات غير صحيحة: ' + err.details.join('، ');
  if (err.name === 'AbortError') return 'الاتصال بطيء جدًا، حاول مرة أخرى.';
  return 'حدث خطأ: ' + err.message;
}

/** Returns { userDetails, userRoles } or null when not signed in. */
async function whoAmI() {
  try {
    return await api('/api/me');
  } catch (err) {
    if (err.status === 401) return null;
    throw err;
  }
}

function currentPharmacy() {
  return pharmacies.get(pharmacySelect.value);
}

function renderList() {
  const ph = currentPharmacy();
  const items = allItems.filter((i) => ph && i.pharmacyId === ph.id);
  $('list').innerHTML = items.length ? items.map((i) => `
    <div class="card" data-id="${esc(i.id)}">
      <div class="top">
        <div><h3>${esc(i.medicineNameAr || i.medicineName)}</h3>
          <div class="en" dir="ltr">${esc(i.medicineName)} ${esc(i.strength)}</div></div>
        <span class="muted">${esc(timeAgo(i.updatedAt))}</span>
      </div>
      <div class="actions">
        ${['available', 'limited', 'out'].map((s) => `
          <button class="badge ${s} ${i.status === s ? 'on' : ''}" data-act="status" data-status="${s}">${STATUS_LABEL[s]}</button>`).join('')}
        <button class="danger" data-act="delete">حذف</button>
      </div>
    </div>`).join('') : '<p class="muted">لا توجد أدوية مسجلة لهذه الصيدلية بعد.</p>';
}

async function loadAll() {
  const data = await api('/api/medicines');
  allItems = data.items;
  pharmacies = new Map();
  for (const i of allItems) {
    pharmacies.set(i.pharmacyId, { id: i.pharmacyId, name: i.pharmacyName, neighborhood: i.neighborhood, phone: i.phone });
  }
}

function fillPharmacies() {
  const saved = localStorage.getItem('gm:ph');
  pharmacySelect.innerHTML = [...pharmacies.values()]
    .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} — ${esc(p.neighborhood)}</option>`).join('');
  if (saved && pharmacies.has(saved)) pharmacySelect.value = saved;
}

$('list').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id;
  const item = allItems.find((i) => i.id === id);
  btn.disabled = true;
  try {
    if (btn.dataset.act === 'status') {
      const updated = await api(`/api/medicines/${encodeURIComponent(id)}`, {
        method: 'PUT', body: JSON.stringify({ status: btn.dataset.status })
      });
      Object.assign(item, updated);
      say('تم تحديث الحالة ✓');
    } else if (btn.dataset.act === 'delete') {
      if (!confirm(`حذف "${item.medicineNameAr || item.medicineName}" من القائمة؟`)) return;
      await api(`/api/medicines/${encodeURIComponent(id)}`, { method: 'DELETE' });
      allItems = allItems.filter((i) => i.id !== id);
      say('تم الحذف ✓');
    }
    renderList();
  } catch (err) {
    say(errorText(err), true);
  } finally {
    btn.disabled = false;
  }
});

$('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ph = currentPharmacy();
  const f = new FormData(e.target);
  const body = Object.fromEntries([...f.entries()].filter(([, v]) => String(v).trim() !== ''));
  Object.assign(body, { pharmacyId: ph.id, pharmacyName: ph.name, neighborhood: ph.neighborhood, phone: ph.phone || '' });
  try {
    const created = await api('/api/medicines', { method: 'POST', body: JSON.stringify(body) });
    allItems.unshift(created);
    e.target.reset();
    renderList();
    say('تمت الإضافة ✓');
  } catch (err) {
    say(errorText(err), true);
  }
});

pharmacySelect.addEventListener('change', () => {
  localStorage.setItem('gm:ph', pharmacySelect.value);
  renderList();
});

(async function init() {
  try {
    const me = await whoAmI();
    if (!me) { location.href = '/.auth/login/google?post_login_redirect_uri=/pharmacist/'; return; }
    $('who').textContent = 'مرحبًا ' + me.userDetails;
    if (!me.userRoles.includes('pharmacist')) {
      $('accountId').textContent = me.email || me.login || me.userId || '';
      $('noRole').hidden = false;
      return;
    }
    await loadAll();
    fillPharmacies();
    renderList();
    $('panel').hidden = false;
  } catch (err) {
    say(errorText(err), true);
  }
})();
