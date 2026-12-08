# notifications

**Purpose:** messages to customers, behind a `NotificationProvider` interface. The MVP provider only logs;
nothing is sent automatically (PLAN Q26).

**Public functions:** `notify(actor, message, provider?)`, `StubLogProvider`.

**Tables owned:** `notification_log`.

**Events:** none.
