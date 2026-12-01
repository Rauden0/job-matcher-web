import type { AuthProvider, CvFileUpload, CvUpload, JobDetail, OwnCv, SearchHit, SignedInUser } from '@/api/schemas'

export const cvUpload: CvUpload = {
  cv_id: '3f1c2b9e-1d2a-4c0f-9a51-0f6f0d5b7c11',
  profile: { skills: ['patient care', 'first aid'], years_experience: 4, languages: ['cs', 'en'], city: 'Brno' },
  expires_at: '2026-12-25T08:00:00Z',
}

export const cvFileUpload: CvFileUpload = {
  ...cvUpload,
  cv_id: '7d2e4f60-3b1a-4c8e-9f2d-5a6b7c8d9e01',
  source_file: { name: 'nurse.pdf', type: 'pdf', pages: 2 },
}

export const providers: AuthProvider[] = [
  { id: 'google', name: 'Google' },
  { id: 'github', name: 'GitHub' },
]

export const signedIn: SignedInUser = {
  authenticated: true,
  provider: 'google',
  name: 'Jana Nováková',
  email: 'jana@example.test',
  avatar_url: null,
}

export const ownCvs: OwnCv[] = [
  {
    cv_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    created_at: '2026-11-25T08:00:00Z',
    expires_at: '2026-12-25T08:00:00Z',
    profile: { skills: ['forklift', 'warehouse'], years_experience: 6, languages: ['cs'], city: 'Ostrava' },
  },
]

export const searchHits: SearchHit[] = [
  {
    job_id: 1,
    title: 'Nurse, surgical ward',
    company: 'Brno University Hospital',
    location: 'Brno',
    url: 'https://example.test/jobs/1',
    seniority: 'medior',
    years_required_min: 2,
    remote_policy: 'onsite',
    snippet: 'Care for patients after surgery, three-shift operation.',
    score: 0.92,
  },
  {
    job_id: 2,
    title: 'Care assistant',
    company: 'Home Care Ltd',
    location: 'Brno',
    url: 'https://example.test/jobs/2',
    seniority: null,
    years_required_min: null,
    remote_policy: 'onsite',
    snippet: 'Help clients at home, call centre shifts on weekends.',
    score: 0.81,
  },
]

const jobs: Record<number, JobDetail> = {
  1: {
    id: 1,
    title: 'Nurse, surgical ward',
    company: 'Brno University Hospital',
    url: 'https://example.test/jobs/1',
    location_raw: 'Brno, Jihlavská 20',
    description: 'We offer full-time work in three shifts, including nights. Driving licence B is an advantage.',
    seniority: 'medior',
    years_required_min: 2,
    remote_policy: 'onsite',
    office_city: 'Brno',
    salary_min: 38000,
    salary_max: 45000,
    currency: 'CZK',
    contract_type: 'employment',
    tech_stack: ['patient care', 'iv cannulation'],
    status: 'open',
    first_seen_at: '2026-11-20T08:00:00Z',
    last_seen_at: '2026-11-26T08:00:00Z',
  },
  2: {
    id: 2,
    title: 'Care assistant',
    company: 'Home Care Ltd',
    url: 'https://example.test/jobs/2',
    location_raw: null,
    description: 'Part-time, weekends.',
    seniority: null,
    years_required_min: null,
    remote_policy: 'onsite',
    office_city: null,
    salary_min: null,
    salary_max: null,
    currency: null,
    contract_type: null,
    tech_stack: [],
    status: 'open',
    first_seen_at: '2026-11-25T08:00:00Z',
    last_seen_at: '2026-11-26T08:00:00Z',
  },
}

export const jobDetail = (id: number): JobDetail | undefined => jobs[id]
