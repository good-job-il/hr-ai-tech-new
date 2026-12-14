'use client';

import {useState} from 'react';

export default function CandidateMatchDemo({lang}:{lang:'he'|'en'}){
  const [hasExcel,setHasExcel]=useState(false);
  const he=lang==='he';
  const matched=['SQL','Power BI',...(hasExcel?['Excel']:[])];
  return <section className="detailPanel candidateMatchDemo" aria-labelledby="candidate-match-demo-title">
    <h2 id="candidate-match-demo-title">{he?'איך נראית התאמה למשרה?':'How does job matching work?'}</h2>
    <p>{he?'דוגמה אינטראקטיבית עם פרופיל ומשרה לדוגמה.':'Try an example with a sample profile and job.'}</p>
    <h3>{he?'אנליסט/ית נתונים':'Data analyst'}</h3>
    <p aria-live="polite"><b>{Math.round(matched.length/3*100)}%</b> {he?'התאמת כישורים לדוגמה':'sample skill match'} · {matched.join(', ')}</p>
    <p>{he?'בדוגמה זו המשרה דורשת SQL, Power BI ו־Excel. כל כישור שזוהה מקבל משקל שווה.':'This example requires SQL, Power BI and Excel. Each recognized skill has equal weight.'}</p>
    <label><input type="checkbox" checked={hasExcel} onChange={e=>setHasExcel(e.target.checked)}/>
      {he?'האם יש לך ניסיון ב־Excel?':'Do you have experience with Excel?'}
    </label>
  </section>;
}
