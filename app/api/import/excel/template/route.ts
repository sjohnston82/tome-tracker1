import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/api/withAuth';
import { collectionTemplate } from '@/lib/import/excel/template';
export const GET = withAuth(async () => new NextResponse(Buffer.from(collectionTemplate()), { headers: {
  'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'Content-Disposition': 'attachment; filename="Tome-Tracker-Collection-Template.xlsx"',
  'Cache-Control': 'private, no-store',
} }));
