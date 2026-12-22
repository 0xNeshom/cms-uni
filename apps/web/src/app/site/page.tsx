import Cms from '@/components/cms';

export default async function PublicSitePage({searchParams}: {
  searchParams: Promise<{slug?: string | string[]}>;
}) {
  const {slug} = await searchParams;
  return <Cms publicSite initialSlug={Array.isArray(slug) ? slug[0] : slug}/>;
}
