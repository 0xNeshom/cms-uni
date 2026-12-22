import { cookies } from 'next/headers';
import Cms from '@/components/cms';

export default async function DashboardPage() {
  const jar = await cookies();
  // Only a layout hint. The API validates the session and grants permissions.
  return <Cms sessionHint={jar.has('cms.session')}/>;
}
