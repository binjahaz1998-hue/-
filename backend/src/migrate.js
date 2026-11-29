import 'dotenv/config';
import { pool } from './db.js';

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      email VARCHAR(254) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('jobseeker','employer','admin')),
      education VARCHAR(200), city VARCHAR(100), experience VARCHAR(100), skills TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id BIGSERIAL PRIMARY KEY,
      title VARCHAR(180) NOT NULL,
      company VARCHAR(180) NOT NULL,
      city VARCHAR(100) NOT NULL,
      category VARCHAR(100) NOT NULL,
      salary VARCHAR(100), employment_type VARCHAR(40) NOT NULL DEFAULT 'دوام كامل',
      skills TEXT[] NOT NULL DEFAULT '{}',
      status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','hidden')),
      owner_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS applications (
      id BIGSERIAL PRIMARY KEY,
      job_id BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      applicant_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status VARCHAR(30) NOT NULL DEFAULT 'received' CHECK (status IN ('received','reviewing','accepted','rejected')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(job_id, applicant_id)
    );
    CREATE INDEX IF NOT EXISTS jobs_public_search_idx ON jobs(status, category, city, created_at DESC);
    CREATE INDEX IF NOT EXISTS applications_applicant_idx ON applications(applicant_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS applications_job_idx ON applications(job_id, created_at DESC);
  `);
  console.log('Database schema is ready.');
} finally {
  await pool.end();
}
