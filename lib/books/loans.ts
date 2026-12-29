import type { Book, Prisma } from '@prisma/client'
import { LibraryActionError } from './library-actions'
export const touchesLoan = (changes: object) => ['loanedTo', 'loanedAt', 'loanDueOn'].some(key => key in changes)
export async function syncLoan(tx: Prisma.TransactionClient, book: Book, changes: Partial<Pick<Book, 'loanedTo' | 'loanedAt' | 'loanDueOn'>>) {
  const borrower = 'loanedTo' in changes ? changes.loanedTo : book.loanedTo
  const loanedAt = 'loanedAt' in changes ? changes.loanedAt : book.loanedAt
  const dueOn = 'loanDueOn' in changes ? changes.loanDueOn : book.loanDueOn
  const loanedOn = loanedAt?.toISOString().slice(0, 10) ?? null
  if (book.loanedTo && borrower && borrower !== book.loanedTo && (!('loanedAt' in changes) || !('loanDueOn' in changes))) throw new LibraryActionError('When changing borrowers, review the date lent and deadline as well. They may be left unknown.', 400)
  if ((loanedOn || dueOn) && !borrower) throw new LibraryActionError('A loan date or deadline requires a borrower.', 400)
  if (dueOn && loanedOn && dueOn < loanedOn) throw new LibraryActionError('The return deadline cannot be before the date lent.', 400)
  let current = await tx.loan.findFirst({ where: { userId: book.userId, bookKey: book.id, returnedAt: null } })
  const author = await tx.author.findUniqueOrThrow({ where: { id: book.authorId } })
  // Capture legacy open loans only when their lending fields are next edited.
  // A missing date stays unknown; recordedAt is when this history was saved.
  if (!current && book.loanedTo) current = await tx.loan.create({ data: { userId: book.userId, bookId: book.id, bookKey: book.id, title: book.title, authorName: author.name, borrower: book.loanedTo, loanedOn: book.loanedAt?.toISOString().slice(0, 10) ?? null, dueOn: book.loanDueOn } })
  if (current && current.borrower !== borrower) {
    await tx.loan.update({ where: { id: current.id }, data: { returnedAt: new Date() } }); current = null
  }
  if (borrower) {
    if (current) await tx.loan.update({ where: { id: current.id }, data: { loanedOn, dueOn: dueOn ?? null } })
    else await tx.loan.create({ data: { userId: book.userId, bookId: book.id, bookKey: book.id, title: book.title, authorName: author.name, borrower, loanedOn, dueOn: dueOn ?? null } })
  }
}
