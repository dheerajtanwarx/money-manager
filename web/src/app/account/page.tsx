import { AccountView } from './AccountView';

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { welcome } = await searchParams;
  return <AccountView welcome={welcome === '1'} />;
}
