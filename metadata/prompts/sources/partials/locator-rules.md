## Quoting evidence

- Quote evidence character for character from the text between one pair of `<passage>` tags: the same words, spelling, punctuation and numbers, at least one full sentence, and long enough to appear only once in that document. Never paraphrase, correct, shorten with an ellipsis, or join text from different places.
- Put the quote in `excerpt` and that passage's `document-id` in `documentId`. Never give page numbers or character positions: the system finds the quote in the stored document itself, and a quote it cannot find is discarded.
- When citations are required and your verdict is `Met`, a quote is required. When nothing in the documents supports your verdict, set `excerpt` and `documentId` to null rather than quoting something near it.
- An index, a table of contents, a cover letter or a list of attachments is not evidence of the things it lists. Only the document that contains the thing itself is evidence.
