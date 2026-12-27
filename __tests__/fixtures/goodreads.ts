import Papa from 'papaparse';
export function goodreadsCSV() {
  const base = { 'Book Id': '1', Title: 'First Book (A Series, #0)', Author: 'A Writer', ISBN: '', ISBN13: '="9780553579901"', 'Exclusive Shelf': 'read', Bookshelves: 'read, favorites', 'Owned Copies': '1', Publisher: 'Test Press', 'Original Publication Year': '1952', 'Year Published': '2005', 'My Rating': '5', 'Date Read': '2024/02/01' };
  return Papa.unparse([
    base,
    { ...base, 'Book Id': '2', Title: 'Wanted Book', ISBN13: '="9780765311788"', 'Exclusive Shelf': 'to-read', 'Owned Copies': '0' },
    { ...base, 'Book Id': '3', Title: 'Borrowed Book', ISBN13: '', 'Owned Copies': '0' },
    { ...base, 'Book Id': '4', Title: 'Current Book (Illustrated Edition)', ISBN13: '', 'Exclusive Shelf': 'currently-reading', 'Original Publication Year': '' },
    { ...base, 'Book Id': '5', Title: 'Stopped Book', ISBN13: '', 'Exclusive Shelf': 'did-not-finish' },
  ]);
}
