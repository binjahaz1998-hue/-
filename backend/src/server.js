import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import argon2 from 'argon2';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query, pool } from './db.js';
import { authenticate, allowRoles, issueSession, clearSession, requireSameOrigin } from './auth.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));
app.use('/api', (req, res, next) => req.method === 'GET' ? next() : requireSameOrigin(req, res, next));

const emailSchema = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const registration = z.object({ name: z.string().trim().min(2).max(160), email: emailSchema, password: z.string().min(12).max(128), role: z.enum(['jobseeker','employer']) });
const profileSchema = z.object({ education: z.string().trim().max(200).nullable().optional(), city: z.string().trim().max(100).nullable().optional(), experience: z.string().trim().max(100).nullable().optional(), skills: z.string().trim().max(1000).nullable().optional() }).strict();
const jobSchema = z.object({ title: z.string().trim().min(2).max(180), company: z.string().trim().min(2).max(180), city: z.string().trim().min(2).max(100), category: z.string().trim().min(2).max(100), salary: z.string().trim().max(100).optional().default(''), type: z.string().trim().min(2).max(40).default('دوام كامل'), skills: z.array(z.string().trim().min(1).max(60)).max(30).default([]) }).strict();
const idParam = z.coerce.number().int().positive();
const publicUser = ({ id, name, email, role, education, city, experience, skills, created_at }) => ({ id, name, email, role, education, city, experience, skills, createdAt: created_at });
const publicJob = ({ id, title, company, city, category, salary, employment_type, skills, status, owner_id, created_at }) => ({ id, title, company, city, category, salary, type: employment_type, skills, status: ({ published: 'منشورة', hidden: 'مخفية', pending: 'قيد المراجعة' })[status], ownerId: owner_id, createdAt: created_at });

app.get('/api/health', async (_req, res) => {
  try { await query('SELECT 1'); res.json({ status: 'ok' }); }
  catch { res.status(503).json({ status: 'unavailable' }); }
});

app.post('/api/auth/register', async (req, res, next) => {
  const parsed = registration.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  try {
    const { name, email, password, role } = parsed.data;
    const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    const { rows } = await query('INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id,name,email,role,education,city,experience,skills,created_at', [name,email,hash,role]);
    issueSession(res, rows[0]); res.status(201).json({ user: publicUser(rows[0]) });
  } catch (err) { if (err.code === '23505') return res.status(409).json({ error: 'email_already_registered' }); next(err); }
});

