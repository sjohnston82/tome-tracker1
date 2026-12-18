import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui/icon';

export const metadata: Metadata = {
  title: 'Tome Tracker — A home for your books',
  description: 'Keep track of your own books, save a wishlist for bookshop visits, follow your series, and remember where you left off reading.',
};

const features: { icon: IconName; title: string; description: string }[] = [
  { icon: 'library', title: 'A record of your shelves', description: 'Browse by author, search your collection, and choose the cover that matches your copy. Scan a barcode with your phone or add a book by hand.' },
  { icon: 'wishlist', title: 'A list for the next bookshop', description: 'Remember that title from a video, a conversation, or a friend. Save its cover and a note, then download your wishlist before heading out.' },
  { icon: 'series', title: 'The books in between', description: 'Keep track of series order and the books still missing from your collection. Owned copies stay in color; missing entries are grayed out.' },
  { icon: 'activity', title: 'A little reading history', description: 'Log the page you stopped on, pick up where you left off, and look back at the books and pages you’ve tracked over time.' },
  { icon: 'scan', title: 'Something to take with you', description: 'Install Tome Tracker on your phone’s home screen. Download your library and available covers for browsing when the connection is patchy.' },
  { icon: 'settings', title: 'Room to make it your own', description: 'Correct book details, pick a different cover, or settle into dark mode. Bring in an existing CSV list and export your collection or a full backup.' },
];

export default function Home() {
  return <div className="landing max-w-6xl mx-auto px-5 sm:px-8">
    <section aria-labelledby="landing-title" className="landing-hero">
      <div>
        <p className="page-kicker">For readers & book collectors</p>
        <h1 id="landing-title">For the books you have.<br /><span>And the ones you’re looking for.</span></h1>
        <p className="landing-intro">A quiet place to keep track of your shelves, your reading, and the titles you hope to stumble across next.</p>
        <div className="landing-actions">
          <Link href="/register" className="landing-primary">Start your library <Icon name="arrow" width="17" height="17" /></Link>
          <Link href="/login" className="landing-signin">Already have an account? <span>Sign in</span></Link>
        </div>
        <p className="landing-account-note">Your account keeps your collection saved across devices.</p>
        <p className="landing-account-note">Designed to be launched from your home screen. <Link href="/install" className="underline">Install on iPhone or Android →</Link></p>
      </div>
      <figure className="landing-illustration" aria-label="Illustration of books and an example wishlist note">
        <div className="landing-books" aria-hidden="true">
          <div className="landing-book landing-book-ochre"><span className="landing-book-author">Homer</span><span className="landing-book-title">The<br />Odyssey</span><span className="landing-book-rule" /><Icon name="series" width="30" height="30" /></div>
          <div className="landing-book landing-book-forest"><span className="landing-book-author">Mary Shelley</span><span className="landing-book-title">Frankenstein</span><span className="landing-book-ornament">✧</span><span className="landing-book-foot">A novel</span></div>
          <div className="landing-book landing-book-clay"><span className="landing-book-author">Virginia Woolf</span><span className="landing-book-title">A Room<br />of One’s<br />Own</span><span className="landing-book-rule" /></div>
        </div>
        <div className="landing-note"><span className="landing-note-label"><Icon name="wishlist" width="14" height="14" /> A note for next time</span><p>The Odyssey</p><span>Look for a translation I’ll enjoy.</span></div>
        <figcaption>Keep the next good find in mind.</figcaption>
      </figure>
    </section>

    <section aria-labelledby="landing-features-title" className="landing-features">
      <div className="landing-section-heading"><p className="page-kicker">The everyday bookish things</p><h2 id="landing-features-title">A few fewer things to remember.</h2><p>At home with your shelves, halfway through a chapter, or browsing a secondhand shop.</p></div>
      <div className="landing-feature-grid">{features.map(feature => <article key={feature.title}><span className="landing-feature-icon"><Icon name={feature.icon} width="23" height="23" /></span><h3>{feature.title}</h3><p>{feature.description}</p></article>)}</div>
    </section>

    <section aria-labelledby="landing-start-title" className="landing-start"><div><p className="page-kicker">One book is a good start</p><h2 id="landing-start-title">Make a little space for your collection.</h2><p>Add the book beside you, or save one you’d like to find. The rest can wait.</p></div><Link href="/register" className="landing-primary">Create an account <Icon name="arrow" width="17" height="17" /></Link></section>
    <footer className="landing-footer"><span>Tome Tracker</span><p>Your books, at your own pace.</p></footer>
  </div>;
}

