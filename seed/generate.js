'use strict';
/**
 * Generates realistic SAMPLE data (no real personal data) for GazaMed.
 * All pharmacies and phone numbers are fictional.
 * Output: api/data/medicines.json
 *
 * Run: node seed/generate.js
 */
const fs = require('fs');
const path = require('path');
const { buildSearchText } = require('../api/src/lib/text');

// Deterministic pseudo-random generator so the data is the same every run.
let state = 20261218;
const rand = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const pharmacies = [
  { id: 'ph-01', name: 'صيدلية الأمل (تجريبية)', neighborhood: 'الرمال' },
  { id: 'ph-02', name: 'صيدلية النور (تجريبية)', neighborhood: 'الرمال' },
  { id: 'ph-03', name: 'صيدلية الياسمين (تجريبية)', neighborhood: 'تل الهوى' },
  { id: 'ph-04', name: 'صيدلية الزيتون (تجريبية)', neighborhood: 'الشيخ رضوان' },
  { id: 'ph-05', name: 'صيدلية البحر (تجريبية)', neighborhood: 'النصيرات' },
  { id: 'ph-06', name: 'صيدلية السلام (تجريبية)', neighborhood: 'النصيرات' },
  { id: 'ph-07', name: 'صيدلية الوفاء (تجريبية)', neighborhood: 'دير البلح' },
  { id: 'ph-08', name: 'صيدلية الريحان (تجريبية)', neighborhood: 'دير البلح' },
  { id: 'ph-09', name: 'صيدلية الهدى (تجريبية)', neighborhood: 'خانيونس' },
  { id: 'ph-10', name: 'صيدلية المواصي (تجريبية)', neighborhood: 'المواصي' },
  { id: 'ph-11', name: 'صيدلية الشروق (تجريبية)', neighborhood: 'جباليا' },
  { id: 'ph-12', name: 'صيدلية البيادر (تجريبية)', neighborhood: 'الزوايدة' }
];

const medicines = [
  { medicineName: 'Metformin', medicineNameAr: 'ميتفورمين', genericName: 'Glucophage', strength: '850 mg', category: 'diabetes' },
  { medicineName: 'Insulin Glargine', medicineNameAr: 'أنسولين طويل المفعول', genericName: 'Lantus', strength: '100 IU/ml', category: 'diabetes' },
  { medicineName: 'Insulin Regular', medicineNameAr: 'أنسولين قصير المفعول', genericName: 'Actrapid', strength: '100 IU/ml', category: 'diabetes' },
  { medicineName: 'Gliclazide', medicineNameAr: 'جليكلازايد', genericName: 'Diamicron', strength: '60 mg', category: 'diabetes' },
  { medicineName: 'Amlodipine', medicineNameAr: 'أملوديبين', genericName: 'Norvasc', strength: '5 mg', category: 'hypertension' },
  { medicineName: 'Losartan', medicineNameAr: 'لوسارتان', genericName: 'Cozaar', strength: '50 mg', category: 'hypertension' },
  { medicineName: 'Enalapril', medicineNameAr: 'إنالابريل', genericName: 'Renitec', strength: '10 mg', category: 'hypertension' },
  { medicineName: 'Bisoprolol', medicineNameAr: 'بيسوبرولول', genericName: 'Concor', strength: '5 mg', category: 'cardiac' },
  { medicineName: 'Atorvastatin', medicineNameAr: 'أتورفاستاتين', genericName: 'Lipitor', strength: '20 mg', category: 'cardiac' },
  { medicineName: 'Aspirin', medicineNameAr: 'أسبرين', genericName: 'Aspocid', strength: '81 mg', category: 'cardiac' },
  { medicineName: 'Clopidogrel', medicineNameAr: 'كلوبيدوجريل', genericName: 'Plavix', strength: '75 mg', category: 'cardiac' },
  { medicineName: 'Furosemide', medicineNameAr: 'فوروسيمايد', genericName: 'Lasix', strength: '40 mg', category: 'cardiac' },
  { medicineName: 'Warfarin', medicineNameAr: 'وارفارين', genericName: 'Coumadin', strength: '5 mg', category: 'cardiac' },
  { medicineName: 'Salbutamol Inhaler', medicineNameAr: 'بخاخ سالبوتامول', genericName: 'Ventolin', strength: '100 mcg', category: 'respiratory' },
  { medicineName: 'Levothyroxine', medicineNameAr: 'ليفوثيروكسين', genericName: 'Eltroxin', strength: '50 mcg', category: 'thyroid' },
  { medicineName: 'Calcium Carbonate', medicineNameAr: 'كربونات الكالسيوم', genericName: 'Calcium', strength: '500 mg', category: 'kidney' }
];

// Shortages are common, so "out" and "limited" are weighted realistically.
const statuses = ['available', 'available', 'limited', 'limited', 'out', 'out'];
const notes = ['', '', '', 'الكمية محدودة، يفضل الاتصال قبل الحضور', 'يتوفر بديل بنفس المادة الفعالة', 'متوقع وصول شحنة خلال أيام'];

const base = Date.UTC(2026, 11, 18, 8, 0, 0);
const records = [];
let n = 0;

for (const ph of pharmacies) {
  // Each pharmacy lists 5–7 different medicines.
  const count = 5 + Math.floor(rand() * 3);
  const chosen = [...medicines].sort(() => rand() - 0.5).slice(0, count);
  for (const med of chosen) {
    n += 1;
    const item = {
      id: `rec-${String(n).padStart(3, '0')}`,
      ...med,
      pharmacyId: ph.id,
      pharmacyName: ph.name,
      neighborhood: ph.neighborhood,
      phone: `059-000-${String(Number(ph.id.slice(3))).padStart(4, '0')}`,
      status: pick(statuses),
      note: pick(notes),
      updatedAt: new Date(base - Math.floor(rand() * 72) * 3600 * 1000).toISOString(),
      updatedBy: 'seed'
    };
    item.searchText = buildSearchText(item);
    records.push(item);
  }
}

const out = path.join(__dirname, '..', 'api', 'data', 'medicines.json');
fs.writeFileSync(out, JSON.stringify(records, null, 2) + '\n');
console.log(`Wrote ${records.length} sample records to ${path.relative(process.cwd(), out)}`);
