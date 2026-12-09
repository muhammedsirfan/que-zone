# ratelimit

**Purpose:** limits how often something may be called (PLAN D18, §12).

**Public functions** (`index.ts`)

- `hit(key, { max, windowSec })`: throws `RateLimitError` over the limit.

- `hitLogin(headers, email)`: the sign-in limit, per address and per email.
- `ipKey(headers)`: keyed hash of the caller's address, for limits on public pages.

Never put personal data in a key.

**Tables owned:** `rate_limit_buckets`. **Events:** none.
