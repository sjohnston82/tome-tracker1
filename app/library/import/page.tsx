"use client";
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import CsvImport from '@/components/import/csv-import';
import { ExcelImport } from '@/components/import/excel-import';
import { AudibleImport } from '@/components/import/audible-import';
import { GoodreadsImport } from '@/components/import/goodreads-import';
export default function ImportPage() {
  const [format, setFormat] = useState<'excel' | 'goodreads' | 'audible' | 'csv'>('excel');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('format') === 'audible') setFormat('audible'); }, []);
  return <div><div className="max-w-5xl mx-auto px-5 pt-3 flex flex-wrap gap-3" role="group" aria-label="Import format"><Button variant={format === 'excel' ? 'primary' : 'secondary'} aria-pressed={format === 'excel'} onClick={() => setFormat('excel')}>Excel (.xlsx)</Button><Button variant={format === 'goodreads' ? 'primary' : 'secondary'} aria-pressed={format === 'goodreads'} onClick={() => setFormat('goodreads')}>Goodreads</Button><Button variant={format === 'audible' ? 'primary' : 'secondary'} aria-pressed={format === 'audible'} onClick={() => setFormat('audible')}>Audible</Button><Button variant={format === 'csv' ? 'primary' : 'secondary'} aria-pressed={format === 'csv'} onClick={() => setFormat('csv')}>Other CSV</Button></div>{format === 'excel' ? <ExcelImport /> : format === 'goodreads' ? <GoodreadsImport /> : format === 'audible' ? <AudibleImport /> : <CsvImport />}</div>;
}
