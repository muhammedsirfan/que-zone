# notes

**Purpose:** append-only ticket notes with an internal flag. A correction keeps the original.

**Public functions:** `addNote`, `correctNote` (author only), `listNotes`.

**Tables owned:** `notes`.

**Events:** `note.added`, `note.corrected`.
