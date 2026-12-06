import {receiveWebsiteIntake} from '../../../../../lib/website-intake-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return receiveWebsiteIntake(request,'webhook');
}
