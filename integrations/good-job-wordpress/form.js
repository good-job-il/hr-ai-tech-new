for (const form of document.querySelectorAll('[data-good-job-intake]')) {
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[role="status"]');
  let submissionId;
  form.addEventListener('input', () => { submissionId = undefined; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'שולח את הפרטים…';
    try {
      submissionId ??= crypto.randomUUID();
      const payload = new FormData(form);
      payload.set('submission_id', submissionId);
      // WordPress also needs a field called "action". Read the URL attribute explicitly.
      const response = await fetch(form.getAttribute('action'), {method:'POST', body:payload, credentials:'same-origin'});
      const result = await response.json();
      if (response.ok && result.success) {
        form.reset();
        submissionId = undefined;
        status.textContent = 'תודה, הפרטים התקבלו אצל צוות הגיוס.';
      } else if (response.status === 413 || response.status === 415 || result.data?.code === 'invalid_cv') {
        status.textContent = 'אפשר לצרף קובץ PDF, DOCX או TXT עד 3MB, או לשלוח בלי קובץ.';
      } else if (result.data?.code === 'invalid_phone') {
        status.textContent = 'יש להזין מספר טלפון תקין או להשאיר את השדה ריק.';
      } else if (response.status === 400) {
        status.textContent = 'יש לבדוק ששם, אימייל, תחום ואזור מלאים ותקינים.';
      } else if (response.status === 403) {
        status.textContent = 'יש לרענן את העמוד לפני שליחה נוספת.';
      } else if (response.status === 429) {
        status.textContent = 'התקבלו ניסיונות שליחה רבים. אפשר לנסות שוב בעוד כמה דקות.';
      } else {
        status.textContent = 'לא ניתן לאשר שהפרטים התקבלו. אפשר לנסות שוב.';
        if (result.data?.diagnostic) status.append(` (${result.data.diagnostic})`);
      }
    } catch {
      status.textContent = 'לא ניתן לאשר שהפרטים התקבלו. אפשר לנסות שוב.';
    } finally { button.disabled = false; }
  });
}
