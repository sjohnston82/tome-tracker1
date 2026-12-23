"use client";
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import CsvImport from '@/components/import/csv-import';
import { ExcelImport } from '@/components/import/excel-import';
export default function ImportPage() {
  const [format, setFormat] = useState<'excel' | 'csv'>('excel');
  return <div><div className="max-w-5xl mx-auto px-5 pt-6 flex gap-3" role="group" aria-label="Import format"><Button variant={format === 'excel' ? 'primary' : 'secondary'} aria-pressed={format === 'excel'} onClick={() => setFormat('excel')}>Excel (.xlsx)</Button><Button variant={format === 'csv' ? 'primary' : 'secondary'} aria-pressed={format === 'csv'} onClick={() => setFormat('csv')}>CSV / Goodreads</Button></div>{format === 'excel' ? <ExcelImport /> : <CsvImport />}</div>;
}
