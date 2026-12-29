# Reviewed edition corrections

Book details and the full book page offer a collapsed Edition correction tool. It combines existing edition/page-count and cover suggestions with printed-copy corrections. Each field has a current value, proposed value and explicit selection. Choosing a suggestion fills the proposal; Apply selected changes confirms the chosen fields together. Missing provider results leave manual entry available.

ISBNs are checksum-validated and normalized. Duplicate owned ISBNs, stale versions, foreign accounts and unrelated fields are rejected. Selecting a cover explicitly locks that choice; selecting another edition field preserves the existing cover lock. Original publication year is not replaced with a provider's edition date.

An additive nullable Book.editionPages stores a reviewed edition length independently of reading sessions. New reading forms and owned recommendations prefer this value. Active and finished sessions retain their original totals and absolute logs; correcting a running read's total remains a separate explicit page-settings action. Ownership, physical ID, work/omnibus relationships, import keys and existing metadata corrections remain intact. Full backups include edition length while older backup fingerprints remain compatible.
