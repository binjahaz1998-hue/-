import 'dotenv/config';
import argon2 from 'argon2';
import { pool, query } from './db.js';

try {
  const jobs = [
    ['أخصائي تقنية معلومات','شركة التقنية المتقدمة','الرياض','تقنية المعلومات','10,000 – 15,000 ريال','دوام كامل',['الشبكات','الدعم الفني','أمن المعلومات']],
    ['مطور برمجيات','شركة الحلول الرقمية','الرياض','تقنية المعلومات','12,000 – 18,000 ريال','دوام كامل',['بايثون','تطوير الويب','قواعد البيانات']],
    ['مساعد إداري','شركة التطوير المتكاملة','مكة المكرمة','إدارية','7,000 – 9,000 ريال','دوام كامل',['إدارة المكاتب','التنسيق','مايكروسوفت أوفيس']],
    ['أمين مستودع','شركة الخدمات اللوجستية','جدة','مستودعات','6,000 – 8,000 ريال','دوام كامل',['إدارة المخزون','المستودعات','تنظيم']],
    ['موظف خدمة عملاء','شركة حلول الأعمال','الدمام','إدارية','5,500 – 7,000 ريال','دوام كامل',['التواصل','خدمة العملاء','الحاسب']],
  ];
  for (const job of jobs) {
    await query("INSERT INTO jobs(title,company,city,category,salary,employment_type,skills,status) SELECT $1,$2,$3,$4,$5,$6,$7,'published' WHERE NOT EXISTS(SELECT 1 FROM jobs WHERE title=$1 AND company=$2)", job);
  }

  if (process.env.BOOTSTRAP_ADMIN_EMAIL && process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    const hash = await argon2.hash(process.env.BOOTSTRAP_ADMIN_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    await query("INSERT INTO users(name,email,password_hash,role) VALUES('مدير النظام',$1,$2,'admin') ON CONFLICT(email) DO NOTHING", [process.env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase(), hash]);
  }
  console.log('Seed data is ready.');
} finally { await pool.end(); }