app.post('/api/auth/login', async (req, res, next) => {
  const parsed = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });
  try {
    const { rows } = await query('SELECT * FROM users WHERE email=$1', [parsed.data.email]);
    const user = rows[0];
    if (!user || !(await argon2.verify(user.password_hash, parsed.data.password))) return res.status(401).json({ error: 'invalid_credentials' });
    issueSession(res, user); res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

app.post('/api/auth/logout', (_req, res) => { clearSession(res); res.status(204).end(); });
app.get('/api/auth/me', authenticate, async (req, res, next) => {
  try { const { rows } = await query('SELECT id,name,email,role,education,city,experience,skills,created_at FROM users WHERE id=$1', [req.auth.userId]); if (!rows[0]) return res.status(401).json({ error: 'invalid_session' }); res.json({ user: publicUser(rows[0]) }); }
  catch (err) { next(err); }
});

app.get('/api/jobs', async (req, res, next) => {
  const filters = z.object({ q: z.string().trim().max(100).optional(), city: z.string().trim().max(100).optional(), category: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(30), offset: z.coerce.number().int().min(0).default(0) }).safeParse(req.query);
  if (!filters.success) return res.status(400).json({ error: 'invalid_query' });
  try {
    const { q, city, category, limit, offset } = filters.data;
    const { rows } = await query(`SELECT id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at FROM jobs WHERE status='published' AND ($1::text IS NULL OR city=$1) AND ($2::text IS NULL OR category=$2) AND ($3::text IS NULL OR concat_ws(' ',title,company,city,category,array_to_string(skills,' ')) ILIKE '%'||$3||'%') ORDER BY created_at DESC LIMIT $4 OFFSET $5`, [city||null,category||null,q||null,limit,offset]);
    res.json({ jobs: rows.map(publicJob), limit, offset });
  } catch (err) { next(err); }
});

app.get('/api/jobs/:id', async (req, res, next) => {
  const id = idParam.safeParse(req.params.id); if (!id.success) return res.status(400).json({ error: 'invalid_id' });
  try { const { rows } = await query("SELECT id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at FROM jobs WHERE id=$1 AND status='published'", [id.data]); if (!rows[0]) return res.status(404).json({ error: 'job_not_found' }); res.json({ job: publicJob(rows[0]) }); }
  catch (err) { next(err); }
});

app.patch('/api/profile', authenticate, allowRoles('jobseeker'), async (req, res, next) => {
  const parsed = profileSchema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  try { const p=parsed.data; const { rows } = await query('UPDATE users SET education=COALESCE($1,education),city=COALESCE($2,city),experience=COALESCE($3,experience),skills=COALESCE($4,skills) WHERE id=$5 RETURNING id,name,email,role,education,city,experience,skills,created_at', [p.education??null,p.city??null,p.experience??null,p.skills??null,req.auth.userId]); res.json({ user: publicUser(rows[0]) }); }
  catch (err) { next(err); }
});

app.get('/api/applications', authenticate, async (req, res, next) => {
  try {
    const sql = req.auth.role === 'admin'
      ? `SELECT a.id,a.status,a.created_at,j.id job_id,j.title,j.company,u.name applicant_name,u.email applicant_email FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.applicant_id ORDER BY a.created_at DESC`
      : req.auth.role === 'employer'
        ? `SELECT a.id,a.status,a.created_at,j.id job_id,j.title,j.company,u.name applicant_name,u.email applicant_email FROM applications a JOIN jobs j ON j.id=a.job_id JOIN users u ON u.id=a.applicant_id WHERE j.owner_id=$1 ORDER BY a.created_at DESC`
        : `SELECT a.id,a.status,a.created_at,j.id job_id,j.title,j.company FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.applicant_id=$1 ORDER BY a.created_at DESC`;
    const { rows } = await query(sql, req.auth.role === 'admin' ? [] : [req.auth.userId]); res.json({ applications: rows });
  } catch (err) { next(err); }
});

app.post('/api/jobs/:id/applications', authenticate, allowRoles('jobseeker'), async (req, res, next) => {
  const id = idParam.safeParse(req.params.id); if (!id.success) return res.status(400).json({ error: 'invalid_id' });
  try {
    const job = await query("SELECT id FROM jobs WHERE id=$1 AND status='published'", [id.data]); if (!job.rowCount) return res.status(404).json({ error: 'job_not_found' });
    const { rows } = await query('INSERT INTO applications(job_id,applicant_id) VALUES($1,$2) ON CONFLICT(job_id,applicant_id) DO NOTHING RETURNING id,status,created_at', [id.data,req.auth.userId]);
    if (!rows[0]) return res.status(409).json({ error: 'already_applied' });
    res.status(201).json({ application: rows[0] });
  } catch (err) { next(err); }
});

app.post('/api/jobs', authenticate, allowRoles('employer'), async (req, res, next) => {
  const parsed = jobSchema.safeParse(req.body); if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  try { const j=parsed.data; const { rows }=await query("INSERT INTO jobs(title,company,city,category,salary,employment_type,skills,status,owner_id) VALUES($1,$2,$3,$4,$5,$6,$7,'pending',$8) RETURNING id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at",[j.title,j.company,j.city,j.category,j.salary,j.type,j.skills,req.auth.userId]); res.status(201).json({ job: publicJob(rows[0]) }); }
  catch (err) { next(err); }
});

app.get('/api/employer/jobs', authenticate, allowRoles('employer'), async (req, res, next) => {
  try { const { rows }=await query('SELECT id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at FROM jobs WHERE owner_id=$1 ORDER BY created_at DESC',[req.auth.userId]); res.json({ jobs: rows.map(publicJob) }); }
  catch (err) { next(err); }
});

app.get('/api/admin/jobs', authenticate, allowRoles('admin'), async (_req, res, next) => {
  try { const { rows }=await query('SELECT id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at FROM jobs ORDER BY created_at DESC'); res.json({ jobs: rows.map(publicJob) }); }
  catch(err){next(err);}
});

app.delete('/api/jobs/:id', authenticate, allowRoles('employer','admin'), async (req, res, next) => {
  const id=idParam.safeParse(req.params.id); if(!id.success)return res.status(400).json({error:'invalid_id'});
  try { const sql=req.auth.role==='admin'?'DELETE FROM jobs WHERE id=$1 RETURNING id':'DELETE FROM jobs WHERE id=$1 AND owner_id=$2 RETURNING id'; const { rows }=await query(sql,req.auth.role==='admin'?[id.data]:[id.data,req.auth.userId]); if(!rows[0])return res.status(404).json({error:'job_not_found'}); res.status(204).end(); }
  catch(err){next(err);}
});

app.patch('/api/admin/jobs/:id/status', authenticate, allowRoles('admin'), async (req, res, next) => {
  const id=idParam.safeParse(req.params.id), parsed=z.object({status:z.enum(['published','hidden'])}).safeParse(req.body); if(!id.success||!parsed.success)return res.status(400).json({error:'invalid_input'});
  try { const { rows }=await query('UPDATE jobs SET status=$1,updated_at=now() WHERE id=$2 RETURNING id,title,company,city,category,salary,employment_type,skills,status,owner_id,created_at',[parsed.data.status,id.data]); if(!rows[0])return res.status(404).json({error:'job_not_found'}); res.json({job:publicJob(rows[0])}); }
  catch(err){next(err);}
});

app.get('/api/admin/users', authenticate, allowRoles('admin'), async (_req, res, next) => {
  try { const { rows }=await query('SELECT id,name,email,role,education,city,experience,skills,created_at FROM users ORDER BY created_at DESC'); res.json({users:rows.map(publicUser)}); }
  catch(err){next(err);}
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'internal_server_error' });
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log(`Wazifati API listening on ${port}`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
