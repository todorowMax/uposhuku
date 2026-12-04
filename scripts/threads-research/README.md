# Local Threads research analyzer

No network access or credentials are required. Run:

```sh
node scripts/threads-research/analyze.mjs /path/to/posts.csv > /path/to/report.json
node scripts/threads-research/analyze.mjs /path/to/posts.json > /path/to/report.json
node --test scripts/threads-research/analyze.test.mjs
```

CSV has a header; JSON is an array of objects with the same keys. Use UTF-8. Example:

```csv
url,published_at,observed_at,topic,replies,likes,reposts,quotes,views,first_line,question,reply_character
https://www.threads.net/@example/post/ABC123,2026-11-30,2026-12-03,розробка,12,25,,,,"Що ви перевіряєте першим?",відкрите питання,досвід та поради
```

`url` must be a public Threads post URL. Dates should use ISO 8601, including timezone for times; `observed_at` records when counters were read. `topic` is a manually assigned consistent label. Counters are nonnegative whole numbers without separators; leave unavailable values empty. `views` is for authorized own-account Insights only, never inferred. Other columns are retained for qualitative review. Keep source files and reports private and outside version control when they contain personal data.

The report preserves the first row for each post ID and lists later duplicates for manual review; it does not merge snapshots. Invalid post URLs are rejected. Invalid counters become `null` with an issue; missing is never zero. Missing/invalid dates or topic keep the post out of comparisons. Groups are case-insensitive topic and post age at observation (0–1, 2–7, 8–30, 31+ days). Reply medians and rankings include only visible valid counts; missing counts are reported. Groups with few posts are descriptive, not evidence of causal success. Review first lines, questions and reply quality manually; the analyzer does not judge substantive replies or infer conversions. Record search terms, search window, inspected count, exclusions and collection date separately with the research sample.
