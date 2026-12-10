'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';
import type {Match} from './job-match-badge';

type Recommendation = {valid_until:string; profile_ready:boolean; scores:Match[]};
type RecommendationState = {userId:string; data:Recommendation|null; failed:boolean};

export function useCandidateJobRecommendations(userId?:string) {
  const [state, setState] = useState<RecommendationState|null>(null);
  useEffect(() => {
    if (!userId || !db) return;
    const client = db;
    let generation = 0;
    let expiryTimer: ReturnType<typeof setTimeout>|undefined;

    async function refresh() {
      const request = ++generation;
      const {data, error} = await client.rpc('my_candidate_job_recommendations');
      if (request !== generation) return;
      clearTimeout(expiryTimer);
      const recommendation = error ? null : data as Recommendation|null;
      setState({userId:userId!, data:recommendation, failed:!!error});
      if (!recommendation) return;
      const remaining = Date.parse(recommendation.valid_until) - Date.now();
      expiryTimer = setTimeout(refresh, Math.max(1000, Math.min(remaining, 2147483647)));
    }

    void refresh();
    window.addEventListener('hh-profile-updated', refresh);
    return () => {
      generation++;
      clearTimeout(expiryTimer);
      window.removeEventListener('hh-profile-updated', refresh);
    };
  }, [userId]);
  return state?.userId === userId ? state : null;
}

export function CandidateRecommendationIntro({profileReady, lang, onEditProfile}:{
  profileReady:boolean; lang:'he'|'en'; onEditProfile:()=>void;
}) {
  const he = lang === 'he';
  return <section className="detailPanel candidateRecommendationIntro">
    <h3>{he?'משרות שמתאימות לכישורים שלך':'Jobs that match your skills'}</h3>
    <p>{he?'אחוז ההתאמה משווה את הכישורים בפרופיל שלך לכישורים שזוהו בדרישות המשרה.':'The match percentage compares your profile skills with skills identified in the job requirements.'}</p>
    {!profileReady && <>
      <p><strong>{he?'באילו כלים וכישורים השתמשת בעבודה או בלימודים?':'What tools and skills have you used at work or in your studies?'}</strong></p>
      <button type="button" onClick={onEditProfile}>{he?'עדכון הכישורים בפרופיל':'Update profile skills'}</button>
    </>}
  </section>;
}

export function CandidateSkillQuestions({skills, lang, onEditProfile}:{
  skills:string[]; lang:'he'|'en'; onEditProfile:()=>void;
}) {
  const he = lang === 'he';
  if (!skills.length) return null;
  return <section className="candidateSkillQuestions">
    <strong>{he?'שאלות להשלמת הפרופיל':'Questions to complete your profile'}</strong>
    <ul>{skills.map(skill => <li key={skill}>{he?'האם יש לך ניסיון ב־':'Do you have experience with '}<bdi>{skill}</bdi>?</li>)}</ul>
    <button type="button" onClick={onEditProfile}>{he?'עדכון הכישורים בפרופיל':'Update profile skills'}</button>
  </section>;
}
