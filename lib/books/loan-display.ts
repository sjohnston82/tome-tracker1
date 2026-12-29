export const loanDueState = (due: string | null | undefined, today: string) => !due ? 'No deadline' : due < today ? 'Overdue' : due === today ? 'Due today' : `Due ${due}`
