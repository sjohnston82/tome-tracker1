export const GENRES = [
  { id: 'fantasy', name: 'Fantasy', subject: 'fantasy' },
  { id: 'science-fiction', name: 'Science fiction', subject: 'science fiction' },
  { id: 'mystery', name: 'Mystery & crime', subject: 'mystery' },
  { id: 'historical-fiction', name: 'Historical fiction', subject: 'historical fiction' },
  { id: 'horror', name: 'Horror', subject: 'horror' },
  { id: 'romance', name: 'Romance', subject: 'romance' },
  { id: 'thriller', name: 'Thriller', subject: 'thriller' },
  { id: 'literary-fiction', name: 'Literary fiction', subject: 'literary fiction' },
] as const;
export type GenreId = typeof GENRES[number]['id'];
export const DEFAULT_GENRES: GenreId[] = ['fantasy', 'science-fiction', 'mystery', 'historical-fiction'];
export const MIN_RATING = 4;
export const MIN_RATINGS = 20;
