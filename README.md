# وظيفتي

منصة توظيف عربية. تتضمن الواجهة التجريبية الأصلية في `index.html` وواجهة API مستقلة في `backend/`.

## تشغيل قاعدة البيانات والـ API محلياً

1. ثبّت Node.js 20+ وDocker Compose.
2. من مجلد `backend` انسخ `.env.example` إلى `.env`، ثم غيّر `JWT_SECRET` إلى سر عشوائي طويل. في بيئة الإنتاج استخدم HTTPS واضبط `COOKIE_SECURE=true`.
3. شغّل قاعدة البيانات من مجلد المشروع: `docker compose up -d db`.
4. من مجلد `backend`: `npm install` ثم `npm run db:migrate` ثم (اختياري) `npm run db:seed` ثم `npm run dev`.
5. افتراضياً تعمل الخدمة على `http://localhost:3000`.

## إعداد مدير النظام

لا يوجد حساب إداري أو كلمة مرور افتراضية. لإنشاء أول مدير، أضف `BOOTSTRAP_ADMIN_EMAIL` و`BOOTSTRAP_ADMIN_PASSWORD` إلى `backend/.env` ثم نفّذ `npm run db:seed`. استخدم كلمة مرور قوية، واحذف متغير التهيئة بعد إنشاء الحساب.

## الواجهات

- `GET /api/health`
- `POST /api/auth/register` بحقول `name,email,password,role` (`jobseeker` أو `employer`)
- `POST /api/auth/login` و`POST /api/auth/logout` و`GET /api/auth/me`
- `GET /api/jobs?q=&city=&category=&limit=&offset=` و`GET /api/jobs/:id`
- `PATCH /api/profile`
- `POST /api/jobs/:id/applications` و`GET /api/applications`
- `POST /api/jobs` و`GET /api/employer/jobs` و`DELETE /api/jobs/:id`
- `GET /api/admin/jobs` و`PATCH /api/admin/jobs/:id/status` و`GET /api/admin/users`

تعيد الخدمة حالات الوظائف بالعربية لعرض الواجهة، وتستخدم حالات ثابتة باللغة الإنجليزية في قاعدة البيانات. الجلسة cookie بخصائص HttpOnly وSameSite=Strict، مع `argon2id` لكلمات المرور، وصلاحيات على الخادم، وفحوص مدخلات، واستعلامات SQL مجهزة. لا يمكن إنشاء حساب مدير من التسجيل العام.

## حدود النسخة الحالية

المجلد المستلم لا يتضمن المخطط المنطقي أو الأمني المشار إليهما. تم اشتقاق نموذج البيانات ونقاط API من الحقول والسلوك الظاهرة في `index.html` و`README.txt`. الواجهة الأصلية ما زالت تستخدم `localStorage` ولم تُربط بعد بهذه الخدمة؛ يلزم تحويل استدعاءاتها إلى API قبل تشغيل الموقع كمنصة مشتركة.
