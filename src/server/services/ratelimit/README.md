# ratelimit

**Purpose:** limits how often something may be called (PLAN D18, §12).

**Public functions** (`index.ts`)

- `hit(key, { max, windowSec })`: throws `RateLimitError` over the limit.

`ipKey(headers)` arrives with the public status page (milestone M8). Never put personal data in a key.

**Tables owned:** `rate_limit_buckets`. **Events:** none.
