import { authorPeople } from './author-sort';
import { extractIsbnFromBarcode } from './isbn';
import { similarity } from './fuzzy-match';
import { sameAuthor } from '@/lib/metadata/covers';
import { isSplitCoverTitle, normalizeCoverTitle } from '@/lib/metadata/cover-title';

export type ScanMatchInput = { isbn?: string | null; title?: string; authors?: string[] };
export type ScanMatch = {
  id: string; title: string; author: string; isbn13: string | null; isbn10: string | null;
  publicationYear: number | null; coverUrl: string | null; readingStatus: string;
  updatedAt: string; kind: 'isbn' | 'title-author' | 'possible' | 'contained'; reason: string; canLink: boolean;
};
export type ScanWishlistMatch = { id: string; title: string; authorName: string; note: string; kind: 'isbn' | 'title-author' | 'possible'; reason: string };
export type ScanMatches = { matches: ScanMatch[]; totalMatches: number; exactCount: number; wishlistMatches?: ScanWishlistMatch[]; totalWishlistMatches?: number };
export type MatchableBook = Omit<ScanMatch, 'author' | 'kind' | 'reason' | 'canLink'> & { author: { name: string }; containedWorks?: { title: string; authorName: string }[] };
const sameCredit = (left: string, right: string) => sameAuthor(left.replace(/\b([A-Za-z])\.(?=[A-Za-z])/g, '$1. '), right.replace(/\b([A-Za-z])\.(?=[A-Za-z])/g, '$1. '));
const collectionEdition = (title: string) => /\b(?:omnibus|trilogy|collection|collected|complete|boxed|box set|anthology)\b/i.test(title);
export function matchScannedBooks(input: ScanMatchInput, books: MatchableBook[]): ScanMatches {
  const isbn = input.isbn ? extractIsbnFromBarcode(input.isbn) : null;
  const expectedAuthors = (input.authors ?? []).flatMap(authorPeople).filter(value => !!value && !/^unknown(?: author)?$/i.test(value.trim()));
  const title = input.title ? normalizeCoverTitle(input.title) : '';
  const ranked = books.flatMap(book => {
    const exactIsbn = !!isbn && [book.isbn13, book.isbn10].some(value => value && extractIsbnFromBarcode(value) === isbn);
    const actualTitle = normalizeCoverTitle(book.title);
    const sameTitle = !!title && title === actualTitle;
    const credits = authorPeople(book.author.name);
    const anyAuthor = expectedAuthors.some(person => credits.some(credit => sameCredit(person, credit)));
    const allAuthors = expectedAuthors.length > 0 && expectedAuthors.every(person => credits.some(credit => sameCredit(person, credit))) && credits.every(credit => expectedAuthors.some(person => sameCredit(person, credit)));
    // Similar spelling must not conflate physical parts or omnibus/single editions.
    const safeFuzzy = input.title && !isSplitCoverTitle(input.title) && !isSplitCoverTitle(book.title) && collectionEdition(input.title) === collectionEdition(book.title) && (input.title.match(/\d+/g) ?? []).join(',') === (book.title.match(/\d+/g) ?? []).join(',') && !/\bbook\s+(?:[ivxlcdm]+|\d+)\b/i.test(`${input.title} ${book.title}`);
    const titleScore = title ? similarity(title, actualTitle) : 0;
    const direct = (sameTitle && (anyAuthor || !expectedAuthors.length)) || (safeFuzzy && allAuthors && titleScore >= 0.9);
    // Only explicit, user-owned content links count. Never attach a single work's ISBN to its omnibus.
    const contained = !exactIsbn && !direct && expectedAuthors.length > 0 ? book.containedWorks?.find(work => matchScannedBooks({ ...input, isbn: null }, [{ ...book, containedWorks: undefined, title: work.title, author: { name: work.authorName } }]).matches.some(match => match.kind === 'title-author')) : null;
    if (!exactIsbn && !direct && !contained) return [];
    const kind: ScanMatch['kind'] = exactIsbn ? 'isbn' : contained ? 'contained' : sameTitle && allAuthors ? 'title-author' : 'possible';
    const reason = kind === 'isbn' ? 'ISBN already recorded' : contained ? `Includes ${contained.title} — check the recorded contents before buying a separate copy` : kind === 'title-author' ? 'Title and author match' : sameTitle ? 'Title matches; check author credits' : 'Similar title and matching author; review carefully';
    const canLink = kind !== 'contained' && !!isbn && !book.isbn13 && (!book.isbn10 || extractIsbnFromBarcode(book.isbn10) === isbn);
    const { containedWorks: _contents, ...physical } = book;
    const candidate: ScanMatch = { ...physical, author: book.author.name, kind, reason, canLink };
    return [{ candidate, rank: exactIsbn ? 3 : kind === 'title-author' ? 2 : 1, titleScore }];
  }).sort((a, b) => b.rank - a.rank || b.titleScore - a.titleScore || Number(b.candidate.canLink) - Number(a.candidate.canLink) || a.candidate.id.localeCompare(b.candidate.id));
  return { matches: ranked.slice(0, 10).map(item => item.candidate), totalMatches: ranked.length, exactCount: ranked.filter(item => item.candidate.kind === 'isbn').length };
}

export function matchScannedWishlist(input: ScanMatchInput, wishes: { id: string; title: string; authorName: string; isbn13: string | null; note: string }[]) {
  const result = matchScannedBooks(input, wishes.map(wish => ({ id: wish.id, title: wish.title, author: { name: wish.authorName }, isbn13: wish.isbn13, isbn10: null, publicationYear: null, coverUrl: null, readingStatus: 'UNKNOWN', updatedAt: '' })));
  const byId = new Map(wishes.map(wish => [wish.id, wish]));
  return { wishlistMatches: result.matches.map(match => ({ ...byId.get(match.id)!, kind: match.kind as ScanWishlistMatch['kind'], reason: match.reason })), totalWishlistMatches: result.totalMatches };
}
