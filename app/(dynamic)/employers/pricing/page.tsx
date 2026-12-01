import {cookies} from 'next/headers';
import Home from '../../../home';
import {LANGUAGE_KEY, siteLanguage, sitePageTitle} from '../../../../lib/site-language.mjs';

async function pricingLanguage() {
  return siteLanguage((await cookies()).get(LANGUAGE_KEY)?.value);
}

export async function generateMetadata() {
  const lang = await pricingLanguage();
  return {
    title: sitePageTitle(lang, lang === 'he' ? 'מחירים ותוכניות למעסיקים' : 'Pricing and plans for employers'),
  };
}

export default async function EmployerPricingPage() {
  return <Home initialLanguage={await pricingLanguage()} initialView="employer-pricing"/>;
}
