'use client';
import { useRouter } from 'next/navigation';
import { ManualAddDialog } from '@/components/library/manual-add-dialog';

export default function ManualAddPage() {
  const router = useRouter();
  return <ManualAddDialog onClose={() => router.push('/library')} />;
}
