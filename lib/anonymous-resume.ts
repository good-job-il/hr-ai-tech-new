export const resumeSectionLimits = {
  profile: 1000,
  experience: 8000,
  education: 2500,
  skills: 1500,
  languages: 600,
} as const;

export type ResumeDocument = Record<keyof typeof resumeSectionLimits, string>;

export type ResumeMetadata = {
  role_code: string;
  region_code: string;
  experience_band: string;
  education_code?: string | null;
  skill_codes?: string[];
};

export type AnonymousResume = {metadata: ResumeMetadata; document: ResumeDocument};

export const emptyResume: ResumeDocument = {profile: '', experience: '', education: '', skills: '', languages: ''};

export const anonymousResumeConsent = '2026-12-full-anonymous-v1';
