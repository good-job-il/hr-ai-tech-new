import type {Metadata} from 'next';
import ReferralGuestView from './referral-guest-view';

export const metadata:Metadata={
  title:'Referral | HR AI',
  robots:{index:false,follow:false},
  referrer:'no-referrer',
};

export default function ReferralPage(){
  return <ReferralGuestView/>;
}
