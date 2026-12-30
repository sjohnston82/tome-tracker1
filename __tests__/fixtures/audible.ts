import Papa from 'papaparse'
export const audibleCSV = (changes: Record<string, string> = {}) => Papa.unparse([
  { Title: '[TOME TEST] The Paper Coast', Authors: 'Mara Finch', ASIN: 'B000TEST01', Narrators: 'Naomi Voice, Ellis Reader', Length: '17h 59m', Progress: 'Finished', Cover: 'https://m.media-amazon.com/images/I/test-cover.jpg', Format: 'Unabridged Audiobook', Language: 'English', 'From Plus Catalog': 'false', ...changes },
  { Title: '[TOME TEST] Another Passage', Authors: 'Ari Vale, Mona Reed', ASIN: 'B000TEST02', Narrators: 'Rowan Voice', Length: '29h 26m ', Progress: '28h 45m left', Cover: '', Format: 'Original Recording Audiobook', Language: 'English', 'From Plus Catalog': 'true' },
])
