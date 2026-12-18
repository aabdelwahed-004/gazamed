/* Patient search page. */
'use strict';

const form = document.getElementById('searchForm');
const results = document.getElementById('results');
const notice = document.getElementById('notice');
const nbSelect = document.getElementById('neighborhood');

function showNotice(text, warn) {
  notice.textContent = text;
  notice.className = 'notice' + (warn ? ' warn' : '');
  notice.hidden = !text;
}

function render(items) {
  if (!items.length) {
    results.innerHTML = '<p class="muted">لا توجد نتائج. جرّب اسمًا آخر للدواء أو منطقة أخرى.</p>';
    return;
  }
  results.innerHTML = items.map((i) => `
    <article class="card">
      <div class="top">
        <div>
          <h3>${esc(i.medicineNameAr || i.medicineName)}</h3>
          <div class="en" dir="ltr">${esc(i.medicineName)} ${esc(i.strength)}</div>
        </div>
        <span class="badge ${esc(i.status)}">${STATUS_LABEL[i.status] || ''}</span>
      </div>
      <div class="meta">🏥 ${esc(i.pharmacyName)} — 📍 ${esc(i.neighborhood)}</div>
      ${i.note ? `<div class="meta">ℹ️ ${esc(i.note)}</div>` : ''}
      <div class="meta">
        ${i.phone ? `<a class="call" href="tel:${esc(i.phone)}">📞 ${esc(i.phone)}</a> · ` : ''}
        آخر تحديث ${esc(timeAgo(i.updatedAt))}
      </div>
    </article>`).join('');
}

async function search() {
  const params = new URLSearchParams();
  const q = form.q.value.trim();
  if (q) params.set('q', q);
  if (nbSelect.value) params.set('neighborhood', nbSelect.value);
  const status = form.querySelector('input[name=status]:checked').value;
  if (status) params.set('status', status);
  const key = 'gm:r:' + params.toString();

  results.innerHTML = '<p class="muted">جارِ البحث…</p>';
  try {
    const data = await api('/api/medicines?' + params);
    showNotice(`${data.count} نتيجة`, false);
    render(data.items);
    // Keep the last answer so it can be shown when the connection drops.
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), items: data.items }));
  } catch {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (cached) {
      showNotice(`⚠️ لا يوجد اتصال. هذه نتائج محفوظة ${timeAgo(new Date(cached.at).toISOString())} وقد تكون تغيّرت.`, true);
      render(cached.items);
    } else {
      showNotice('⚠️ تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.', true);
      results.innerHTML = '';
    }
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); search(); });
form.addEventListener('change', (e) => { if (e.target.name === 'status' || e.target === nbSelect) search(); });

loadNeighborhoods(nbSelect);
search();
